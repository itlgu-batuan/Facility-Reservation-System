import { escapeHtml, getStatusClass, formatDateOnly, showToast } from './utils.js';

const API_BASE = window.API_BASE || window.location.origin;
const LETTERHEAD = window.API_BASE + '/image/mayors-letterhead.png';

const state = {
  period: 'weekly',
  data: null,
};

function money(v) {
  return new Intl.NumberFormat('en-PH', {
    style: 'currency', currency: 'PHP', minimumFractionDigits: 2,
  }).format(Number(v) || 0);
}

function isPackageFree(record) {
  const value = record?.is_free;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value === 1;
  return ['1', 'true', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase());
}

function isFreeRecord(record) {
  return isPackageFree(record) && !(Number(record?.amount_paid) > 0);
}

function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function fmtDate(value) {
  if (!value) return '—';
  const m = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(value);
  if (Number.isNaN(d.getTime())) return esc(value);
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

function fmtTime(value) {
  if (!value) return '—';
  const parts = String(value).split(':').map(Number);
  if (Number.isNaN(parts[0])) return esc(value);
  const h = parts[0], min = parts[1] || 0;
  return `${h % 12 || 12}:${String(min).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

function esc(v) { return escapeHtml(v ?? ''); }

function fmtRange(r) {
  const start = formatDateOnly(r.date_of_use || '');
  const end = r.end_date_of_use ? formatDateOnly(r.end_date_of_use) : '';
  return end && end !== start ? `${start} → ${end}` : start;
}

function isAllowedRole() {
  const role = String(localStorage.getItem('role') || '').trim().toLowerCase();
  return role === 'admin' || role === 'super admin';
}

function applyPeriodUI() {
  const weekly = document.getElementById('periodWeeklyBtn');
  const monthly = document.getElementById('periodMonthlyBtn');
  const active = 'rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-blue-700';
  const idle = 'rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50';
  if (weekly) weekly.className = state.period === 'weekly' ? active : idle;
  if (monthly) monthly.className = state.period === 'monthly' ? active : idle;
  const label = document.getElementById('reportAnchorLabel');
  if (label) label.textContent = state.period === 'monthly' ? 'Month' : 'Week of';
}

async function loadReport() {
  const anchor = document.getElementById('reportAnchorDate')?.value || todayISO();
  const role = String(localStorage.getItem('role') || '').trim().toLowerCase();

  const tbody = document.getElementById('reportsTableBody');
  if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="px-6 py-10 text-center text-sm text-slate-500">Generating report...</td></tr>`;

  try {
    const res = await fetch(`${API_BASE}/api/dashboard/reports?period=${state.period}&date=${encodeURIComponent(anchor)}`, {
      headers: { 'X-User-Role': role },
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 404) {
      throw new Error('Reports API not found (404). The backend on port 3001 is still the old build — restart it (Ctrl+C, then npm start), then try again.');
    }
    if (!res.ok || data.success === false) {
      throw new Error(data.message || 'Failed to generate report.');
    }
    state.data = data;
    renderReport(data);
    showToast(`${state.period === 'monthly' ? 'Monthly' : 'Weekly'} report generated.`, 'success');
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Failed to generate report.', 'error');
    if (tbody) tbody.innerHTML = `<tr><td colspan="9" class="px-6 py-10 text-center text-sm text-rose-600">${escapeHtml(err.message || 'Failed to load report.')}</td></tr>`;
  }
}

function renderReport(data) {
  const summary = data.summary || {};
  const byStatus = summary.byStatus || {};

  const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = value; };
  setText('reportPeriodLabel', `${data.label} (${data.start} to ${data.end})`);
  setText('reportTotalReservations', String(summary.reservationCount ?? data.reservations?.length ?? 0));
  setText('reportConfirmedCount', String((byStatus.confirmed || 0) + (byStatus.completed || 0)));
  setText('reportPendingCount', String(byStatus.pending || 0));
  setText('reportCollectedTotal', money(summary.totalCollectedInPeriod));
  setText('reportPaymentCount', `${summary.paymentCount ?? 0} payment(s) collected in period`);

  const facilityBody = document.getElementById('reportByFacilityBody');
  if (facilityBody) {
    const rows = Array.isArray(data.byFacility) ? data.byFacility : [];
    facilityBody.innerHTML = rows.length
      ? rows.map((f) => `
          <tr class="table-row">
            <td class="px-5 py-3 text-sm font-semibold text-slate-800">${escapeHtml(f.facility)}</td>
            <td class="px-5 py-3 text-sm text-slate-600">${escapeHtml(String(f.count))}</td>
            <td class="px-5 py-3 text-sm text-slate-600">${escapeHtml(money(f.feeTotal))}</td>
            <td class="px-5 py-3 text-sm font-semibold text-slate-800">${escapeHtml(money(f.collected))}</td>
          </tr>`).join('')
      : `<tr><td colspan="4" class="px-6 py-8 text-center text-sm text-slate-500">No reservations in this period.</td></tr>`;
  }

  const tbody = document.getElementById('reportsTableBody');
  if (!tbody) return;
  const reservations = Array.isArray(data.reservations) ? data.reservations : [];
  tbody.innerHTML = reservations.length
    ? reservations.map((r) => `
        <tr class="table-row">
          <td class="px-5 py-3.5 text-xs font-mono font-semibold text-slate-600 whitespace-nowrap">${escapeHtml(r.control_number || '—')}</td>
          <td class="px-5 py-3.5 text-sm font-semibold text-slate-800 whitespace-nowrap">${escapeHtml(r.res_fullname || '')}</td>
          <td class="px-5 py-3.5 text-sm text-slate-600 whitespace-nowrap">${escapeHtml(r.res_facility || '')}</td>
          <td class="px-5 py-3.5 text-sm text-slate-600 max-w-[200px] truncate" title="${escapeHtml(r.purpose || '')}">${escapeHtml(r.purpose || '—')}</td>
          <td class="px-5 py-3.5 text-sm text-slate-700 whitespace-nowrap">${escapeHtml(fmtRange(r))}<br><span class="text-xs text-slate-400">${escapeHtml(fmtTime(r.start_time))} – ${escapeHtml(fmtTime(r.end_time))}</span></td>
          <td class="px-5 py-3.5 whitespace-nowrap"><span class="${getStatusClass(r.status || '')}">${escapeHtml(r.status || '')}</span></td>
          <td class="px-5 py-3.5 text-sm text-slate-600 whitespace-nowrap">${escapeHtml(money(r.total_fee))}${isPackageFree(r) ? ' <span class="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-emerald-700 ring-1 ring-inset ring-emerald-200">Package Free</span>' : ''}</td>
          <td class="px-5 py-3.5 text-sm font-semibold text-slate-800 whitespace-nowrap">${r.payment_id ? escapeHtml(money(r.amount_paid)) : isFreeRecord(r) && !(Number(r.total_fee) > 0) ? 'Package Free' : '—'}</td>
          <td class="px-5 py-3.5 text-sm text-slate-600 whitespace-nowrap">${escapeHtml(r.collector_name || '—')}</td>
        </tr>`).join('')
    : `<tr><td colspan="9" class="px-6 py-12 text-center text-sm text-slate-500">No reservations found for this ${state.period} period.</td></tr>`;

  const printBtn = document.getElementById('printReportBtn');
  const downloadBtn = document.getElementById('downloadReportBtn');
  if (printBtn) printBtn.disabled = false;
  if (downloadBtn) downloadBtn.disabled = false;
}

function buildPrintHtml(data) {
  const title = data.period === 'monthly' ? 'Monthly Report' : 'Weekly Report';
  const generatedBy = localStorage.getItem('name') || '—';
  const generatedOn = fmtDate(new Date());
  const summary = data.summary || {};

  const facilityRows = (data.byFacility || []).map((f) => `
    <tr><td>${esc(f.facility)}</td><td class="c">${esc(String(f.count))}</td><td class="r">${esc(money(f.feeTotal))}</td><td class="r">${esc(money(f.collected))}</td></tr>`).join('')
    || '<tr><td colspan="4" class="note">No reservations in this period.</td></tr>';

  const detailRows = (data.reservations || []).map((r) => `
    <tr>
      <td>${esc(r.control_number || '—')}</td>
      <td>${esc(r.res_fullname || '')}</td>
      <td>${esc(r.res_facility || '')}</td>
      <td>${esc(r.purpose || '—')}</td>
      <td>${esc(fmtRange(r))}<br><span class="muted">${esc(fmtTime(r.start_time))} – ${esc(fmtTime(r.end_time))}</span></td>
      <td>${esc(r.status || '')}</td>
      <td class="r">${esc(money(r.total_fee))}${isPackageFree(r) ? ' (Package Free)' : ''}</td>
      <td class="r">${r.payment_id ? esc(money(r.amount_paid)) : isFreeRecord(r) && !(Number(r.total_fee) > 0) ? 'Package Free' : '—'}</td>
      <td>${esc(r.collector_name || '—')}</td>
    </tr>`).join('')
    || '<tr><td colspan="9" class="note">No reservations in this period.</td></tr>';

  const css =
    "*{box-sizing:border-box} body{margin:0;background:#dbe3ec;font-family:Arial,Helvetica,sans-serif;color:#0f172a}" +
    '.toolbar{position:sticky;top:0;z-index:10;display:flex;gap:10px;align-items:center;justify-content:space-between;padding:12px 18px;background:#0a1428;color:#fff}' +
    '.toolbar .t{font-size:14px;font-weight:700}.toolbar .h{font-size:12px;color:#94a3b8}' +
    '.actions{display:flex;gap:8px}' +
    'button{border:0;border-radius:10px;padding:10px 16px;font-size:13px;font-weight:700;cursor:pointer}' +
    '.btn-print{background:#059669;color:#fff}.btn-pdf{background:#d97706;color:#fff}.btn-close{background:rgba(255,255,255,.12);color:#e2e8f0}' +
    'button:active{transform:scale(.97)} button:disabled{opacity:.6;cursor:wait}' +
    '.sheet{width:8.5in;min-height:11in;margin:24px auto;background:#fff;padding:0;overflow:hidden;box-shadow:0 20px 50px rgba(15,23,42,.25)}' +
    '.letterhead{width:100%;display:block;margin:0}' +
    '.sheet-body{padding:.35in .45in .5in}' +
    'h1{text-align:center;font-size:22px;margin:2px 0 4px;text-transform:uppercase;letter-spacing:.04em}' +
    '.subtitle{text-align:center;color:#475569;font-size:13px;margin-bottom:6px}' +
    '.gen{text-align:center;color:#64748b;font-size:11.5px;margin-bottom:18px}' +
    '.cards{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:20px}' +
    '.card{border:1px solid #e2e8f0;border-radius:12px;background:#f8fafc;padding:12px 14px}' +
    '.card .k{font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#64748b}' +
    '.card .v{font-size:19px;font-weight:800;margin-top:3px}' +
    'h2{font-size:14px;margin:22px 0 8px;text-transform:uppercase;letter-spacing:.08em}' +
    'table{width:100%;border-collapse:collapse;table-layout:fixed}' +
    'th{background:#064e3b;color:#fff;text-align:left;font-size:9.5px;letter-spacing:.05em;text-transform:uppercase;padding:7px 6px;overflow-wrap:anywhere}' +
    'td{border-bottom:1px solid #e2e8f0;padding:7px 6px;font-size:11px;vertical-align:top;overflow-wrap:break-word;word-break:break-word}' +
    '.details td{font-size:10.5px}' +
    '.details td:nth-child(5) .muted{white-space:nowrap}' +
    'td.r,th.r{text-align:right;white-space:nowrap} td.c,th.c{text-align:center}' +
    'td.note{color:#64748b;text-align:center} .muted{color:#94a3b8;font-size:10.5px}' +
    '.foot{margin-top:30px;border-top:1px solid #e2e8f0;padding-top:10px;font-size:10.5px;color:#94a3b8;text-align:center}' +
    '@media print{.no-print{display:none!important}body{background:#fff}.sheet{margin:0;box-shadow:none;width:8.5in;min-height:auto}' +
    'thead{display:table-header-group}tfoot{display:table-footer-group}tr{break-inside:avoid;page-break-inside:avoid}h2{break-after:avoid;page-break-after:avoid}}' +
    '@page{size:Letter portrait;margin:0}';

  return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">' +
    `<title>${esc(title)} — ${esc(data.label)}</title>` +
    '<script src="' + window.API_BASE + '/js/vendor/html2pdf.bundle.min.js"></script>' +
    '<style>' + css + '</style></head><body>' +
    '<div class="toolbar no-print"><div><div class="t">' + esc(title) + ' — Letter (8.5&Prime; &times; 11&Prime;)</div>' +
    '<div class="h">Print on Letter paper, or download as PDF.</div></div>' +
    '<div class="actions"><button type="button" class="btn-pdf" id="btnDownload">Download PDF</button>' +
    '<button type="button" class="btn-print" id="btnPrint">Print</button>' +
    '<button type="button" class="btn-close" id="btnClose">Close</button></div></div>' +
    '<div id="reportDoc"><div class="sheet">' +
    '<img class="letterhead" src="' + LETTERHEAD + '" alt="" onerror="this.style.display=\'none\'">' +
    '<div class="sheet-body">' +
    `<h1>${esc(title)}</h1>` +
    `<div class="subtitle">${esc(data.label)} &middot; ${esc(fmtDate(data.start))} to ${esc(fmtDate(data.end))}</div>` +
    `<div class="gen">Generated on ${esc(generatedOn)} by ${esc(generatedBy)} &middot; LGU Batuan Facility Reservation System</div>` +
    '<div class="cards">' +
    `<div class="card"><div class="k">Reservations</div><div class="v">${esc(String(summary.reservationCount ?? 0))}</div></div>` +
    `<div class="card"><div class="k">Confirmed / Completed</div><div class="v">${esc(String(((summary.byStatus || {}).confirmed || 0) + ((summary.byStatus || {}).completed || 0)))}</div></div>` +
    `<div class="card"><div class="k">Pending</div><div class="v">${esc(String((summary.byStatus || {}).pending || 0))}</div></div>` +
    `<div class="card"><div class="k">Collections</div><div class="v">${esc(money(summary.totalCollectedInPeriod))}</div></div>` +
    '</div>' +
    '<h2>Summary by Facility</h2>' +
    '<table><colgroup><col style="width:40%"><col style="width:20%"><col style="width:20%"><col style="width:20%"></colgroup><thead><tr><th>Facility</th><th class="c">Reservations</th><th class="r">Fees</th><th class="r">Collected</th></tr></thead><tbody>' +
    facilityRows +
    '</tbody></table>' +
    '<h2>Reservation Details</h2>' +
    '<table class="details"><colgroup><col style="width:11%"><col style="width:11%"><col style="width:11%"><col style="width:12%"><col style="width:15%"><col style="width:11%"><col style="width:10%"><col style="width:10%"><col style="width:9%"></colgroup><thead><tr><th>Control No.</th><th>Applicant</th><th>Facility</th><th>Purpose</th><th>Date of Use</th><th>Status</th><th class="r">Fee</th><th class="r">Amount Paid</th><th>Collected By</th></tr></thead><tbody>' +
    detailRows +
    '</tbody></table>' +
    '<div class="foot">System-generated ' + esc(title.toLowerCase()) + ' for the Municipality of Batuan &middot; Page 1</div>' +
    '</div></div></div>' +
    '<script>' +
    'document.getElementById("btnPrint").addEventListener("click",function(){window.print();});' +
    'document.getElementById("btnClose").addEventListener("click",function(){window.close();});' +
    'var btn=document.getElementById("btnDownload");' +
    'btn.addEventListener("click",function(){' +
    'if(!window.html2pdf){alert("PDF generator is still loading. Please try again in a moment.");return;}' +
    'btn.disabled=true;btn.textContent="Preparing PDF...";' +
    'var el=document.getElementById("reportDoc");' +
    'var opt={margin:0,filename:"' + esc((data.period === 'monthly' ? 'Monthly' : 'Weekly') + '-Report-' + data.start + '-to-' + data.end) + '.pdf",' +
    'image:{type:"jpeg",quality:0.98},html2canvas:{scale:2,useCORS:true},jsPDF:{unit:"in",format:"letter",orientation:"portrait"}};' +
    'html2pdf().set(opt).from(el).save().then(function(){btn.disabled=false;btn.textContent="Download PDF";})' +
    '.catch(function(){btn.disabled=false;btn.textContent="Download PDF";alert("PDF download failed. Use Print and choose Save as PDF instead.");});' +
    '});' +
    '<\/script></body></html>';
}

function openPrintPreview() {
  if (!state.data) return;
  const win = window.open('', '_blank');
  if (!win) { alert('Popup blocked. Please allow popups for this site.'); return; }
  win.document.open();
  win.document.write(buildPrintHtml(state.data));
  win.document.close();
}

export function initReportsPage() {
  const content = document.getElementById('reportsContent');
  const denied = document.getElementById('reportsAccessDenied');
  if (!isAllowedRole()) {
    if (content) content.classList.add('hidden');
    if (denied) denied.classList.remove('hidden');
    return;
  }

  const anchorInput = document.getElementById('reportAnchorDate');
  if (anchorInput) anchorInput.value = todayISO();

  applyPeriodUI();

  document.getElementById('periodWeeklyBtn')?.addEventListener('click', () => {
    state.period = 'weekly'; applyPeriodUI(); loadReport();
  });
  document.getElementById('periodMonthlyBtn')?.addEventListener('click', () => {
    state.period = 'monthly'; applyPeriodUI(); loadReport();
  });
  document.getElementById('generateReportBtn')?.addEventListener('click', loadReport);
  anchorInput?.addEventListener('change', loadReport);
  document.getElementById('printReportBtn')?.addEventListener('click', openPrintPreview);
  document.getElementById('downloadReportBtn')?.addEventListener('click', openPrintPreview);

  const search = document.getElementById('reportSearch');
  const tbody = document.getElementById('reportsTableBody');
  search?.addEventListener('input', () => {
    const q = search.value.toLowerCase();
    tbody?.querySelectorAll('tr').forEach((row) => {
      row.style.display = row.innerText.toLowerCase().includes(q) ? '' : 'none';
    });
  });

  loadReport();
}

document.addEventListener('DOMContentLoaded', initReportsPage);

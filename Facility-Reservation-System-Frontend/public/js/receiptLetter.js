/* =========================================================
   receiptLetter.js — Mayor's Permit + Billing Receipt (2 pages, Letter)
   Page 1: Mayor's Permit — auto-filled from the reservation
     PERMIT is hereby granted to {NAME} to conduct (purpose)
     at the Gymnasium, on (reservation date).
     GRANTED this (day) day of (Month), (Year) at Batuan, Bohol...
     (permit / issued date = payment date, otherwise today)
   Page 2: Receipt of billing — applied package, add-ons, other fees
   Print + PDF download. Exposes window.LguReceipt.
   ========================================================= */
(function () {
  'use strict';

  var API = window.API_BASE || window.location.origin;
  var LETTERHEAD = window.API_BASE + '/image/mayors-letterhead.png';

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function money(v) {
    var n = Number(v) || 0;
    return new Intl.NumberFormat('en-PH', {
      style: 'currency', currency: 'PHP', minimumFractionDigits: 2
    }).format(n);
  }

  function toLocalDate(value) {
    if (!value) return null;
    var raw = String(value).trim();
    var m = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
    var d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(raw);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function fmtDate(value) {
    var d = toLocalDate(value);
    if (!d) return value ? esc(value) : '—';
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  }

  function fmtTime(value) {
    if (!value) return '—';
    var parts = String(value).split(':').map(Number);
    if (Number.isNaN(parts[0])) return esc(value);
    var h = parts[0], min = parts[1] || 0;
    var suffix = h >= 12 ? 'PM' : 'AM';
    var hour12 = h % 12 || 12;
    return hour12 + ':' + String(min).padStart(2, '0') + ' ' + suffix;
  }

  function formatOrNumber(value) {
    var raw = String(value == null ? '' : value).trim();
    if (!raw) return '—';
    if (/^\d+$/.test(raw)) return 'OR-' + raw;
    return raw;
  }

  function ordinal(n) {
    var s = ['th', 'st', 'nd', 'rd'];
    var v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  var ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen',
    'Eighteen', 'Nineteen'];
  var TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  function under1000(n) {
    var words = '';
    if (n >= 100) { words += ONES[Math.floor(n / 100)] + ' Hundred '; n %= 100; }
    if (n >= 20) {
      words += TENS[Math.floor(n / 10)];
      if (n % 10) words += '-' + ONES[n % 10];
    } else if (n > 0) {
      words += ONES[n];
    }
    return words.trim();
  }

  function numberToWords(num) {
    num = Math.floor(Math.abs(Number(num) || 0));
    if (num === 0) return 'Zero';
    var parts = [];
    var scales = ['', 'Thousand', 'Million', 'Billion'];
    var i = 0;
    while (num > 0 && i < scales.length) {
      var chunk = num % 1000;
      if (chunk > 0) parts.unshift(under1000(chunk) + (scales[i] ? ' ' + scales[i] : ''));
      num = Math.floor(num / 1000);
      i++;
    }
    return parts.join(' ').trim();
  }

  function parseAddons(payment) {
    var raw = payment.selected_addons;
    if (!raw) return [];
    if (Array.isArray(raw)) {
      return raw.map(function (a) {
        return { name: a.name || a.addon_name || a.label || 'Add-on', price: Number(a.price ?? a.amount ?? a.rate ?? 0) || 0 };
      });
    }
    if (typeof raw === 'string') {
      try {
        var parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parseAddons({ selected_addons: parsed });
      } catch (e) { /* fall through */ }
      return raw.split('<br>').map(function (item) {
        var p = item.split(' - ₱');
        return { name: p[0].replace(/<[^>]*>/g, '').trim(), price: Number(p[1] || 0) || 0 };
      }).filter(function (a) { return a.name; });
    }
    return [];
  }

  function parseGymDetails(source, payment) {
    var raw = payment.gym_fee_details ?? source.gym_fee_details;
    if (!raw) return null;
    if (typeof raw === 'string') {
      try { return JSON.parse(raw); } catch (e) { return null; }
    }
    return raw;
  }

  function normalize(source, payment) {
    var p = payment || {};
    var addons = parseAddons(p);
    var gym = parseGymDetails(source, p);
    var gymItems = (gym && Array.isArray(gym.lineItems))
      ? gym.lineItems.map(function (i) { return { label: i.label || 'Gymnasium Fee', amount: Number(i.amount) || 0 }; })
      : [];

    var facilityFee = Number(p.facility_fee ?? source.total_fee ?? (gym ? gym.totalFee : 0) ?? 0) || 0;
    if (gymItems.length > 0 && !p.facility_fee && !source.total_fee) {
      facilityFee = gymItems.reduce(function (s, i) { return s + i.amount; }, 0);
    }

    var addonTotal = addons.reduce(function (s, a) { return s + a.price; }, 0);
    var amountPaid = Number(p.amount_paid ?? 0) || 0;
    var total = amountPaid > 0 ? amountPaid : facilityFee + addonTotal;

    var permitDate = toLocalDate(p.payment_date) || new Date();

    return {
      controlNumber: p.control_number || source.control_number || '—',
      orNumber: formatOrNumber(p.or_number || p.official_receipt_number),
      payor: p.res_fullname || source.res_fullname || p.full_name || source.full_name || '—',
      contact: p.contact || source.contact || p.contact_number || source.contact_number || '—',
      facility: p.res_facility || source.res_facility || p.facility || source.facility || '—',
      purpose: p.purpose || source.purpose || '—',
      dateOfUse: p.date_of_use || source.date_of_use || '',
      endDateOfUse: p.end_date_of_use || source.end_date_of_use || p.date_of_use || source.date_of_use || '',
      startTime: p.start_time || source.start_time || '',
      endTime: p.end_time || source.end_time || '',
      status: p.status || source.status || 'Confirmed',
      collector: p.collector_name || '—',
      paymentDate: p.payment_date || '',
      permitDate: permitDate,
      facilityFee: facilityFee,
      gymItems: gymItems,
      addons: addons,
      addonTotal: addonTotal,
      total: total,
      amountInWords: numberToWords(Math.floor(total))
    };
  }

  function buildBillingRows(data) {
    var rows = '';
    if (data.gymItems.length > 0) {
      data.gymItems.forEach(function (i) {
        rows += '<tr><td>' + esc(i.label) + '</td><td class="amt">' + esc(money(i.amount)) + '</td></tr>';
      });
    } else {
      rows += '<tr><td>' + esc(data.facility) + ' — Facility Fee</td><td class="amt">' + esc(money(data.facilityFee)) + '</td></tr>';
    }
    data.addons.forEach(function (a) {
      rows += '<tr><td>' + esc(a.name) + '</td><td class="amt">' + esc(money(a.price)) + '</td></tr>';
    });
    return rows;
  }

  function buildHtml(data, mode) {
    var view = (mode === 'permit' || mode === 'receipt') ? mode : 'both';
    var page1 = '';
    var page2 = '';
    var permitDay = ordinal(data.permitDate.getDate());
    var permitMonth = data.permitDate.toLocaleDateString('en-US', { month: 'long' });
    var permitYear = data.permitDate.getFullYear();
    var issuedOn = fmtDate(data.permitDate);
    var reservationDate = (data.endDateOfUse && data.endDateOfUse !== data.dateOfUse)
      ? fmtDate(data.dateOfUse) + ' to ' + fmtDate(data.endDateOfUse)
      : fmtDate(data.dateOfUse);

    var css =
      '*{box-sizing:border-box} body{margin:0;background:#dbe3ec;font-family:Arial,Helvetica,sans-serif;color:#0f172a}' +
      '.toolbar{position:sticky;top:0;z-index:10;display:flex;gap:10px;align-items:center;justify-content:space-between;padding:12px 18px;background:#0a1428;color:#fff}' +
      '.toolbar .title{font-size:14px;font-weight:700}.toolbar .hint{font-size:12px;color:#94a3b8}' +
      '.actions{display:flex;gap:8px;flex-wrap:wrap}' +
      'button{border:0;border-radius:10px;padding:10px 16px;font-size:13px;font-weight:700;cursor:pointer}' +
      '.btn-print{background:#059669;color:#fff}.btn-pdf{background:#d97706;color:#fff}.btn-close{background:rgba(255,255,255,.12);color:#e2e8f0}' +
      'button:hover{filter:brightness(1.08)} button:active{transform:scale(.97)} button:disabled{opacity:.6;cursor:wait}' +
      '.sheet{width:8.5in;min-height:11in;margin:24px auto;background:#fff;padding:0;overflow:hidden;box-shadow:0 20px 50px rgba(15,23,42,.25);page-break-after:always;break-after:page}' +
      '.sheet-body{padding:.45in .9in .6in}' +
      '.sheet:last-child{page-break-after:auto;break-after:auto}' +
      '.letterhead{width:100%;display:block;margin:0 0 18px}' +
      /* Page 1 — Mayor's Permit (matches the DOCX template) */
      '.permit{font-family:"Times New Roman",Times,serif;font-size:16.5pt;line-height:1.45;color:#111}' +
      '.permit h1{text-align:center;font-size:24pt;margin:6px 0 26px;letter-spacing:.02em}' +
      '.permit p{margin:0 0 22px;text-align:justify;text-indent:.55in}' +
      '.permit p.no-indent{text-indent:0}' +
      '.permit .b{font-weight:700}' +
      '.permit .sig{text-align:right;text-indent:0;margin-top:64px}' +
      '.permit .sig .name{font-weight:700;text-align:right}' +
      '.permit .sig .role{text-align:right;font-weight:400}' +
      '.permit .cc{margin-top:44px;text-indent:0;font-size:13pt}' +
      '.permit .paid{margin-top:26px;text-indent:0;padding-left:.55in;font-size:12.5pt}' +
      /* Page 2 — Billing receipt */
      '.doc-title{text-align:center;font-size:23px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;margin:4px 0 2px}' +
      '.doc-sub{text-align:center;color:#64748b;font-size:12.5px;margin-bottom:16px}' +
      '.meta{display:grid;grid-template-columns:1fr 1fr;gap:10px 28px;border:1px solid #e2e8f0;border-radius:12px;padding:16px 18px;background:#f8fafc}' +
      '.meta .k{font-size:10.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#64748b}' +
      '.meta .v{font-size:14.5px;font-weight:700;margin-top:2px}' +
      '.meta .v.normal{font-weight:500}' +
      'table{width:100%;border-collapse:collapse;margin-top:20px}' +
      'th{background:#064e3b;color:#fff;text-align:left;font-size:12px;letter-spacing:.1em;text-transform:uppercase;padding:10px 12px}' +
      'td{border-bottom:1px solid #e2e8f0;padding:10px 12px;font-size:14px}' +
      'td.amt,th.amt{text-align:right}' +
      '.total-row td{background:#ecfdf5;font-weight:800;font-size:16px;border-top:2px solid #059669}' +
      '.words{margin-top:18px;border:1px solid #e2e8f0;border-radius:12px;padding:14px 18px;font-size:14px}' +
      '.words .k{font-size:10.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#64748b;margin-bottom:4px}' +
      '.sign{margin-top:52px;display:grid;grid-template-columns:1fr 1fr;gap:40px}' +
      '.sign .line{border-top:1.5px solid #0f172a;padding-top:8px;text-align:center;font-size:13px}' +
      '.sign .role{font-size:11px;color:#64748b;text-transform:uppercase;letter-spacing:.1em}' +
      '.foot{margin-top:36px;border-top:1px solid #e2e8f0;padding-top:12px;font-size:11px;color:#94a3b8;text-align:center}' +
      '.badge{display:inline-block;background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;border-radius:9999px;padding:3px 12px;font-size:12px;font-weight:700}' +
      '@media print{.no-print{display:none!important}body{background:#fff}.sheet{margin:0;box-shadow:none;width:auto;min-height:auto}}' +
      '@page{size:Letter portrait;margin:0}';

    page1 =
      '<div class="sheet permit">' +
      '<img class="letterhead" src="' + LETTERHEAD + '" alt="Municipality of Batuan letterhead" onerror="this.style.display=\'none\'">' +
      '<div class="sheet-body">' +
      '<h1>MAYOR&rsquo;S PERMIT</h1>' +
      '<p class="no-indent"><span class="b">TO WHOM IT MAY CONCERN:</span></p>' +
      '<p><span class="b">PERMIT</span> is hereby granted to <span class="b">' + esc(data.payor) + '</span> to conduct <span class="b">' + esc(data.purpose) + '</span> at the Gymnasium, on <span class="b">' + esc(reservationDate) + '</span>.</p>' +
      '<p><span class="b">PROVIDED</span>, that all other necessary permits have been obtained.</p>' +
      '<p><span class="b">PROVIDED FURTHER</span>, that no existing laws, rules and regulations, presidential decrees and municipal ordinances shall be violated.</p>' +
      '<p><span class="b">GRANTED</span> this <span class="b">' + esc(permitDay) + '</span> day of <span class="b">' + esc(permitMonth) + '</span>, <span class="b">' + esc(String(permitYear)) + '</span> at Batuan, Bohol, Philippines.</p>' +
      '<div class="sig"><div class="name">ATTY. EMMANUEL ALADIN D. TUMANDA</div><div class="role">Municipal Mayor</div></div>' +
      '<p class="cc">CC Batuan PNP</p>' +
      '<p class="paid">Paid per O.R. No.: ' + esc(data.orNumber) + '<br>Issued on: ' + esc(issuedOn) + '<br>Issued at: <span class="b">Batuan, Bohol</span></p>' +
      '</div>' +
      '</div>';

    var receiptFoot = view === 'both'
      ? 'Page 2 of 2 — Billing receipt for the applied package and other charges. Please present this copy together with the Mayor&rsquo;s Permit (Page 1) when claiming the facility.'
      : 'Billing receipt for the applied package and other charges. Please present this copy together with the Mayor&rsquo;s Permit when claiming the facility.';

    page2 =
      '<div class="sheet">' +
      '<img class="letterhead" src="' + LETTERHEAD + '" alt="Municipality of Batuan letterhead" onerror="this.style.display=\'none\'">' +
      '<div class="sheet-body">' +
      '<div class="doc-title">Official Receipt</div>' +
      '<div class="doc-sub"><span class="badge">' + esc(data.status) + ' Reservation</span></div>' +
      '<div class="meta">' +
      '<div><div class="k">Received From</div><div class="v">' + esc(data.payor) + '</div></div>' +
      '<div><div class="k">Contact Number</div><div class="v normal">' + esc(data.contact) + '</div></div>' +
      '<div><div class="k">Control Number</div><div class="v">' + esc(data.controlNumber) + '</div></div>' +
      '<div><div class="k">OR Number / Date Paid</div><div class="v">' + esc(data.orNumber) + ' &middot; ' + esc(fmtDate(data.paymentDate || data.permitDate)) + '</div></div>' +
      '<div><div class="k">Facility</div><div class="v">' + esc(data.facility) + '</div></div>' +
      '<div><div class="k">Date &amp; Time of Use</div><div class="v normal">' + esc(reservationDate) + ' &middot; ' + esc(fmtTime(data.startTime)) + ' – ' + esc(fmtTime(data.endTime)) + '</div></div>' +
      '<div><div class="k">Purpose</div><div class="v normal">' + esc(data.purpose) + '</div></div>' +
      '<div><div class="k">Status</div><div class="v">' + esc(data.status) + '</div></div>' +
      '</div>' +
      '<table><thead><tr><th>Nature of Collection</th><th class="amt">Amount</th></tr></thead><tbody>' +
      buildBillingRows(data) +
      '<tr class="total-row"><td>Total Amount Paid</td><td class="amt">' + esc(money(data.total)) + '</td></tr>' +
      '</tbody></table>' +
      '<div class="words"><div class="k">Amount in Words</div>' + esc(data.amountInWords) + ' Pesos Only</div>' +
      '<div class="sign"><div><div class="line">' + esc(data.collector) + '<div class="role">Collecting Officer</div></div></div>' +
      '<div><div class="line">Received Payment<div class="role">LGU Batuan &middot; Facility Reservation System</div></div></div></div>' +
      '<div class="foot">' + receiptFoot + '</div>' +
      '</div>' +
      '</div>';

    var docTitle = view === 'permit'
      ? 'Mayor\'s Permit — ' + esc(data.controlNumber)
      : view === 'receipt'
        ? 'Official Receipt — ' + esc(data.controlNumber)
        : 'Mayor\'s Permit &amp; Receipt — ' + esc(data.controlNumber);
    var toolbarTitle = view === 'permit'
      ? 'Mayor\'s Permit — Letter (8.5&Prime; &times; 11&Prime;)'
      : view === 'receipt'
        ? 'Official Receipt — Letter (8.5&Prime; &times; 11&Prime;)'
        : 'Mayor\'s Permit &amp; Receipt — Letter (8.5&Prime; &times; 11&Prime;)';
    var toolbarHint = view === 'permit'
      ? 'Mayor&rsquo;s Permit. Print on Letter paper or download PDF.'
      : view === 'receipt'
        ? 'Official billing receipt. Print on Letter paper or download PDF.'
        : 'Page 1: Permit &middot; Page 2: Billing receipt. Download PDF or Print on Letter paper.';
    var pdfName = view === 'permit'
      ? 'MayorsPermit-' + esc(data.controlNumber) + '.pdf'
      : view === 'receipt'
        ? 'OfficialReceipt-' + esc(data.controlNumber) + '.pdf'
        : 'MayorsPermit-Receipt-' + esc(data.controlNumber) + '.pdf';
    var bundle = view === 'permit' ? page1 : (view === 'receipt' ? page2 : page1 + page2);

    return '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<title>' + docTitle + '</title>' +
      '<script src="' + window.API_BASE + '/js/vendor/html2pdf.bundle.min.js"></script>' +
      '<style>' + css + '</style></head><body>' +
      '<div class="toolbar no-print"><div><div class="title">' + toolbarTitle + '</div>' +
      '<div class="hint">' + toolbarHint + '</div></div>' +
      '<div class="actions"><button type="button" class="btn-pdf" id="btnDownload">Download PDF</button>' +
      '<button type="button" class="btn-print" id="btnPrint">Print</button>' +
      '<button type="button" class="btn-close" id="btnClose">Close</button></div></div>' +
      '<div id="permitBundle">' + bundle + '</div>' +
      '<script>' +
      'document.getElementById("btnPrint").addEventListener("click",function(){window.print();});' +
      'document.getElementById("btnClose").addEventListener("click",function(){window.close();});' +
      'var btn=document.getElementById("btnDownload");' +
      'btn.addEventListener("click",function(){' +
      'if(!window.html2pdf){alert("PDF generator is still loading. Please try again in a moment.");return;}' +
      'btn.disabled=true;btn.textContent="Preparing PDF...";' +
      'var el=document.getElementById("permitBundle");' +
      'var opt={margin:0,filename:"' + pdfName + '",' +
      'image:{type:"jpeg",quality:0.98},html2canvas:{scale:2,useCORS:true},' +
      'jsPDF:{unit:"in",format:"letter",orientation:"portrait"},pagebreak:{mode:["css","legacy"]}};' +
      'html2pdf().set(opt).from(el).save().then(function(){btn.disabled=false;btn.textContent="Download PDF";})' +
      '.catch(function(){btn.disabled=false;btn.textContent="Download PDF";alert("PDF download failed. You can use Print and choose \\u201CSave as PDF\\u201D instead.");});' +
      '});' +
      '<\/script></body></html>';
  }

  function openPreview(data, mode) {
    var win = window.open('', '_blank');
    if (!win) {
      alert('Popup blocked. Please allow popups for this site to view the document.');
      return;
    }
    win.document.open();
    win.document.write(buildHtml(data, mode));
    win.document.close();
  }

  async function fetchJson(url) {
    var res = await fetch(url);
    if (!res.ok) return null;
    return res.json();
  }

  async function openForReservationMode(reservation, mode) {
    try {
      var payment = null;
      if (reservation.res_id != null) {
        payment = await fetchJson(API + '/api/payments/by-reservation/' + encodeURIComponent(reservation.res_id));
      }
      if (!payment || !payment.payment_id) {
        var fee = Number(reservation.total_fee) || 0;
        if (!fee && !reservation.is_free) {
          var facilities = await fetchJson(API + '/api/facilities');
          if (Array.isArray(facilities)) {
            var match = facilities.find(function (f) {
              return String(f.fac_name || '').trim().toLowerCase() ===
                String(reservation.res_facility || '').trim().toLowerCase();
            });
            if (match) fee = Number(match.fac_cost) || 0;
          }
        }
        payment = { facility_fee: fee, amount_paid: fee };
      }
      openPreview(normalize(reservation, payment), mode);
    } catch (err) {
      console.error(err);
      alert('Unable to load document details. Please check that the backend is running.');
    }
  }

  function openForReservation(reservation) {
    return openForReservationMode(reservation, 'both');
  }

  function openPermitForReservation(reservation) {
    return openForReservationMode(reservation, 'permit');
  }

  function openReceiptForReservation(reservation) {
    return openForReservationMode(reservation, 'receipt');
  }

  function openForPayment(payment, mode) {
    openPreview(normalize(payment, payment), mode || 'both');
  }

  window.LguReceipt = {
    openForReservation: openForReservation,
    openPermitForReservation: openPermitForReservation,
    openReceiptForReservation: openReceiptForReservation,
    openForPayment: openForPayment
  };
})();

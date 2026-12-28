import {
  formatPeso,
  getDefaultGymFeeCatalog,
  getGymFeeCatalog,
  getGymFeeSettingsUpdatedAt,
  saveGymFeeCatalog,
} from './gymnasiumFees.js?v=20261228-13';
import { escapeHtml, showToast } from './utils.js';

const settingsState = {
  saving: false,
};

function fieldAttrs(group, id, field) {
  return `data-setting-group="${escapeHtml(group)}" data-setting-id="${escapeHtml(id)}" data-setting-field="${escapeHtml(field)}"`;
}

function inputBaseClass() {
  return 'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm text-slate-800 outline-none transition focus:border-blue-500 focus:ring-4 focus:ring-blue-100';
}

function textField({ group, id, field, value, label }) {
  return `<input type="text" ${fieldAttrs(group, id, field)} value="${escapeHtml(value ?? '')}" aria-label="${escapeHtml(label)}" class="${inputBaseClass()}">`;
}

function numberField({ group, id, field, value, label }) {
  return `<input type="number" min="0" step="0.01" inputmode="decimal" ${fieldAttrs(group, id, field)} value="${escapeHtml(String(value ?? 0))}" aria-label="${escapeHtml(label)}" class="${inputBaseClass()} text-right font-semibold">`;
}

function sectionCard(title, subtitle, body) {
  return `
    <section class="rounded-xl border border-slate-200 bg-slate-50/80">
      <div class="border-b border-slate-200 px-4 py-3">
        <h4 class="text-xs font-extrabold uppercase tracking-[0.16em] text-blue-700">${escapeHtml(title)}</h4>
        <p class="mt-0.5 text-[11px] font-medium text-slate-500">${escapeHtml(subtitle)}</p>
      </div>
      <div class="p-4">${body}</div>
    </section>
  `;
}

function tableHead(columns) {
  return `
    <thead>
      <tr class="text-[10px] font-bold uppercase tracking-wider text-slate-400">
        ${columns.map((col) => `<th class="${col.className || 'pb-2 pr-3'}">${escapeHtml(col.label)}</th>`).join('')}
      </tr>
    </thead>
  `;
}

function renderPackagesSection(packages) {
  const body = `
    <div class="overflow-x-auto">
      <table class="w-full min-w-[760px] text-left">
        ${tableHead([
          { label: 'Rental Package', className: 'pb-2 pr-3 w-[18%]' },
          { label: 'Inclusions', className: 'pb-2 pr-3' },
          { label: 'Whole Day Resident (₱)', className: 'pb-2 pr-3 text-right w-[16%]' },
          { label: 'Whole Day Non-Resident (₱)', className: 'pb-2 text-right w-[16%]' },
        ])}
        <tbody>
          ${packages
            .map(
              (pkg) => `
                <tr class="border-t border-slate-200/80 align-top">
                  <td class="py-2.5 pr-3">
                    ${textField({ group: 'packages', id: pkg.id, field: 'name', value: pkg.name, label: `${pkg.name} package name` })}
                  </td>
                  <td class="py-2.5 pr-3">
                    ${textField({ group: 'packages', id: pkg.id, field: 'inclusions', value: pkg.inclusions, label: `${pkg.name} inclusions` })}
                  </td>
                  <td class="py-2.5 pr-3">
                    ${numberField({ group: 'packages', id: pkg.id, field: 'residentRate', value: pkg.residentRate, label: `${pkg.name} whole day resident rate` })}
                  </td>
                  <td class="py-2.5">
                    ${numberField({ group: 'packages', id: pkg.id, field: 'nonResidentRate', value: pkg.nonResidentRate, label: `${pkg.name} whole day non-resident rate` })}
                  </td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
  return sectionCard(
    'Gymnasium Rental Packages',
    'Rental package names, inclusions, and Whole Day resident / non-resident rates.',
    body
  );
}

function renderDailyBillingSection(packages) {
  const body = `
    <div class="overflow-x-auto">
      <table class="w-full min-w-[700px] text-left">
        ${tableHead([
          { label: 'Rental Package', className: 'pb-2 pr-3 w-[24%]' },
          { label: 'Resident Half Day (₱)', className: 'pb-2 pr-3 text-right w-[19%]' },
          { label: 'Resident By Hour (₱/hr)', className: 'pb-2 pr-3 text-right w-[19%]' },
          { label: 'Non-Resident Half Day (₱)', className: 'pb-2 pr-3 text-right w-[19%]' },
          { label: 'Non-Resident By Hour (₱/hr)', className: 'pb-2 text-right w-[19%]' },
        ])}
        <tbody>
          ${packages
            .map(
              (pkg) => `
                <tr class="border-t border-slate-200/80 align-middle">
                  <td class="py-2.5 pr-3">
                    <p class="text-sm font-semibold text-slate-800">${escapeHtml(pkg.name)}</p>
                    <p class="mt-0.5 text-[10px] font-medium text-slate-500">Whole Day: ${escapeHtml(formatPeso(pkg.residentRate))} resident · ${escapeHtml(formatPeso(pkg.nonResidentRate))} non-resident</p>
                  </td>
                  <td class="py-2.5 pr-3">
                    ${numberField({ group: 'packages', id: pkg.id, field: 'halfDayResidentRate', value: pkg.halfDayResidentRate, label: `${pkg.name} resident half day rate` })}
                  </td>
                  <td class="py-2.5 pr-3">
                    ${numberField({ group: 'packages', id: pkg.id, field: 'hourlyResidentRate', value: pkg.hourlyResidentRate, label: `${pkg.name} resident hourly rate` })}
                  </td>
                  <td class="py-2.5 pr-3">
                    ${numberField({ group: 'packages', id: pkg.id, field: 'halfDayNonResidentRate', value: pkg.halfDayNonResidentRate, label: `${pkg.name} non-resident half day rate` })}
                  </td>
                  <td class="py-2.5">
                    ${numberField({ group: 'packages', id: pkg.id, field: 'hourlyNonResidentRate', value: pkg.hourlyNonResidentRate, label: `${pkg.name} non-resident hourly rate` })}
                  </td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
    <p class="mt-3 text-[11px] font-medium text-slate-500">Whole Day uses the package rate above. Half Day is a flat rate per reservation day. By Hour is charged as the hourly rate × billed hours per day (hours rounded up, max 8).</p>
  `;
  return sectionCard(
    'Daily Schedule & Billing',
    'Manage the Half Day and By Hour rates used by each day in the reservation Daily Schedule & Billing section.',
    body
  );
}

function renderStandardFeesSection(fees) {
  const body = `
    <div class="overflow-x-auto">
      <table class="w-full min-w-[560px] text-left">
        ${tableHead([
          { label: 'Permit / Deposit', className: 'pb-2 pr-3' },
          { label: 'Billing', className: 'pb-2 pr-3 w-[28%]' },
          { label: 'Amount (₱)', className: 'pb-2 text-right w-[20%]' },
        ])}
        <tbody>
          ${fees
            .map(
              (fee) => `
                <tr class="border-t border-slate-200/80 align-middle">
                  <td class="py-2.5 pr-3">
                    ${textField({ group: 'standardFees', id: fee.id, field: 'label', value: fee.label, label: `${fee.label} label` })}
                  </td>
                  <td class="py-2.5 pr-3 text-xs font-medium text-slate-500">
                    ${fee.perDay ? 'Per day (× reservation days)' : 'One-time per reservation'}
                  </td>
                  <td class="py-2.5">
                    ${numberField({ group: 'standardFees', id: fee.id, field: 'amount', value: fee.amount, label: `${fee.label} amount` })}
                  </td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
  return sectionCard(
    'Permits & Deposit',
    'Standard fees charged with every gymnasium reservation.',
    body
  );
}

function renderAddonsSection(addons) {
  const body = `
    <div class="overflow-x-auto">
      <table class="w-full min-w-[560px] text-left">
        ${tableHead([
          { label: 'Add-on / Service', className: 'pb-2 pr-3' },
          { label: 'Amount (₱)', className: 'pb-2 text-right w-[20%]' },
        ])}
        <tbody>
          ${addons
            .map(
              (addon) => `
                <tr class="border-t border-slate-200/80 align-middle">
                  <td class="py-2.5 pr-3">
                    ${textField({ group: 'addons', id: addon.id, field: 'label', value: addon.label, label: `${addon.label} label` })}
                  </td>
                  <td class="py-2.5">
                    ${numberField({ group: 'addons', id: addon.id, field: 'amount', value: addon.amount, label: `${addon.label} amount` })}
                  </td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
  return sectionCard(
    'Add-on Rental Fees',
    'Optional gymnasium equipment and services selected during reservation.',
    body
  );
}

function renderPersonnelSection(personnel) {
  const body = `
    <div class="overflow-x-auto">
      <table class="w-full min-w-[620px] text-left">
        ${tableHead([
          { label: 'Personnel / Operator', className: 'pb-2 pr-3' },
          { label: 'Day Shift (₱)', className: 'pb-2 pr-3 text-right w-[20%]' },
          { label: 'Night Shift (₱)', className: 'pb-2 text-right w-[20%]' },
        ])}
        <tbody>
          ${personnel
            .map(
              (person) => `
                <tr class="border-t border-slate-200/80 align-middle">
                  <td class="py-2.5 pr-3">
                    ${textField({ group: 'personnel', id: person.id, field: 'label', value: person.label, label: `${person.label} label` })}
                  </td>
                  <td class="py-2.5 pr-3">
                    ${numberField({ group: 'personnel', id: person.id, field: 'dayRate', value: person.dayRate, label: `${person.label} day rate` })}
                  </td>
                  <td class="py-2.5">
                    ${numberField({ group: 'personnel', id: person.id, field: 'nightRate', value: person.nightRate, label: `${person.label} night rate` })}
                  </td>
                </tr>
              `
            )
            .join('')}
        </tbody>
      </table>
    </div>
  `;
  return sectionCard(
    'Caretaker / Operators Fee',
    'Shift rates applied during weekends, holidays, and night overtime.',
    body
  );
}

function formatUpdatedLabel() {
  const el = document.getElementById('settingsLastUpdated');
  if (!el) return;
  const updatedAt = getGymFeeSettingsUpdatedAt();
  if (!updatedAt) {
    el.textContent = 'Default prices';
    return;
  }
  const date = new Date(updatedAt);
  if (Number.isNaN(date.getTime())) {
    el.textContent = 'Saved';
    return;
  }
  el.textContent = `Last saved: ${date.toLocaleString('en-PH', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })}`;
}

function setStatus(message, tone = 'muted') {
  const el = document.getElementById('settingsStatus');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('text-slate-500', 'text-emerald-600', 'text-rose-600');
  const toneClass = tone === 'success' ? 'text-emerald-600' : tone === 'error' ? 'text-rose-600' : 'text-slate-500';
  el.classList.add(toneClass);
}

function renderSettingsForm(catalog) {
  const container = document.getElementById('settingsForm');
  if (!container) return;

  const safe = catalog || getGymFeeCatalog();
  container.innerHTML = [
    renderPackagesSection(safe.packages || []),
    renderDailyBillingSection(safe.packages || []),
    renderStandardFeesSection(safe.standardFees || []),
    renderAddonsSection(safe.addons || []),
    renderPersonnelSection(safe.personnel || []),
    '<p class="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-[11px] font-medium text-blue-700">Reservations saved before a price change keep the rates that were in effect when they were booked. New reservations and updated bookings use the prices saved here.</p>',
  ].join('');

  formatUpdatedLabel();
  container.dataset.rendered = 'true';
}

function markInvalid(input) {
  input.classList.add('border-rose-400', 'ring-4', 'ring-rose-100');
}

function clearInvalid(input) {
  input.classList.remove('border-rose-400', 'ring-4', 'ring-rose-100');
}

function collectCatalogFromForm() {
  const catalog = getGymFeeCatalog();
  const errors = [];
  const inputs = document.querySelectorAll('#settingsForm [data-setting-group]');

  inputs.forEach((input) => {
    clearInvalid(input);
    const group = input.dataset.settingGroup;
    const id = input.dataset.settingId;
    const field = input.dataset.settingField;
    const entry = (catalog[group] || []).find((item) => item.id === id);
    if (!entry) return;

    const label = input.getAttribute('aria-label') || 'Value';

    if (input.type === 'number') {
      const raw = String(input.value ?? '').trim();
      const amount = Number(raw);
      if (!raw || !Number.isFinite(amount) || amount < 0 || amount > 100000000) {
        errors.push(`${label} must be a valid non-negative amount.`);
        markInvalid(input);
        return;
      }
      entry[field] = Math.round(amount * 100) / 100;
    } else {
      const text = String(input.value ?? '').trim();
      if (!text) {
        errors.push(`${label} cannot be empty.`);
        markInvalid(input);
        return;
      }
      entry[field] = text;
    }
  });

  return { catalog, errors };
}

async function handleSaveSettings() {
  if (settingsState.saving) return;

  const { catalog, errors } = collectCatalogFromForm();
  if (errors.length) {
    setStatus(errors[0], 'error');
    showToast(errors[0], 'error');
    return;
  }

  const saveBtn = document.getElementById('saveSettingsBtn');
  settingsState.saving = true;
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving...';
  }
  setStatus('Saving price settings...', 'muted');

  try {
    const saved = await saveGymFeeCatalog(catalog);
    renderSettingsForm(saved);
    setStatus('Price settings saved successfully.', 'success');
    showToast('Price settings saved successfully.', 'success');
  } catch (error) {
    console.error('Failed to save price settings:', error);
    const message = error?.message || 'Unable to save price settings.';
    setStatus(message, 'error');
    showToast(message, 'error');
  } finally {
    settingsState.saving = false;
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save Changes';
    }
  }
}

function handleResetDefaults() {
  if (!confirm('Load the default prices into the form? Click Save Changes afterwards to apply them.')) return;
  renderSettingsForm(getDefaultGymFeeCatalog());
  setStatus('Default prices loaded. Click Save Changes to apply them.', 'muted');
  showToast('Default prices loaded in the form.', 'info');
}

export function initSettingsPage() {
  const container = document.getElementById('settingsForm');
  if (!container) return;

  const saveBtn = document.getElementById('saveSettingsBtn');
  const resetBtn = document.getElementById('resetSettingsBtn');

  if (saveBtn && !saveBtn.dataset.bound) {
    saveBtn.dataset.bound = 'true';
    saveBtn.addEventListener('click', handleSaveSettings);
  }
  if (resetBtn && !resetBtn.dataset.bound) {
    resetBtn.dataset.bound = 'true';
    resetBtn.addEventListener('click', handleResetDefaults);
  }

  renderSettingsForm(getGymFeeCatalog());
}

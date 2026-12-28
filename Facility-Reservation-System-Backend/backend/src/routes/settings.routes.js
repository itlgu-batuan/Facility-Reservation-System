const express = require('express');
const router = express.Router();
const db = require('../config/db');

const SETTING_KEY = 'gym_fee_catalog';
const MAX_AMOUNT = 100000000;

// Defaults mirror Facility-Reservation-System-Frontend/public/js/gymnasiumFees.js.
// They are used when no saved settings exist yet.
const DEFAULT_GYM_FEE_CATALOG = {
  packages: [
    { id: 'pkg_1_1', name: 'Package 1.1', inclusions: 'Venue Only', residentRate: 1000, nonResidentRate: 1500, halfDayResidentRate: 500, halfDayNonResidentRate: 750, hourlyResidentRate: 125, hourlyNonResidentRate: 187.5 },
    { id: 'pkg_1_2', name: 'Package 1.2', inclusions: 'Venue, Industrial Fan', residentRate: 2000, nonResidentRate: 2500, halfDayResidentRate: 1000, halfDayNonResidentRate: 1250, hourlyResidentRate: 250, hourlyNonResidentRate: 312.5 },
    { id: 'pkg_1_3', name: 'Package 1.3', inclusions: 'Venue, Industrial Fan, Ordinary Lights', residentRate: 3000, nonResidentRate: 3500, halfDayResidentRate: 1500, halfDayNonResidentRate: 1750, hourlyResidentRate: 375, hourlyNonResidentRate: 437.5 },
    { id: 'pkg_2', name: 'Package 2', inclusions: 'Venue, Chairs, Bleachers, Lighting System, Built-in Sound System', residentRate: 4000, nonResidentRate: 5000, halfDayResidentRate: 2000, halfDayNonResidentRate: 2500, hourlyResidentRate: 500, hourlyNonResidentRate: 625 },
    { id: 'pkg_3', name: 'Package 3', inclusions: 'Package 2 FREE, Industrial Fan', residentRate: 5000, nonResidentRate: 6000, halfDayResidentRate: 2500, halfDayNonResidentRate: 3000, hourlyResidentRate: 625, hourlyNonResidentRate: 750 },
    { id: 'pkg_4', name: 'Package 4', inclusions: 'Package 3 FREE, Built-in Stage LED Wall Screen', residentRate: 15000, nonResidentRate: 17000, halfDayResidentRate: 7500, halfDayNonResidentRate: 8500, hourlyResidentRate: 1875, hourlyNonResidentRate: 2125 },
  ],
  standardFees: [
    { id: 'mayors_permit', label: "Mayor's Permit", amount: 200, perDay: true },
    { id: 'police_cert', label: 'Police Certification', amount: 100 },
    { id: 'garbage_deposit', label: 'Garbage Fee (Deposit)', amount: 1000 },
  ],
  addons: [
    { id: 'scoreboard_timer', label: 'Digital Shoot, Clock, Score Board and Timer', amount: 200 },
  ],
  personnel: [
    { id: 'caretaker', label: 'Caretaker', dayRate: 500, nightRate: 500 },
    { id: 'led_wall', label: 'LED Wall', dayRate: 500, nightRate: 500 },
    { id: 'stage_lighting', label: 'Stage Lighting System', dayRate: 500, nightRate: 500 },
    { id: 'sound_system', label: 'Sound System', dayRate: 500, nightRate: 500 },
    { id: 'utility', label: 'Utility', dayRate: 500, nightRate: 500 },
  ],
};

function defaultCatalog() {
  return JSON.parse(JSON.stringify(DEFAULT_GYM_FEE_CATALOG));
}

function findItem(list, id) {
  return Array.isArray(list)
    ? list.find((item) => item && String(item.id) === id)
    : null;
}

function cleanText(value, fallback, maxLength) {
  const text = String(value ?? '').trim();
  return text ? text.slice(0, maxLength) : fallback;
}

function parseAmount(value, fallback, label, errors) {
  if (value === undefined || value === null || value === '') return fallback;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    errors.push(`${label} must be a valid non-negative amount.`);
    return fallback;
  }
  if (amount > MAX_AMOUNT) {
    errors.push(`${label} is too large.`);
    return fallback;
  }
  return Math.round(amount * 100) / 100;
}

function roundMoney(value) {
  return Math.round(Number(value) * 100) / 100;
}

function buildCatalog(raw) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const errors = [];

  const packages = DEFAULT_GYM_FEE_CATALOG.packages.map((def) => {
    const item = findItem(source.packages, def.id) || {};
    const residentRate = parseAmount(item.residentRate, def.residentRate, `${def.name} whole day resident rate`, errors);
    const nonResidentRate = parseAmount(item.nonResidentRate, def.nonResidentRate, `${def.name} whole day non-resident rate`, errors);
    return {
      id: def.id,
      name: cleanText(item.name, def.name, 120),
      inclusions: cleanText(item.inclusions, def.inclusions, 500),
      residentRate,
      nonResidentRate,
      halfDayResidentRate: parseAmount(
        item.halfDayResidentRate,
        roundMoney(residentRate / 2),
        `${def.name} resident half day rate`,
        errors
      ),
      halfDayNonResidentRate: parseAmount(
        item.halfDayNonResidentRate,
        roundMoney(nonResidentRate / 2),
        `${def.name} non-resident half day rate`,
        errors
      ),
      hourlyResidentRate: parseAmount(
        item.hourlyResidentRate,
        roundMoney(residentRate / 8),
        `${def.name} resident hourly rate`,
        errors
      ),
      hourlyNonResidentRate: parseAmount(
        item.hourlyNonResidentRate,
        roundMoney(nonResidentRate / 8),
        `${def.name} non-resident hourly rate`,
        errors
      ),
    };
  });

  const standardFees = DEFAULT_GYM_FEE_CATALOG.standardFees.map((def) => {
    const item = findItem(source.standardFees, def.id) || {};
    return {
      id: def.id,
      label: cleanText(item.label, def.label, 150),
      amount: parseAmount(item.amount, def.amount, `${def.label} amount`, errors),
      perDay: Boolean(def.perDay),
    };
  });

  const addons = DEFAULT_GYM_FEE_CATALOG.addons.map((def) => {
    const item = findItem(source.addons, def.id) || {};
    return {
      id: def.id,
      label: cleanText(item.label, def.label, 200),
      amount: parseAmount(item.amount, def.amount, `${def.label} amount`, errors),
    };
  });

  const personnel = DEFAULT_GYM_FEE_CATALOG.personnel.map((def) => {
    const item = findItem(source.personnel, def.id) || {};
    return {
      id: def.id,
      label: cleanText(item.label, def.label, 120),
      dayRate: parseAmount(item.dayRate, def.dayRate, `${def.label} day rate`, errors),
      nightRate: parseAmount(item.nightRate, def.nightRate, `${def.label} night rate`, errors),
    };
  });

  if (errors.length) return { error: errors[0] };
  return { catalog: { packages, standardFees, addons, personnel } };
}

// ===============================
// GET GYMNASIUM PRICE SETTINGS
// ===============================
router.get('/gym-fees', async (req, res) => {
  try {
    const [rows] = await db.query(
      'SELECT setting_value, updated_at FROM app_settings WHERE setting_key = ?',
      [SETTING_KEY]
    );

    if (!rows.length) {
      return res.json({
        success: true,
        catalog: defaultCatalog(),
        defaults: defaultCatalog(),
        updatedAt: null,
      });
    }

    let catalog = defaultCatalog();
    try {
      const parsed = buildCatalog(JSON.parse(rows[0].setting_value));
      if (parsed.catalog) catalog = parsed.catalog;
    } catch (parseError) {
      console.warn('Saved gym fee catalog is unreadable; serving defaults.');
    }

    res.json({
      success: true,
      catalog,
      defaults: defaultCatalog(),
      updatedAt: rows[0].updated_at || null,
    });
  } catch (err) {
    // Table may not exist yet on a fresh database; fall back to defaults.
    if (err && (err.code === 'ER_NO_SUCH_TABLE' || err.errno === 1146)) {
      return res.json({
        success: true,
        catalog: defaultCatalog(),
        defaults: defaultCatalog(),
        updatedAt: null,
      });
    }
    console.error('GET GYM FEES SETTINGS ERROR:', err);
    res.status(500).json({
      success: false,
      message: 'Error fetching price settings',
    });
  }
});

// ===============================
// UPDATE GYMNASIUM PRICE SETTINGS
// ===============================
router.put('/gym-fees', async (req, res) => {
  try {
    const role = String(req.headers['x-user-role'] || '').trim().toLowerCase();
    if (role !== 'super admin') {
      return res.status(403).json({
        success: false,
        message: 'Only Super Admin can update price settings.',
      });
    }

    const payload = req.body && typeof req.body === 'object' && req.body.catalog
      ? req.body.catalog
      : req.body;
    const result = buildCatalog(payload);
    if (result.error) {
      return res.status(400).json({ success: false, message: result.error });
    }

    await db.query(
      `INSERT INTO app_settings (setting_key, setting_value)
       VALUES (?, ?)
       ON DUPLICATE KEY UPDATE
         setting_value = VALUES(setting_value),
         updated_at = CURRENT_TIMESTAMP`,
      [SETTING_KEY, JSON.stringify(result.catalog)]
    );

    res.json({
      success: true,
      message: 'Price settings saved successfully.',
      catalog: result.catalog,
    });
  } catch (err) {
    console.error('UPDATE GYM FEES SETTINGS ERROR:', err);
    res.status(500).json({
      success: false,
      message: 'Error saving price settings',
    });
  }
});

module.exports = router;

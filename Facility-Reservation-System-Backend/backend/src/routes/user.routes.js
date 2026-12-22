const express = require('express');
const router = express.Router();
const db = require('../config/db');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const PROFILE_PIC_DIR = path.join(__dirname, '../../uploads/profile-pictures');
fs.mkdirSync(PROFILE_PIC_DIR, { recursive: true });

const uploadProfilePic = multer({
  storage: multer.diskStorage({
    destination: PROFILE_PIC_DIR,
    filename: (req, file, cb) => cb(null, `tmp-${Date.now()}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Please upload an image file (JPG, PNG, GIF, or WebP).'));
  },
});

// GET ALL USERS
router.get('/', async (req, res) => {
  try {
    const [results] = await db.query("SELECT * FROM users");
    res.json(results);
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// ADD USER
router.post('/', async (req, res) => {
  try {
    const { user_fullname, user_name, password, user_type } = req.body;

    const sql = `
      INSERT INTO users (user_fullname, user_name, password, user_type)
      VALUES (?, ?, ?, ?)
    `;

    const [result] = await db.query(sql, [
      user_fullname,
      user_name,
      password,
      user_type
    ]);

    res.json({
      success: true,
      id: result.insertId
    });

  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET GYMNASIUM USERS (read-only, no passwords)
router.get('/role/gymnasium', async (req, res) => {
  try {
    const [results] = await db.query(`
      SELECT user_id, user_fullname, user_name, user_type, created_at
      FROM users
      WHERE LOWER(TRIM(user_type)) = 'gymnasium user'
      ORDER BY user_fullname ASC
    `);
    res.json(results);
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// GET ONE USER
router.get('/:id', async (req, res) => {
  try {
    const [result] = await db.query(
      "SELECT * FROM users WHERE user_id = ?",
      [req.params.id]
    );

    res.json(result[0]);
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// UPDATE USER
router.put('/:id', async (req, res) => {
  try {
    const { user_fullname, user_name, user_type } = req.body;

    await db.query(
      `UPDATE users 
       SET user_fullname=?, user_name=?, user_type=? 
       WHERE user_id=?`,
      [user_fullname, user_name, user_type, req.params.id]
    );

    res.json({ success: true, message: "Updated" });

  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// PROFILE PICTURE
router.get('/:id/profile-picture', async (req, res) => {
  try {
    const files = fs.readdirSync(PROFILE_PIC_DIR).filter((f) => f.startsWith(`profile-${req.params.id}.`));
    if (!files.length) {
      return res.status(404).json({ success: false, message: 'No profile picture' });
    }
    res.sendFile(path.join(PROFILE_PIC_DIR, files[0]));
  } catch (err) {
    res.status(404).json({ success: false, message: 'No profile picture' });
  }
});

// UPDATE OWN PROFILE (name / username / picture)
router.put('/:id/profile', uploadProfilePic.single('profile_picture'), async (req, res) => {
  try {
    const [rows] = await db.query('SELECT * FROM users WHERE user_id = ?', [req.params.id]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    const current = rows[0];
    const fullName = String(req.body.user_fullname ?? current.user_fullname ?? '').trim();
    const userName = String(req.body.user_name ?? current.user_name ?? '').trim();
    if (!fullName) {
      return res.status(400).json({ success: false, message: 'Full name is required.' });
    }
    if (!userName) {
      return res.status(400).json({ success: false, message: 'Username is required.' });
    }
    if (userName !== current.user_name) {
      const [dup] = await db.query('SELECT user_id FROM users WHERE user_name = ? AND user_id <> ?', [userName, req.params.id]);
      if (dup.length) {
        return res.status(400).json({ success: false, message: 'Username is already taken.' });
      }
    }

    await db.query(
      'UPDATE users SET user_fullname = ?, user_name = ? WHERE user_id = ?',
      [fullName, userName, req.params.id]
    );

    let pictureUrl = null;
    if (req.file) {
      const ext = path.extname(req.file.originalname).toLowerCase() || path.extname(req.file.path) || '.png';
      const targetName = `profile-${req.params.id}${ext}`;
      fs.readdirSync(PROFILE_PIC_DIR)
        .filter((f) => f.startsWith(`profile-${req.params.id}.`) && f !== targetName)
        .forEach((f) => { try { fs.unlinkSync(path.join(PROFILE_PIC_DIR, f)); } catch (e) {} });
      fs.renameSync(req.file.path, path.join(PROFILE_PIC_DIR, targetName));
      pictureUrl = `/api/users/${req.params.id}/profile-picture`;
    }

    const [updated] = await db.query(
      'SELECT user_id, user_fullname, user_name, user_type FROM users WHERE user_id = ?',
      [req.params.id]
    );
    res.json({ success: true, message: 'Profile updated', user: updated[0], pictureUrl });
  } catch (err) {
    console.error(err);
    res.status(500).json({ success: false, message: err.message });
  }
});

// CHANGE PASSWORD (current password required)
router.put('/:id/password', async (req, res) => {
  try {
    const currentPassword = String(req.body.current_password ?? '');
    const newPassword = String(req.body.new_password ?? '');
    if (!newPassword || newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'New password must be at least 8 characters.' });
    }
    const [rows] = await db.query('SELECT password FROM users WHERE user_id = ?', [req.params.id]);
    if (!rows.length) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    if (String(rows[0].password ?? '') !== currentPassword.trim()) {
      return res.status(401).json({ success: false, message: 'Current password is incorrect.' });
    }
    await db.query('UPDATE users SET password = ? WHERE user_id = ?', [newPassword, req.params.id]);
    res.json({ success: true, message: 'Password changed successfully' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// DELETE USER
router.delete('/:id', async (req, res) => {
  try {
    const targetId = String(req.params.id);
    const actorId = req.headers['x-actor-id'] != null ? String(req.headers['x-actor-id']) : null;

    if (actorId && actorId === targetId) {
      return res.status(403).json({
        success: false,
        message: 'You cannot delete your own currently logged-in account. Another Super Admin must delete it.'
      });
    }

    const [targetRows] = await db.query(
      'SELECT user_id, user_type FROM users WHERE user_id = ?',
      [targetId]
    );
    if (!targetRows.length) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (String(targetRows[0].user_type || '').trim().toLowerCase() === 'super admin') {
      const [superAdmins] = await db.query(
        "SELECT COUNT(*) AS count FROM users WHERE LOWER(TRIM(user_type)) = 'super admin'"
      );
      if ((superAdmins[0]?.count || 0) <= 1) {
        return res.status(400).json({
          success: false,
          message: 'Cannot delete the last remaining Super Admin account.'
        });
      }
    }

    await db.query("DELETE FROM users WHERE user_id = ?", [targetId]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

module.exports = router;
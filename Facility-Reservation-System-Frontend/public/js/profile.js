import { showToast } from './utils.js';

const API_BASE = 'http://' + window.location.hostname + ':3001';

let currentUser = null;
let selectedFile = null;

function initialsOf(name) {
  return (String(name || '')
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)) || 'GU';
}

function setAvatar(src, name) {
  const img = document.getElementById('profileAvatarImg');
  const initials = document.getElementById('profileAvatarInitials');
  if (!img || !initials) return;
  if (src) {
    img.onload = () => { img.classList.remove('hidden'); initials.classList.add('hidden'); };
    img.onerror = () => { img.classList.add('hidden'); initials.classList.remove('hidden'); initials.textContent = initialsOf(name); };
    img.src = src;
  } else {
    img.classList.add('hidden');
    initials.classList.remove('hidden');
    initials.textContent = initialsOf(name);
  }
}

function updateSidebarIdentity(fullName, pictureUrl) {
  const nameLabel = document.getElementById('userNameLabel');
  if (nameLabel) nameLabel.textContent = fullName;
  const initialsEl = document.getElementById('userInitials');
  if (initialsEl && pictureUrl) {
    const img = new Image();
    img.alt = 'Profile picture';
    img.className = 'h-full w-full rounded-xl object-cover';
    img.onload = () => { initialsEl.innerHTML = ''; initialsEl.appendChild(img); };
    img.src = pictureUrl;
  } else if (initialsEl) {
    initialsEl.textContent = initialsOf(fullName);
  }
}

async function resolveCurrentUser() {
  const savedId = localStorage.getItem('userId');
  if (savedId) {
    const res = await fetch(`${API_BASE}/api/users/${savedId}`);
    if (res.ok) {
      const user = await res.json();
      if (user && user.user_id) return user;
    }
  }

  const res = await fetch(`${API_BASE}/api/users`);
  if (!res.ok) return null;
  const users = await res.json();
  if (!Array.isArray(users)) return null;

  const username = String(localStorage.getItem('username') || '').trim().toLowerCase();
  const name = String(localStorage.getItem('name') || '').trim().toLowerCase();
  const role = String(localStorage.getItem('role') || '').trim().toLowerCase();

  return users.find((u) => username && String(u.user_name || '').trim().toLowerCase() === username)
    || users.find((u) => name
      && String(u.user_fullname || '').trim().toLowerCase() === name
      && String(u.user_type || '').trim().toLowerCase() === role)
    || null;
}

function pictureUrlFor(id) {
  const v = localStorage.getItem('profilePicUpdatedAt') || '';
  return `${API_BASE}/api/users/${id}/profile-picture${v ? `?v=${v}` : ''}`;
}

async function loadProfile() {
  const message = document.getElementById('profileMessage');
  try {
    currentUser = await resolveCurrentUser();
    if (!currentUser) {
      if (message) message.textContent = 'Could not find your profile. Please sign out and sign in again.';
      return;
    }

    localStorage.setItem('userId', String(currentUser.user_id));
    localStorage.setItem('username', String(currentUser.user_name || ''));
    localStorage.setItem('name', String(currentUser.user_fullname || ''));

    const fullNameInput = document.getElementById('profileFullName');
    const userNameInput = document.getElementById('profileUsername');
    const userTypeInput = document.getElementById('profileUserType');
    if (fullNameInput) fullNameInput.value = currentUser.user_fullname || '';
    if (userNameInput) userNameInput.value = currentUser.user_name || '';
    if (userTypeInput) userTypeInput.value = currentUser.user_type || '';

    setAvatar(pictureUrlFor(currentUser.user_id), currentUser.user_fullname);
    updateSidebarIdentity(currentUser.user_fullname, pictureUrlFor(currentUser.user_id));
  } catch (err) {
    console.error(err);
    if (message) message.textContent = 'Unable to load your profile. Please check that the backend is running.';
  }
}

async function saveProfile() {
  if (!currentUser) {
    showToast('Profile not loaded yet. Please refresh the page.', 'error');
    return;
  }

  const fullName = document.getElementById('profileFullName')?.value.trim();
  const userName = document.getElementById('profileUsername')?.value.trim();
  if (!fullName) {
    showToast('Profile name is required.', 'error');
    document.getElementById('profileFullName')?.focus();
    return;
  }
  if (!userName) {
    showToast('Username is required.', 'error');
    document.getElementById('profileUsername')?.focus();
    return;
  }

  const form = new FormData();
  form.append('user_fullname', fullName);
  form.append('user_name', userName);
  if (selectedFile) form.append('profile_picture', selectedFile);

  const saveBtn = document.getElementById('saveProfileBtn');
  if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving...'; }

  try {
    const res = await fetch(`${API_BASE}/api/users/${currentUser.user_id}/profile`, {
      method: 'PUT',
      body: form,
    });
    const result = await res.json().catch(() => ({}));
    if (res.status === 404 && !result.message) {
      throw new Error('Profile API not found (404). Please restart the backend server (Ctrl+C, then npm start), then try again.');
    }
    if (!res.ok || result.success === false) {
      throw new Error(result.message || 'Failed to save profile.');
    }

    const updated = result.user || {};
    const pictureUrl = result.pictureUrl
      ? `${API_BASE}${result.pictureUrl}?v=${Date.now()}`
      : pictureUrlFor(currentUser.user_id);

    localStorage.setItem('name', updated.user_fullname || fullName);
    localStorage.setItem('username', updated.user_name || userName);
    localStorage.setItem('userId', String(currentUser.user_id));
    if (selectedFile || result.pictureUrl) {
      localStorage.setItem('profilePicUpdatedAt', String(Date.now()));
    }
    currentUser = { ...currentUser, ...updated };
    selectedFile = null;
    const fileInput = document.getElementById('profilePictureInput');
    if (fileInput) fileInput.value = '';

    setAvatar(pictureUrl, fullName);
    updateSidebarIdentity(fullName, pictureUrl);
    showToast('Profile saved successfully.', 'success');
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Failed to save profile.', 'error');
  } finally {
    if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = 'Save Profile'; }
  }
}

async function changePassword() {
  if (!currentUser) {
    showToast('Profile not loaded yet. Please refresh the page.', 'error');
    return;
  }

  const currentPassword = document.getElementById('currentPassword')?.value || '';
  const newPassword = document.getElementById('newPassword')?.value || '';
  const confirmPassword = document.getElementById('confirmPassword')?.value || '';

  if (!currentPassword) {
    showToast('Please enter your current password.', 'error');
    return;
  }
  if (!newPassword || newPassword.length < 8) {
    showToast('New password must be at least 8 characters.', 'error');
    return;
  }
  if (newPassword !== confirmPassword) {
    showToast('New passwords do not match.', 'error');
    return;
  }

  const btn = document.getElementById('changePasswordBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Changing...'; }

  try {
    const res = await fetch(`${API_BASE}/api/users/${currentUser.user_id}/password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
    const result = await res.json().catch(() => ({}));
    if (!res.ok || result.success === false) {
      throw new Error(result.message || 'Failed to change password.');
    }
    showToast('Password changed successfully.', 'success');
    ['currentPassword', 'newPassword', 'confirmPassword'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Failed to change password.', 'error');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = 'Change Password'; }
  }
}

function bindPasswordToggles() {
  document.querySelectorAll('[data-password-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.passwordToggle);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.classList.toggle('is-visible', show);
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
      btn.title = show ? 'Hide password' : 'Show password';
      input.focus();
    });
  });
}

/* ---- Avatar cropper: drag to reposition, slider to zoom, square output ---- */
let cropState = null;
let cropDrag = null;

function clampCropOffsets() {
  if (!cropState) return;
  const scale = cropState.baseScale * cropState.zoom;
  const dispW = cropState.img.naturalWidth * scale;
  const dispH = cropState.img.naturalHeight * scale;
  cropState.x = Math.min(0, Math.max(cropState.size - dispW, cropState.x));
  cropState.y = Math.min(0, Math.max(cropState.size - dispH, cropState.y));
}

function renderCrop() {
  if (!cropState) return;
  const imgEl = document.getElementById('cropImage');
  if (!imgEl) return;
  clampCropOffsets();
  const scale = cropState.baseScale * cropState.zoom;
  imgEl.style.width = `${cropState.img.naturalWidth * scale}px`;
  imgEl.style.height = `${cropState.img.naturalHeight * scale}px`;
  imgEl.style.left = `${cropState.x}px`;
  imgEl.style.top = `${cropState.y}px`;
}

function openCropper(file) {
  const modal = document.getElementById('cropModal');
  const stage = document.getElementById('cropStage');
  const imgEl = document.getElementById('cropImage');
  const zoom = document.getElementById('cropZoom');
  if (!modal || !stage || !imgEl) return;

  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    const size = stage.clientWidth || 320;
    const baseScale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
    cropState = { img, url, baseScale, zoom: 1, size, x: 0, y: 0 };
    cropState.x = (size - img.naturalWidth * baseScale) / 2;
    cropState.y = (size - img.naturalHeight * baseScale) / 2;
    if (zoom) zoom.value = '100';
    imgEl.src = url;
    renderCrop();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  };
  img.onerror = () => {
    URL.revokeObjectURL(url);
    showToast('Could not open that image. Please choose a valid photo.', 'error');
    const fileInput = document.getElementById('profilePictureInput');
    if (fileInput) fileInput.value = '';
  };
  img.src = url;
}

function closeCropper(restorePreview) {
  const modal = document.getElementById('cropModal');
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }
  if (cropState) {
    URL.revokeObjectURL(cropState.url);
    cropState = null;
  }
  cropDrag = null;
  const fileInput = document.getElementById('profilePictureInput');
  if (fileInput) fileInput.value = '';

  if (restorePreview) {
    const name = document.getElementById('profileFullName')?.value || currentUser?.user_fullname;
    if (selectedFile) {
      setAvatar(URL.createObjectURL(selectedFile), name);
    } else if (currentUser) {
      setAvatar(pictureUrlFor(currentUser.user_id), name);
    }
  }
}

function applyCrop() {
  if (!cropState) return;
  const scale = cropState.baseScale * cropState.zoom;
  const output = 512;
  const canvas = document.createElement('canvas');
  canvas.width = output;
  canvas.height = output;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(
    cropState.img,
    -cropState.x / scale,
    -cropState.y / scale,
    cropState.size / scale,
    cropState.size / scale,
    0, 0, output, output
  );
  canvas.toBlob((blob) => {
    if (!blob) {
      showToast('Could not crop that photo. Please try another one.', 'error');
      return;
    }
    selectedFile = new File([blob], 'profile-picture.png', { type: 'image/png' });
    const name = document.getElementById('profileFullName')?.value || currentUser?.user_fullname;
    setAvatar(URL.createObjectURL(selectedFile), name);
    closeCropper(false);
    showToast('Photo cropped — click Save Profile to apply.', 'success');
  }, 'image/png');
}

function bindCropperControls() {
  const stage = document.getElementById('cropStage');
  const zoom = document.getElementById('cropZoom');

  document.getElementById('applyCropBtn')?.addEventListener('click', applyCrop);
  document.getElementById('cancelCropBtn')?.addEventListener('click', () => closeCropper(true));
  document.getElementById('cancelCropBtn2')?.addEventListener('click', () => closeCropper(true));

  zoom?.addEventListener('input', () => {
    if (!cropState) return;
    cropState.zoom = Number(zoom.value) / 100;
    renderCrop();
  });

  stage?.addEventListener('pointerdown', (event) => {
    if (!cropState) return;
    cropDrag = { x: event.clientX, y: event.clientY, offsetX: cropState.x, offsetY: cropState.y };
    stage.setPointerCapture?.(event.pointerId);
    stage.style.cursor = 'grabbing';
  });
  stage?.addEventListener('pointermove', (event) => {
    if (!cropState || !cropDrag) return;
    cropState.x = cropDrag.offsetX + (event.clientX - cropDrag.x);
    cropState.y = cropDrag.offsetY + (event.clientY - cropDrag.y);
    renderCrop();
  });
  const endDrag = () => {
    cropDrag = null;
    if (stage) stage.style.cursor = 'grab';
  };
  stage?.addEventListener('pointerup', endDrag);
  stage?.addEventListener('pointercancel', endDrag);
}

export function initProfilePage() {
  const fullNameInput = document.getElementById('profileFullName');
  if (!fullNameInput) return;

  bindPasswordToggles();

  const fileInput = document.getElementById('profilePictureInput');
  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0] || null;
    if (!file) return;
    if (!file.type?.startsWith('image/')) {
      showToast('Please select an image file.', 'error');
      fileInput.value = '';
      return;
    }
    openCropper(file);
  });

  bindCropperControls();

  document.getElementById('saveProfileBtn')?.addEventListener('click', saveProfile);
  document.getElementById('changePasswordBtn')?.addEventListener('click', changePassword);

  loadProfile();
}

document.addEventListener('DOMContentLoaded', initProfilePage);

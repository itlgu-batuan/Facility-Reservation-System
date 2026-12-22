function setMessage(element, text, color) {
  element.textContent = text;
  element.style.color = color;
}

function initLoginForm() {
  const loginForm = document.getElementById('loginForm');
  if (!loginForm) return;

  const passwordInput = document.getElementById('password');
  const togglePassword = document.getElementById('togglePassword');
  const loginMessage = document.getElementById('loginMessage');
  const submitButton = document.getElementById('loginSubmitBtn') || loginForm.querySelector('button[type="submit"]');

  try {
    if (sessionStorage.getItem('logoutReason') === 'inactivity') {
      sessionStorage.removeItem('logoutReason');
      setMessage(loginMessage, 'You were automatically signed out after 10 minutes of inactivity.', '#fcd34d');
    }
  } catch (error) {
    // sessionStorage unavailable; ignore
  }

  if (togglePassword && passwordInput) {
    togglePassword.addEventListener('click', () => {
      const isHidden = passwordInput.type === 'password';
      passwordInput.type = isHidden ? 'text' : 'password';
      togglePassword.textContent = isHidden ? 'Hide' : 'Show';
      togglePassword.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    });
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();

    const username = document.getElementById('user_name').value.trim();
    const password = passwordInput.value;

    if (!username || !password) {
      setMessage(loginMessage, 'Please enter both username and password.', '#fcd34d');
      return;
    }

    const originalText = submitButton ? submitButton.textContent : '';
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = 'Signing in...';
    }

    try {
      const response = await fetch(window.API_BASE + '/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_name: username, password }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        setMessage(loginMessage, data.message || 'Incorrect username or password.', '#fca5a5');
        return;
      }

      setMessage(loginMessage, 'Login successful. Redirecting...', '#6ee7b7');

      const role = data.user.role.toLowerCase();
      const fullName =
        data.user.user_fullname ||
        data.user.fullname ||
        data.user.name ||
        data.user.user_name;

      localStorage.setItem('role', role);
      localStorage.setItem('name', fullName);
      if (data.user.id != null) localStorage.setItem('userId', String(data.user.id));
      localStorage.setItem('username', username);

      if (role === 'super admin' || role === 'admin') {
        window.location.href = '/dashboard.html';
      } else if (role === 'collecting officer') {
        window.location.href = '/payment-collection.html';
      } else if (role === 'gymnasium user') {
        window.location.href = '/gymnasium-schedule.html';
      } else {
        setMessage(loginMessage, 'Unknown user role: ' + role, '#fca5a5');
      }
    } catch (error) {
      setMessage(loginMessage, 'Unable to reach server. Please try again.', '#fca5a5');
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = originalText;
      }
    }
  });
}

document.addEventListener('DOMContentLoaded', initLoginForm);

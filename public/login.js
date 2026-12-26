'use strict';

const form = document.getElementById('login');
const error = document.getElementById('error');
const button = form.querySelector('button');

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  error.textContent = '';
  button.disabled = true;
  button.textContent = 'Signing in';
  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: form.password.value }),
    });
    if (res.ok) return location.reload();
    error.textContent = (await res.json()).error;
  } catch {
    error.textContent = 'Could not reach the dashboard. Check your connection and try again.';
  }
  button.disabled = false;
  button.textContent = 'Sign in';
  form.password.select();
});

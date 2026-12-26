'use strict';

const form = document.getElementById('connect');
const error = document.getElementById('error');
const button = form.querySelector('button');
const back = new URL(new URLSearchParams(location.search).get('redirect_uri'));

document.getElementById('host').textContent = back.hostname;
document.getElementById('local').hidden = back.protocol === 'https:';

form.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  error.textContent = '';
  button.disabled = true;
  button.textContent = 'Connecting';
  try {
    const res = await fetch('/oauth/approve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: form.password.value, request: location.search }),
    });
    const data = await res.json();
    if (res.ok) return location.assign(data.redirect);
    error.textContent = data.error;
  } catch {
    error.textContent = 'Could not reach the dashboard. Check your connection and try again.';
  }
  button.disabled = false;
  button.textContent = 'Connect';
  form.password.select();
});

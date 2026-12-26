(() => {
  const form = document.getElementById('connect') as HTMLFormElement;
  const error = document.getElementById('error') as HTMLElement;
  const button = form.querySelector('button') as HTMLButtonElement;
  const passwordInput = form.elements.namedItem('password') as HTMLInputElement;
  const back = new URL(new URLSearchParams(location.search).get('redirect_uri') || '');

  const hostEl = document.getElementById('host');
  const localEl = document.getElementById('local');
  if (hostEl) hostEl.textContent = back.hostname;
  if (localEl) localEl.hidden = back.protocol === 'https:';

  form.addEventListener('submit', async (ev: SubmitEvent) => {
    ev.preventDefault();
    error.textContent = '';
    button.disabled = true;
    button.textContent = 'Connecting';
    try {
      const res = await fetch('/oauth/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput.value, request: location.search }),
      });
      const data = (await res.json()) as { redirect?: string; error?: string };
      if (res.ok && data.redirect) {
        location.assign(data.redirect);
        return;
      }
      error.textContent = data.error || 'Could not connect.';
    } catch {
      error.textContent = 'Could not reach the dashboard. Check your connection and try again.';
    }
    button.disabled = false;
    button.textContent = 'Connect';
    passwordInput.select();
  });
})();

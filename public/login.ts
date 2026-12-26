(() => {
  const form = document.getElementById('login') as HTMLFormElement;
  const error = document.getElementById('error') as HTMLElement;
  const button = form.querySelector('button') as HTMLButtonElement;
  const passwordInput = form.elements.namedItem('password') as HTMLInputElement;

  form.addEventListener('submit', async (ev: SubmitEvent) => {
    ev.preventDefault();
    error.textContent = '';
    button.disabled = true;
    button.textContent = 'Signing in';
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput.value }),
      });
      if (res.ok) {
        location.reload();
        return;
      }
      const data = (await res.json()) as { error?: string };
      error.textContent = data.error || 'Could not sign in.';
    } catch {
      error.textContent = 'Could not reach the dashboard. Check your connection and try again.';
    }
    button.disabled = false;
    button.textContent = 'Sign in';
    passwordInput.select();
  });
})();

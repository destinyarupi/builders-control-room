(() => {
  // Runs before the page is drawn, so a dark page never flashes white.
  if (localStorage.getItem('theme') === 'dark') document.documentElement.dataset.theme = 'dark';
})();

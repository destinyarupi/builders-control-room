'use strict';
// Applies brand name and logo from settings.json on sign-in and OAuth pages.
fetch('/brand.json').then((r) => r.json()).then((b) => {
  const logo = document.getElementById('brand-logo');
  const title = document.getElementById('brand-title');
  if (logo && b.logo) { logo.src = b.logo; logo.alt = b.name; }
  if (title && b.name) title.textContent = b.name;
  if (b.name) document.title = document.title.replace(/\|.*$/, '| ' + b.name);
}).catch(() => {});

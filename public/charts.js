'use strict';

const SVG = 'http://www.w3.org/2000/svg';

function svg(tag, attrs, ...kids) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}

// Ring chart split into up to five parts, with the total in the middle.
function ringChart(parts, total, unit) {
  const box = document.createElement('div');
  box.className = 'ring';
  const sum = parts.reduce((all, p) => all + p.value, 0);
  const root = svg('svg', { viewBox: '0 0 160 160', role: 'img', 'aria-label': `${total} ${unit}` });
  const R = 66, round = 2 * Math.PI * R, gap = parts.length > 1 ? 2 : 0;
  let at = 0;
  parts.forEach((p, i) => {
    const size = (p.value / sum) * round;
    const arc = svg('circle', {
      class: `part part--${i + 1}`,
      cx: 80,
      cy: 80,
      r: R,
      'stroke-dasharray': `${Math.max(size - gap, 1)} ${round}`,
      'stroke-dashoffset': -at,
      transform: 'rotate(-90 80 80)',
    });
    arc.append(svg('title', {}, p.name));
    root.append(arc);
    at += size;
  });
  root.append(
    svg('text', { class: 'ring__total', x: 80, y: 84, 'text-anchor': 'middle' }, total),
    svg('text', { class: 'axis', x: 80, y: 102, 'text-anchor': 'middle' }, unit)
  );
  box.append(root);
  return box;
}

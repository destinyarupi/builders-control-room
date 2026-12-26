interface RingPart {
  name: string;
  value: number;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag: string, attrs: Record<string, string | number>, ...kids: Array<Node | string>): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...kids);
  return el;
}

// Ring chart split into up to five parts, with the total in the middle.
function ringChart(parts: RingPart[], total: string, unit: string): HTMLDivElement {
  const box = document.createElement('div');
  box.className = 'ring';
  const sum = parts.reduce((all, p) => all + p.value, 0);
  const root = svgEl('svg', { viewBox: '0 0 160 160', role: 'img', 'aria-label': `${total} ${unit}` });
  const R = 66;
  const round = 2 * Math.PI * R;
  const gap = parts.length > 1 ? 2 : 0;
  let at = 0;
  parts.forEach((p, i) => {
    const size = (p.value / sum) * round;
    const arc = svgEl('circle', {
      class: `part part--${i + 1}`,
      cx: 80,
      cy: 80,
      r: R,
      'stroke-dasharray': `${Math.max(size - gap, 1)} ${round}`,
      'stroke-dashoffset': -at,
      transform: 'rotate(-90 80 80)',
    });
    arc.append(svgEl('title', {}, p.name));
    root.append(arc);
    at += size;
  });
  root.append(
    svgEl('text', { class: 'ring__total', x: 80, y: 84, 'text-anchor': 'middle' }, total),
    svgEl('text', { class: 'axis', x: 80, y: 102, 'text-anchor': 'middle' }, unit),
  );
  box.append(root);
  return box;
}

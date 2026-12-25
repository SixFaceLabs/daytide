// Small DOM helpers: build elements, and update a tree in place so that CSS
// transitions, focus and scroll position survive a redraw.

import { ICONS, UI } from './icons.js';

/** Build an element. Children are text or nodes, never HTML. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'act') el.dataset.act = JSON.stringify(v);
    else if (k === 'checked') el.checked = v;
    else el.setAttribute(k === 'className' ? 'class' : k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c || c === 0));
  return el;
}

/** An <svg> holding one path. */
function shape(d, attrs) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', 'aria-hidden': 'true', ...attrs })) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

export const icon = (name) => shape(UI[name], { class: 'icon' });

/** A reminder's picture on its category colour. Decorative: the name is always next to it. */
export const tile = (name) =>
  h('span', { className: `tile t-${ICONS[name].tone}` }, h('img', { src: `art/${name}.webp`, alt: '', draggable: 'false' }));

/**
 * Make `from` look like `to`, keeping existing nodes. Elements with an id are
 * matched by it, and [data-keep] elements are left alone.
 */
export function morph(from, to) {
  if (from.nodeType !== to.nodeType || from.nodeName !== to.nodeName) {
    from.replaceWith(to);
    return;
  }
  if (from.nodeType === Node.TEXT_NODE) {
    if (from.data !== to.data) from.data = to.data;
    return;
  }
  if (from.hasAttribute('data-keep')) return;
  // Inline styles set while running (pointer positions) stay unless replaced.
  for (const { name } of [...from.attributes]) if (name !== 'style' && !to.hasAttribute(name)) from.removeAttribute(name);
  for (const { name, value } of [...to.attributes]) if (from.getAttribute(name) !== value) from.setAttribute(name, value);
  if (from.nodeName === 'INPUT') from.checked = to.checked;

  const wanted = [...to.childNodes];
  wanted.forEach((node, i) => {
    const here = from.childNodes[i];
    const match = node.id ? [...from.children].find((c) => c.id === node.id) : here?.id ? null : here;
    if (!match) return from.insertBefore(node, here ?? null);
    if (match !== here) from.insertBefore(match, here);
    morph(match, node);
  });
  while (from.childNodes.length > wanted.length) from.lastChild.remove();
}

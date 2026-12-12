// Instant tooltips for the whole page. The browser's own `title` tooltip waits
// about a second; this moves every title into data-tip and shows it at once.

let tip: HTMLDivElement | null = null;
let anchor: Element | null = null;

function adopt(el: Element): void {
  const t = el.getAttribute('title');
  if (t === null) return;
  el.removeAttribute('title');
  if (!t) {
    el.removeAttribute('data-tip');
    return;
  }
  el.setAttribute('data-tip', t);
  // Icon-only controls used the title as their name: keep it for screen readers.
  if (!el.hasAttribute('aria-label') && !el.textContent?.trim()) el.setAttribute('aria-label', t);
  if (el === anchor) show(el);
}

function adoptTree(root: Element): void {
  if (root.hasAttribute('title')) adopt(root);
  root.querySelectorAll('[title]').forEach(adopt);
}

function show(el: Element): void {
  const text = el.getAttribute('data-tip');
  if (!text || !tip) return hide();
  anchor = el;
  tip.textContent = text;
  tip.hidden = false;
  const r = el.getBoundingClientRect();
  const w = tip.offsetWidth;
  const h = tip.offsetHeight;
  let x = r.left + r.width / 2 - w / 2;
  x = Math.max(4, Math.min(window.innerWidth - w - 4, x));
  let y = r.top - h - 6;
  if (y < 4) y = r.bottom + 6;
  tip.style.left = `${x}px`;
  tip.style.top = `${y}px`;
}

function hide(): void {
  anchor = null;
  if (tip) tip.hidden = true;
}

export function installTooltips(): void {
  tip = document.createElement('div');
  tip.className = 'tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);
  adoptTree(document.body);
  new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === 'attributes') adopt(r.target as Element);
      else r.addedNodes.forEach((n) => n instanceof Element && adoptTree(n));
    }
    if (anchor && !anchor.isConnected) hide();
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['title'] });
  // pointerover also reaches disabled buttons (locked zones), which mouse events skip.
  document.addEventListener('pointerover', (e) => {
    const el = (e.target as Element | null)?.closest?.('[data-tip]');
    if (el) show(el);
    else if (anchor) hide();
  });
  document.addEventListener('pointerdown', hide);
  document.addEventListener('dragstart', hide);
  window.addEventListener('scroll', hide, true);
}

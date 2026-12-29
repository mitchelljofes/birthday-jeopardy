export const $ = (selector, root = document) => root.querySelector(selector);

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ENTITIES[ch]);

export const money = (n) => (n < 0 ? `−${Math.abs(n)}` : String(n));
export const signed = (n) => (n > 0 ? `+${n}` : money(n));

export const roomFromURL = () => (new URLSearchParams(location.search).get('room') || '').toUpperCase();

/** A category picture: an emoji, an image path, or nothing. */
export function picture(src) {
  if (!src) return '';
  return src.includes('/') ? `<img class="art" src="${esc(src)}" alt="">` : `<span class="art emoji">${esc(src)}</span>`;
}

export const safeColor = (color) => (/^#[0-9a-f]{6}$/i.test(color || '') ? color : '');

/** Each game can set its own highlight colour. */
export function theme(color) {
  const root = document.documentElement.style;
  if (safeColor(color)) root.setProperty('--accent', color);
  else root.removeProperty('--accent');
}

/** Redraws only when the markup changes, so typing and focus survive updates. */
export function paint(element, html) {
  if (element.dataset.html === html) return false;
  element.dataset.html = html;
  element.innerHTML = html;
  return true;
}

export function banner(message) {
  let bar = $('#banner');
  if (!bar) {
    bar = document.createElement('div');
    bar.id = 'banner';
    bar.setAttribute('role', 'status');
    document.body.prepend(bar);
  }
  bar.textContent = message;
}

export const problem = (error) => banner(`Can't reach the game database. Check your internet and the Firebase setup. (${error?.message || error})`);

export const practiceNotice = () => banner('Practice mode: only tabs on this computer are connected.');

export const parseState = (text) => (text ? JSON.parse(text) : null);

// Small pieces shared by the three Family Portraits screens.
import { esc } from '../js/common.js';
import { safeImage } from '../js/face.js';

/** A player's photo, or their initial on a brick if they never added one. */
export function face(faces, player, extra = '') {
  const src = safeImage(faces?.[player.id]?.photo);
  if (src) return `<img class="avatar ${extra}" src="${esc(src)}" alt="">`;
  const colour = [...player.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 6;
  return `<span class="avatar initial c${colour} ${extra}" aria-hidden="true">${esc(player.name.slice(0, 1).toUpperCase())}</span>`;
}

/** The handwritten name if there is one, like a signed portrait. */
export function signature(faces, player) {
  const src = safeImage(faces?.[player.id]?.sign);
  return src ? `<img class="sign" src="${esc(src)}" alt="${esc(player.name)}">` : `<span class="signed">${esc(player.name)}</span>`;
}

export function card(faces, player, portrait, limit = 99) {
  const titles = portrait.titles.slice(0, limit);
  const more = portrait.titles.length - titles.length;
  const colour = [...player.id].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % 6;
  return `<article class="portrait c${colour}">
    <div class="who">${face(faces, player)}<span class="signed">${esc(player.name)}</span>${safeImage(faces?.[player.id]?.sign) ? signature(faces, player) : ''}</div>
    <ul>${titles.map((t) => `<li>${esc(t)}</li>`).join('')}${more > 0 ? `<li class="more">and ${more} more</li>` : ''}</ul>
    ${portrait.quote ? `<p class="quote"><span>${esc(portrait.quote.prompt)}</span><q>${esc(portrait.quote.text)}</q></p>` : ''}
  </article>`;
}

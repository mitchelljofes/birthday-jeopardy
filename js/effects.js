// A red glow round the edges and a buzzer for a wrong answer, and confetti,
// balloons or applause, with sound, for a right one. Each result carries the time
// the host judged it, so a refresh, a phone waking up or Undo never replays it.

import { listenForSound, playSound } from './sounds.js';

const PARTIES = ['confetti', 'balloons', 'applause'];
const FRESH_MS = 8000;
const COLOURS = ['#ff8a1f', '#ffcf1f', '#2bb3b8', '#4cc96a', '#5aa9ff', '#d879e8', '#ffffff'];

/** What the rules publish once answers are judged. Parties are counted so the three take turns. */
export function stamp(previous, now = 0, right = [], wrong = []) {
  return { at: now, right, wrong, parties: (previous?.parties || 0) + (right.length ? 1 : 0) };
}

/** What one screen ('host', 'tv' or a player's id) shows for a result. */
export function cues(fx, who) {
  // With nobody right, every screen flashes so all get ready. Otherwise only those who missed.
  const flash = fx.wrong.length > 0 && (!fx.right.length || fx.wrong.includes(who));
  const won = fx.right.includes(who) || (who === 'tv' && fx.right.length > 0);
  // One buzz from the TV and one from whoever missed, not from every phone at once.
  const buzz = flash && (who === 'tv' || fx.wrong.includes(who));
  return { flash, buzz, party: won ? PARTIES[(fx.parties - 1) % PARTIES.length] : null };
}

/** Returns a function to call with the latest `fx` on every update. */
export function effects(who, now) {
  if (who !== 'host') listenForSound(who === 'tv'); // the host stays quiet
  let seen = null;
  return (fx) => {
    const at = fx?.at || 0;
    const opening = seen === null; // whatever is already there is old news
    if (!opening && at <= seen) return;
    seen = at;
    if (opening || now() - at > FRESH_MS) return;
    const { flash, buzz, party } = cues(fx, who);
    if (flash) layer('wrong');
    if (buzz) playSound('buzzer');
    if (party) celebrate(party);
  };
}

/** A see-through sheet over the page that never blocks a tap and clears itself. */
function layer(name, group = name) {
  document.querySelector(`.fx[data-group="${group}"]`)?.remove();
  const sheet = document.createElement('div');
  sheet.className = `fx fx-${name}`;
  sheet.dataset.group = group;
  sheet.setAttribute('aria-hidden', 'true');
  document.body.append(sheet);
  setTimeout(() => sheet.remove(), 5000);
  return sheet;
}

function scatter(sheet, count, piece) {
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('i');
    const { text = '', ...style } = piece(i);
    bit.textContent = text;
    // Evenly spaced with a little jitter, so they never clump on one side.
    style['--x'] = `${((i + Math.random()) / count) * 92}%`;
    for (const [key, value] of Object.entries(style)) bit.style.setProperty(key, value);
    sheet.append(bit);
  }
}

const between = (low, high, unit) => `${(low + Math.random() * (high - low)).toFixed(2)}${unit}`;

function celebrate(kind) {
  playSound(kind);
  // Reduced motion gets a few emojis that fade in and out where they are.
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const text = { confetti: '🎉', balloons: '🎈', applause: '👏' }[kind];
    return scatter(layer('still', 'party'), 6, (i) => ({ text, '--y': i % 2 ? '16%' : '70%' }));
  }
  const sheet = layer(kind, 'party');
  if (kind === 'confetti') {
    scatter(sheet, 110, (i) => ({
      '--colour': COLOURS[i % COLOURS.length],
      '--time': between(2.2, 3.6, 's'),
      '--wait': between(0, 0.9, 's'),
      '--drift': between(-12, 12, 'vw'),
      '--spin': between(-900, 900, 'deg'),
    }));
  } else if (kind === 'balloons') {
    scatter(sheet, 16, () => ({
      text: '🎈',
      '--time': between(2.8, 3.8, 's'),
      '--wait': between(0, 0.9, 's'),
      '--drift': between(-6, 6, 'vw'),
      '--hue': between(0, 360, 'deg'),
    }));
  } else {
    scatter(sheet, 22, () => ({
      text: '👏',
      '--y': between(5, 80, '%'),
      '--time': between(1.8, 2.6, 's'),
      '--wait': between(0, 0.9, 's'),
    }));
  }
}

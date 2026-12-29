// The "Start a game" page: each game is a travel poster you press to set off.
// The front shows the kinds of game; the Jeopardy folder holds the boards.
import { esc, picture, safeColor } from './common.js';

const scene = (body) => `<svg viewBox="0 0 788 352" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${body}</svg>`;
const stars = (points) => `<g fill="#f4f7f2">${points.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`;
/** A toy-brick tower: a block with studs on top. */
const tower = (x, y, w, h) => `<path d="M${x} ${y}h${w}v${h}h-${w}z M${x + w * .14} ${y - 9}h${w * .26}v9h-${w * .26}z M${x + w * .6} ${y - 9}h${w * .26}v9h-${w * .26}z"/>`;

// Mitch's themes: space, a twenty-sided moon, a brick castle, a sword,
// a pixel saucer and film-premiere searchlights.
const grand = scene(`
  <rect width="788" height="352" fill="#2b1b3f"/>
  <g fill="#f4f7f2" opacity=".09"><path d="M250 330L150 0h70zM470 330L560 0h70z"/></g>
  ${stars([[60, 40, 3], [210, 120, 3], [300, 36, 4], [420, 92, 3], [470, 28, 2], [735, 46, 3], [690, 205, 2], [40, 150, 2]])}
  <g class="rise">
    <circle cx="592" cy="122" r="80" fill="var(--accent)"/>
    <path fill="#2b1b3f" opacity=".18" d="M524 82q70 30 144 8l4 16q-76 22-154-8zM516 148q70 26 148 2l-6 16q-68 20-136-4z"/>
    <ellipse cx="592" cy="132" rx="142" ry="22" fill="none" stroke="#f7b5a0" stroke-width="9" transform="rotate(-9 592 132)"/>
  </g>
  <g transform="translate(128 84)" stroke="#2b1b3f" stroke-width="3" stroke-linejoin="round">
    <path fill="#f7b5a0" d="M0-46L40-23V23L0 46-40 23V-23z"/>
    <path fill="none" d="M0-28L25 16H-25zM0-46V-28M40-23L0-28-40-23M40 23L25 16 40-23M-40 23L-25 16-40-23M0 46L25 16M0 46L-25 16"/>
  </g>
  <path fill="#8fe3c4" d="M352 58h24v8h12v8h12v10h-72V74h12v-8h12zM340 92h10v8h-10zM378 92h10v8h-10z"/>
  <path fill="#6b3f7d" d="M0 274L142 138l88 86 76-62 120 112 110-78 90 70 162-92v178H0z"/>
  <g fill="#1d1130">${tower(268, 214, 46, 100)}${tower(314, 244, 62, 70)}${tower(376, 190, 52, 124)}${tower(428, 232, 40, 82)}</g>
  <path fill="var(--accent)" d="M283 236h12v18h-12zM395 214h14v22h-14zM338 264h14v18h-14zM442 254h11v16h-11z"/>
  <path fill="#d95d4e" d="M0 300c140-62 262 24 424-8s246-62 364-20v80H0z"/>
  <g transform="translate(628 262) rotate(14)">
    <circle cy="-52" r="8" fill="var(--accent)"/><path fill="#2b1b3f" d="M-5-46h10v24H-5z"/>
    <path fill="var(--accent)" d="M-30-28q30 14 60 0l3 10q-33 16-66 0z"/>
    <path fill="#f4f7f2" d="M-11-14h22l-2 70H-9z"/><path fill="none" stroke="#2b1b3f" stroke-width="2.5" d="M0-12v60"/>
  </g>
  <path fill="#14867a" d="M0 330c180-48 300 20 470-6s222-28 318-4v32H0z"/>`);

const dawn = scene(`
  <rect width="788" height="352" fill="#f7b5a0"/>
  <circle class="rise" cx="394" cy="116" r="60" fill="#f4f7f2"/>
  <path fill="#d95d4e" d="M0 236c110-70 230-6 330-34s190-84 300-40 110 40 158 26v164H0z"/>
  <path fill="#14867a" d="M0 262c120-80 240-20 340-50s210-72 290-26 100 40 158 20v146H0z"/>
  <path fill="#2b1b3f" d="M0 322c170-60 370 28 580-22 90-22 160-18 208-4v56H0z"/>`);

// For a family member's own game: its highlight colour is the sun.
const open = (sun) => scene(`
  <rect width="788" height="352" fill="#2b1b3f"/>
  ${stars([[80, 60, 3], [190, 130, 2], [360, 40, 3], [590, 90, 2], [720, 40, 3], [500, 150, 2]])}
  <circle class="rise" cx="394" cy="222" r="112" fill="${sun}"/>
  <path fill="#6b3f7d" d="M0 268l150-92 130 92 120-60 150 70 110-90 128 74v90H0z"/>
  <path fill="#d95d4e" d="M0 300c180-60 320 30 500-8s210-44 288-14v74H0z"/>
  <path fill="#14867a" d="M0 332c200-44 330 18 500-8s200-24 288-4v32H0z"/>`);

// Family Portraits: a gallery wall of crooked frames.
const frame = (x, y, w, h, turn, fill) => `<g transform="translate(${x} ${y}) rotate(${turn})">
  <path fill="#f4f7f2" d="M${-w / 2} ${-h / 2}h${w}v${h}h-${w}z"/><path fill="${fill}" d="M${-w / 2 + 12} ${-h / 2 + 12}h${w - 24}v${h - 24}h-${w - 24}z"/>
  <circle cy="${-h * .09}" r="${w * .17}" fill="#2b1b3f"/><path fill="#2b1b3f" d="M${-w * .28} ${h / 2 - 12}q${w * .28}-${h * .42} ${w * .56} 0z"/></g>`;
const gallery = scene(`
  <rect width="788" height="352" fill="#d95d4e"/>
  ${frame(190, 190, 190, 230, -7, '#f7b5a0')}
  ${frame(598, 196, 180, 220, 8, '#8fe3c4')}
  ${frame(394, 168, 210, 260, 2, 'var(--accent)')}`);

// Building a game: an empty board waiting for its questions.
const blueprint = scene(`
  <rect width="788" height="352" fill="#14867a"/>
  <g fill="none" stroke="#bfe0d4" stroke-width="4" stroke-dasharray="14 10">${[0, 1, 2, 3, 4].map((c) => [0, 1, 2].map((r) => `<path d="M${94 + c * 124} ${56 + r * 86}h104v66h-104z"/>`).join('')).join('')}</g>
  <circle cx="394" cy="176" r="76" fill="var(--accent)"/>
  <path fill="#2b1b3f" d="M380 132h28v30h30v28h-30v30h-28v-30h-30v-28h30z"/>`);

const stamps = (art) => {
  const shown = art.filter(Boolean).slice(0, 6);
  return shown.length ? `<span class="stamps" aria-hidden="true">${shown.map((src) => `<span>${picture(src)}</span>`).join('')}</span>` : '';
};

function artwork({ mode, art = [], color }) {
  if (mode === 'party') return grand;
  if (mode === 'test') return dawn;
  return open(safeColor(color) || 'var(--accent)') + stamps(art);
}

/** A poster is a button that starts a game, or a link that goes somewhere. */
function poster(game, main) {
  const { mode, href, title, detail, go = 'Start', folder } = game;
  const tag = href ? 'a' : 'button';
  const does = href ? `href="${esc(href)}"` : `type="button" data-do="begin" data-mode="${esc(mode)}"`;
  return `<${tag} class="poster${main ? ' main' : ''}${folder ? ' folder' : ''}" ${does}>
    <span class="scene">${game.scene ?? artwork(game)}</span>
    <span class="caption">
      <span><span class="title">${esc(title)}</span><span class="detail">${esc(detail)}</span></span>
      <span class="go">${go}</span>
    </span>
  </${tag}>`;
}

/** A poster, with a way to edit it underneath for games built on this device. */
const slot = (game) => (game.edit
  ? `<div class="slot">${poster(game, false)}<a class="edit" href="${esc(game.edit)}">Edit this game</a></div>`
  : poster(game, false));

function posters([first, ...others]) {
  return `<div class="posters${others.length > 2 ? ' many' : ''}">
    ${poster(first, true)}
    <div class="others">${others.map(slot).join('')}</div>
  </div>`;
}

const STEPS = [
  ['Pick a game', 'You get a four-letter room code.'],
  ['Open the TV screen', 'On the TV or a shared laptop.'],
  ['Everyone joins', 'On their phone, with the code.'],
  ['Press start', 'The first picker is chosen for you.'],
];

const howTo = `<section aria-labelledby="howto">
  <h2 id="howto">How to host</h2>
  <ol class="itinerary">${STEPS.map(([title, text], i) => `<li><b>${i + 1}</b><div><h3>${title}</h3><p>${text}</p></div></li>`).join('')}</ol>
</section>`;

const masthead = (title, text) => `<header class="masthead"><h1>${title}</h1><p>${text}</p></header>
  <p id="startproblem" role="alert"></p>`;

/** The front page: one poster for each kind of game. */
export function hubScreen(boards) {
  return `${masthead('Start a game', 'Pick a game. You get a room code for the TV and phones.')}
    ${posters([
    { href: '#jeopardy', title: 'Jeopardy', detail: `${boards} games inside, or build one`, go: 'Open', folder: true, scene: grand },
    { href: 'portraits/host.html', title: 'Family Portraits', detail: 'Most likely to, and who said it', scene: gallery },
  ])}
    ${howTo}`;
}

/** Inside the folder. games: [{ mode, title, detail, art?, color?, edit?, href?, go? }], the first being the main one. */
export function jeopardyScreen(games, { fileLoaded }) {
  return `<p class="back"><a href="#">All games</a></p>
    ${masthead('Jeopardy', 'Pick a game to play, or build your own.')}
    ${posters([...games, { href: 'build.html?new', title: 'Build a game', detail: 'Write your own questions', go: 'Build', scene: blueprint }])}
    <div class="extras">
      <details class="file">
        <summary>Play a game file saved on this device</summary>
        <p>The file stays on this device apart from what appears on screen.</p>
        <input type="file" id="bankfile" accept=".json,application/json" aria-label="Game file">
        <p id="bankstatus" role="status">${fileLoaded ? 'Game file loaded. Its poster is above.' : ''}</p>
      </details>
    </div>
    ${howTo}`;
}

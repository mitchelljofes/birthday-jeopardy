// Main screen. It only ever reads the public state the host publishes.
import { connect } from './sync.js';
import { safeImage } from './face.js';
import { effects } from './effects.js';
import { keepAwake } from './awake.js';
import { musicPlayer } from './music.js';
import { qrSvg } from './qr.js';
import { $, esc, money, paint, parseState, picture, practiceNotice, problem, roomFromURL, signed, theme } from './common.js';

const stage = $('#stage');
const scores = $('#scores');
const code = roomFromURL();
let sync;
let view = null;
let photos = {};
let faces = {};
const react = effects('tv', () => sync.now());

const name = (id) => esc(view.players.find((p) => p.id === id)?.name ?? '');

const avatar = (id) => {
  const src = safeImage(faces[id]?.photo);
  return src ? `<img class="avatar" src="${esc(src)}" alt="">` : '';
};
// Like the podiums on the show: the handwritten name if there is one.
const written = (id) => {
  const src = safeImage(faces[id]?.sign);
  return src ? `<img class="sign" src="${esc(src)}" alt="${name(id)}">` : `<span class="name">${name(id)}</span>`;
};

function brick(col, body) {
  return `<div class="bigbrick c${col % 6}">${body}</div>`;
}

// Uploaded photos arrive separately from the rest of the state.
const art = (src) => picture(src?.startsWith('room:') ? photos[src.slice(5)] : src);

function board() {
  const columns = view.board.map((cat, c) => `<div class="column c${c % 6}">
    <h2>${art(cat.art)}<span>${esc(cat.name)}</span></h2>
    ${cat.clues.map((clue) => `<div class="tile ${clue.used ? 'used' : ''}">${clue.used ? '' : clue.value}</div>`).join('')}
  </div>`).join('');
  const double = view.round === 2 ? 'Double Jeopardy: ' : '';
  const turn = view.picker ? `<p class="turn">${double}${name(view.picker)} picks</p>` : '';
  return `<div class="grid" style="--cols:${view.board.length};--rows:${Math.max(...view.board.map((c) => c.clues.length))}">${columns}</div>${turn}`;
}

function clueScreen() {
  const clue = view.clue;
  const head = `<p class="where">${art(clue.art)}<span>${esc(clue.category)} for ${clue.value}</span></p>`;
  if (view.phase === 'dd_wager') {
    return brick(clue.col, `${head}<p class="shout">Daily Double!</p><p class="sub">${name(view.picker)} is making a wager</p>`);
  }
  let below = '';
  if (view.phase === 'clue') below = `<p class="sub">Buzzers open in <b class="countdown" data-ends="${view.opensAt}"></b></p>`;
  if (view.phase === 'buzzing') {
    below = view.buzzedBy
      ? `<p class="shout buzzer">${avatar(view.buzzedBy)}<span>${name(view.buzzedBy)}</span></p>`
      : '<p class="sub">Buzz in now</p>';
    const next = (view.behind || []).slice(0, 2).map((id, i) => `<span>${['2nd', '3rd'][i]} <b>${name(id)}</b></span>`).join('');
    if (next) below += `<p class="sub behind">${next}</p>`;
  }
  if (view.phase === 'dd_clue') below = `<p class="sub">${name(view.picker)} wagered ${view.wager}</p>`;
  if (clue.choices) {
    below = `${clue.choicePrompt ? `<p class="sub">${esc(clue.choicePrompt)}</p>` : ''}
      <ol class="options">${clue.choices.map((text, i) => `<li class="${clue.correct === i ? 'correct' : ''}">${esc(text)}</li>`).join('')}</ol>`;
    if (view.phase === 'choices') below += `<p class="sub">Pick on your phone: ${view.submitted.length} of ${view.players.length}</p>`;
  }
  if (view.phase === 'reveal') {
    const results = view.outcome.map((o) => `${name(o.id)} ${signed(o.delta)}`).join(', ');
    below += `<p class="solution">${esc(clue.answer)}</p>${results ? `<p class="sub">${results}</p>` : ''}`;
  }
  // Blurred once someone buzzes, so they answer with what they had read.
  const fuzzy = view.buzzedBy ? ' fuzzy" aria-hidden="true' : '';
  const words = `${head}<p class="clue${fuzzy}">${esc(clue.text)}</p>${below}`;
  if (!clue.picture) return brick(clue.col, words);
  return `<div class="bigbrick pictured c${clue.col % 6}" style="--shape:${Number(clue.shape) || 1}">
    <div class="words">${words}</div>
    <figure class="shot${fuzzy}"><img src="${esc(clue.picture)}" alt=""></figure></div>`;
}

function finalScreen() {
  const f = view.final;
  const head = `<p class="where">${art(f.art)}<span>Final Jeopardy: ${esc(f.category)}</span></p>`;
  if (view.phase === 'final_wager') {
    return brick(5, `${head}<p class="shout">Make your wager</p><p class="sub">${view.submitted.length} of ${view.players.length} are in</p>`);
  }
  let below = '';
  if (view.phase === 'final_answer') below = '<p class="sub">Type your answer on your phone</p>';
  if (view.phase === 'final_reveal') {
    const e = f.entry;
    below = !e ? '<p class="sub">Answers are in</p>' : `<div class="entry ${e.right === true ? 'right' : e.right === false ? 'wrong' : ''}">
      <p>${avatar(e.id)}${written(e.id)}</p><p class="shout">${esc(e.answer || 'No answer')}</p>
      <p>${e.right === undefined ? `Wagered ${e.wager}` : signed(e.right ? e.wager : -e.wager)}</p></div>`;
  }
  if (view.phase === 'final_correct') below = `<p class="solution">${esc(f.answer)}</p>`;
  return brick(5, `${head}<p class="clue">${esc(f.text)}</p>${below}`);
}

function screen() {
  switch (view.phase) {
    case 'lobby':
      return brick(4, `<p class="where">${esc(view.title)}</p>
        ${view.poll ? '<p class="sub">Answer the family survey on your phone</p>'
    : `<div class="gallery">${view.board.map((cat) => art(cat.art)).join('')}</div>`}
        <div class="joinrow">
          <figure class="qr">${qrSvg(new URL(`./?room=${view.code}`, location.href).href)}<figcaption>Scan to join</figcaption></figure>
          <div><p class="sub">or go to <b>${esc(new URL('./', location.href).href.replace(/^https?:\/\//, ''))}</b></p>
          <p class="roomcode">${view.code}</p></div>
        </div>
        <p class="sub">${view.players.length ? view.players.map((p) => esc(p.name)).join(', ') : 'Waiting for players'}</p>`);
    case 'board':
      return board();
    case 'done': {
      const winners = view.winners.map((id) => `<figure>${avatar(id)}${written(id)}</figure>`).join('');
      return brick(4, `<p class="where">${view.winners.length > 1 ? 'It\'s a tie' : 'The winner is'}</p>
        <div class="winners">${winners}</div><p class="solution">${esc(view.final?.answer ?? '')}</p>`);
    }
    default:
      return view.phase.startsWith('final') ? finalScreen() : clueScreen();
  }
}

function scoreStrip() {
  return view.players.map((p) => {
    const flags = [
      p.id === view.buzzedBy ? 'buzzed' : '',
      p.id === view.picker && view.phase !== 'done' ? 'picking' : '',
      view.winners?.includes(p.id) ? 'buzzed' : '',
    ].join(' ');
    return `<li class="${flags}">${avatar(p.id)}${written(p.id)}<span class="score">${money(p.score)}</span></li>`;
  }).join('');
}

// The buzz-in sound and Final Jeopardy music, only once someone at the TV asks for sound.
const music = musicPlayer();
const musicButton = document.createElement('button');
musicButton.type = 'button';
musicButton.className = 'btn small musicask';
musicButton.hidden = true;
document.body.append(musicButton);
musicButton.addEventListener('click', () => {
  music.toggle();
  music.buzz(0); // a sample, to check the TV can be heard
  render();
});

// Buzzer rounds already sounded. Whatever is up when the screen opens is old news.
let heard = null;

function soundtrack() {
  const thinking = view.phase === 'final_answer';
  if (thinking) music.play(view.final.endsAt, sync.now());
  else music.stop();
  const round = view.buzzedBy ? view.roundId : null;
  if (heard && round && !heard.has(round)) music.buzz(view.players.findIndex((p) => p.id === view.buzzedBy));
  heard ??= new Set();
  if (round) heard.add(round);
  // Offered whenever sound is off, so a refreshed TV can turn it back on mid-game.
  const quietTime = ['lobby', 'final_wager'].includes(view.phase);
  musicButton.hidden = !music.available || (music.on && !quietTime);
  musicButton.textContent = music.on ? '🔊 Sound is on. Click to turn off' : '🔊 Click for sound';
}

function render() {
  if (!view) return;
  $('#room').textContent = view.code;
  $('h1').textContent = view.title;
  document.title = `Main screen - ${view.title}`;
  theme(view.color);
  react(view.fx);
  paint(stage, screen());
  paint(scores, scoreStrip());
  soundtrack();
  tick();
}

function tick() {
  const countdown = $('.countdown');
  if (countdown) countdown.textContent = Math.max(1, Math.ceil((countdown.dataset.ends - sync.now()) / 1000));
}

function askForCode(message) {
  paint(stage, `<form class="bigbrick c4" id="codeform">
    <p class="where">${esc(message)}</p>
    <input name="room" maxlength="4" autocomplete="off" autocapitalize="characters" aria-label="Room code" required>
    <button class="btn primary">Show the game</button></form>`);
}

stage.addEventListener('submit', (event) => {
  event.preventDefault();
  location.search = `?room=${encodeURIComponent(event.target.room.value.trim().toUpperCase())}`;
});

try {
  sync = await connect(problem);
  if (sync.practice) practiceNotice();
  if (!code) {
    askForCode('Enter the room code from the host screen');
  } else {
    keepAwake();
    sync.on(`rooms/${code}/state`, (text) => {
      const next = parseState(text);
      // Another game is using this room, so hand the TV over to its screen.
      if (next?.game === 'portraits') return location.replace(`portraits/tv.html?room=${code}`);
      view = next;
      if (view) render();
      else askForCode(`No game found for ${code}. Check the code.`);
    });
    sync.on(`rooms/${code}/art`, (value) => { photos = value || {}; render(); });
    sync.on(`rooms/${code}/players`, (value) => { faces = value || {}; render(); });
    setInterval(tick, 250);
  }
} catch (error) {
  problem(error);
}

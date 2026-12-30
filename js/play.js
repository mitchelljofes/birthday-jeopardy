// Phone buzzer page. Reads the public state, writes only this player's input.
import { connect } from './sync.js';
import { $, esc, money, paint, parseState, practiceNotice, problem, roomFromURL, signed, theme } from './common.js';
import { randomId, wagerMax } from './game.js';
import { safeImage, squarePhoto, trimmedSignature } from './face.js';
import { effects } from './effects.js';
import { keepAwake } from './awake.js';
import { SURVEY_ANSWER_LIMIT, surveyAnswers } from './survey.js';

const top = $('#who');
const stage = $('#stage');
const note = $('#note');

let sync;
let view = null;
let stop = null;
let code = '';
let me = null; // { id, name }
let joinedSeen = false;
let face = {}; // this player's photo and signature
let editing = false;
let react = () => {};

const storage = {
  get(key) { try { return JSON.parse(sessionStorage.getItem(key)) ?? null; } catch { return null; } },
  set(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* private browsing */ } },
};
// What this phone has already sent for a step, kept through a refresh.
const recall = (key) => storage.get(`bj-${key}`) ?? undefined;
const remember = (key, value) => storage.set(`bj-${key}`, value);
// Kept on the phone too, so the same person does not redo it next game.
const faceKey = (name) => `bj-face:${name.toLowerCase()}`;
const savedFace = (name) => { try { return JSON.parse(localStorage.getItem(faceKey(name))) || {}; } catch { return {}; } };
const onlyPictures = (source) => Object.fromEntries(['photo', 'sign']
  .filter((key) => safeImage(source?.[key]))
  .map((key) => [key, source[key]]));
const remembered = () => { try { return localStorage.getItem('bj-name') || ''; } catch { return ''; } };

function joinScreen(message = '') {
  view = null;
  theme();
  me = null;
  paint(top, '');
  note.textContent = message;
  paint(stage, `<form id="join">
    <h1>Join the game</h1>
    <label>Room code <input name="room" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(roomFromURL())}" required></label>
    <label>Your name <input name="name" maxlength="20" autocomplete="given-name" value="${esc(remembered())}" required></label>
    <button class="btn primary">Join</button></form>`);
}

async function join(room, name) {
  note.textContent = 'Joining…';
  const state = parseState(await sync.get(`rooms/${room}/state`));
  if (!state) { note.textContent = `No game found for ${room}. Check the code on the TV.`; return; }
  if (state.game === 'portraits') { location.href = `portraits/?room=${room}`; return; }
  const players = (await sync.get(`rooms/${room}/players`)) || {};
  // Same name as before means the same seat, so a closed tab can rejoin.
  const existing = Object.entries(players).find(([, p]) => p.name.toLowerCase() === name.toLowerCase());
  const id = existing?.[0] ?? randomId();
  await sync.set(`rooms/${room}/players/${id}`, {
    name,
    joinedAt: existing?.[1].joinedAt ?? sync.now(),
    ...onlyPictures(savedFace(name)),
    ...onlyPictures(existing?.[1]),
  });
  try { localStorage.setItem('bj-name', name); } catch { /* private browsing */ }
  storage.set('bj-seat', { room, id, name });
  enter(room, { id, name });
}

function enter(room, player) {
  code = room;
  me = player;
  joinedSeen = false;
  editing = false;
  face = {};
  react = effects(me.id, () => sync.now());
  keepAwake();
  note.textContent = '';
  sync.get(`rooms/${code}/players/${me.id}`).then((record) => {
    face = { ...onlyPictures(record), ...face };
    if (view) render();
  });
  stop?.();
  stop = sync.on(`rooms/${code}/state`, (text) => {
    view = parseState(text);
    if (!view) return leave('That game has ended.');
    render();
  });
}

function leave(message) {
  stop?.();
  storage.set('bj-seat', null);
  joinScreen(message);
}

const mine = () => view.players.find((p) => p.id === me.id);
const name = (id) => esc(view.players.find((p) => p.id === id)?.name ?? '');
const message = (title, text = '') => `<h1>${title}</h1>${text ? `<p>${text}</p>` : ''}`;

// `look` is "go" while the buzzers are wide open, or "wait" while they count down.
function buzzer(label, enabled, look = '', face = 'Buzz') {
  return `<button type="button" class="stud ${look}" id="buzz" ${enabled ? '' : 'disabled'}>${face}</button><p>${label}</p>`;
}

// The same markup every time, so a game update never wipes a half-drawn name.
const faceEditor = `<section class="me">
  <img id="facephoto" alt="Your photo" hidden>
  <label class="btn">Add a photo<input type="file" accept="image/*" id="photofile" class="offscreen"></label>
  <p>Sign your name with your finger</p>
  <canvas id="pad" width="600" height="220" aria-label="Signature pad"></canvas>
  <button type="button" class="btn small" id="clearpad">Clear signature</button>
</section>`;
const canEditFace = () => ['lobby', 'board'].includes(view.phase);

/** Puts the saved photo and signature back into the editor. */
function fillEditor() {
  const photo = $('#facephoto');
  if (!photo) return;
  if (face.photo) { photo.src = face.photo; photo.hidden = false; }
  const pad = $('#pad');
  if (pad.dataset.ready || !face.sign) return;
  pad.dataset.ready = 'yes';
  const image = new Image();
  image.onload = () => {
    const scale = Math.min(2, pad.width / image.width, pad.height / image.height);
    const w = image.width * scale;
    const h = image.height * scale;
    pad.getContext('2d').drawImage(image, (pad.width - w) / 2, (pad.height - h) / 2, w, h);
  };
  image.src = face.sign;
}

async function saveFace(key, value) {
  if (value) face[key] = value;
  else delete face[key];
  try { localStorage.setItem(faceKey(me.name), JSON.stringify(face)); } catch { /* private browsing */ }
  render();
  await sync.set(`rooms/${code}/players/${me.id}/${key}`, value || null);
}

// The questions only; answers are put back afterwards, so typing is never redrawn.
const surveyForm = () => `<form id="survey">
  ${view.poll.questions.map((q) => `<label>${esc(q.text)}<input data-q="${esc(q.id)}" maxlength="${SURVEY_ANSWER_LIMIT}" autocomplete="off"></label>`).join('')}
  <p>These can turn up on the board. They save as you type.</p></form>`;

function fillSurvey() {
  for (const box of stage.querySelectorAll('[data-q]')) {
    if (!box.value) box.value = recall(`sv-${box.dataset.q}`) ?? '';
  }
}

/** Whether the survey answer on screen is the one this phone typed. */
const wroteIt = () => {
  const quote = view.clue?.survey;
  return !!quote && surveyAnswers([{ id: quote.q }], { [quote.q]: recall(`sv-${quote.q}`) })[0]?.said === quote.a;
};
const sitOut = () => buzzer(wroteIt() ? 'This one is yours. Keep a straight face.' : 'You\'re out on this clue', false);

function wagerForm(key, max, intro) {
  const current = recall(key);
  return `${intro}<form id="wager" data-key="${key}">
    <label>Your wager, up to ${max}
      <input name="wager" type="number" inputmode="numeric" min="0" max="${max}" value="${current ?? ''}" required></label>
    <button class="btn primary">${current === undefined ? 'Lock in wager' : 'Change wager'}</button></form>
    <p class="status">${current === undefined ? '' : `Wager in: ${current}`}</p>`;
}

function screen() {
  const clue = view.clue;
  switch (view.phase) {
    case 'lobby':
      return view.poll
        ? message('You\'re in', 'Answer the family survey while you wait.') + surveyForm() + faceEditor
        : message('You\'re in', 'Add a photo or signature if you like, then watch the TV.') + faceEditor;
    case 'board':
      if (editing) return `${faceEditor}<button type="button" class="btn primary" id="doneface">Done</button>`;
      return (view.round === 2 ? '<p>Double Jeopardy</p>' : '') + (view.picker === me.id
        ? message('Your pick', `Tell ${esc(view.host)} a category and a point value.`)
        : message(`${name(view.picker)} is picking`))
        + '<button type="button" class="btn quietly" id="editface">Change photo or signature</button>';
    case 'clue':
      if (view.locked.includes(me.id)) return sitOut();
      return buzzer('Get ready. The button lights up when you can buzz.', false, 'wait',
        `<span class="countdown" data-ends="${view.opensAt}"></span>`);
    case 'buzzing':
      if (view.locked.includes(me.id)) return sitOut();
      if (view.buzzedBy === me.id) return message('You buzzed first', 'Say your answer out loud.');
      {
        const tapped = !!recall(`bz-${view.roundId}`);
        if (!view.buzzedBy) return buzzer('Tap if you know it', !tapped, tapped ? '' : 'go');
        const place = (view.behind || []).indexOf(me.id);
        const mine = place < 0 ? (tapped ? '' : ' Tap to get in line.') : ` You're ${['2nd', '3rd'][place] ?? 'in line'}.`;
        return buzzer(`${name(view.buzzedBy)} buzzed first.${mine}`, !tapped && place < 0);
      }
    case 'choices': {
      const picked = recall(`ch-${view.roundId}`);
      const prompt = wroteIt() ? 'That one is yours. Tap any name so nobody can tell.' : clue.choicePrompt;
      return `${prompt ? `<p>${esc(prompt)}</p>` : '<p>Pick one. Right answers get half points.</p>'}
        <div class="choices">${clue.choices.map((text, i) => `<button type="button" class="choice c${[0, 3, 4, 5][i]} ${picked === i ? 'picked' : ''}" data-choice="${i}">${esc(text)}</button>`).join('')}</div>`;
    }
    case 'reveal': {
      const delta = view.outcome.filter((o) => o.id === me.id).reduce((sum, o) => sum + o.delta, 0);
      return message(delta ? signed(delta) : 'Answer', esc(clue.answer));
    }
    case 'dd_wager':
      return view.picker === me.id
        ? wagerForm(`dd-${view.roundId}`, view.wagerMax, '<h1>Daily Double!</h1>')
        : message('Daily Double', `${name(view.picker)} is making a wager.`);
    case 'dd_clue':
      return view.picker === me.id
        ? message('Your answer', 'Read the clue on the TV and answer out loud.')
        : message(`${name(view.picker)} is answering`);
    case 'final_wager':
      return wagerForm(`fw-${view.final.id}`, wagerMax(mine().score),
        `<h1>Final Jeopardy</h1><p>The category is <b>${esc(view.final.category)}</b>.</p>`);
    case 'final_answer':
      return `<label>Your answer <textarea id="final" rows="3" maxlength="120" data-key="fa-${view.final.id}">${esc(recall(`fa-${view.final.id}`) ?? '')}</textarea></label>
        <p>It saves as you type.</p>`;
    case 'done':
      return view.winners.includes(me.id) ? message('You win!') : message('Game over', 'Thanks for playing.');
    default:
      return message('Watch the TV');
  }
}

function render() {
  theme(view.color);
  react(view.fx);
  document.title = `Buzzer - ${view.title}`;
  const self = mine();
  if (self) joinedSeen = true;
  else if (joinedSeen) return leave('The host removed you from the game.');
  if (!canEditFace()) editing = false;
  const avatar = face.photo ? `<img class="avatar" src="${face.photo}" alt="">` : '';
  paint(top, `<span>${avatar}${esc(me.name)}</span><span>${money(self?.score ?? 0)}</span>`);
  // Right after joining, the host has not listed this phone yet.
  if (!self && view.phase !== 'lobby') { paint(stage, message('Joining…', `Ask ${esc(view.host)} to check the host screen is open.`)); return; }
  // Keep the answer box as it is while the player types.
  if (view.phase === 'final_answer' && $('#final')?.dataset.key === `fa-${view.final.id}`) return tick();
  paint(stage, screen());
  fillEditor();
  fillSurvey();
  tick();
}

function tick() {
  const countdown = $('.countdown');
  if (!countdown) return;
  const left = String(Math.max(1, Math.ceil((countdown.dataset.ends - sync.now()) / 1000)));
  if (countdown.textContent === left) return;
  countdown.textContent = left;
  // Each new number lands with a little bump.
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    countdown.animate([{ transform: 'scale(1.35)' }, { transform: 'none' }], 300);
  }
}

const submit = (key, value) => sync.set(`rooms/${code}/inbox/${key}/${me.id}`, value);

stage.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.target;
  if (form.id === 'join') {
    try {
      await join(form.room.value.trim().toUpperCase(), form.elements.name.value.trim());
    } catch (error) {
      problem(error);
    }
    return;
  }
  if (form.id === 'wager') {
    const max = Number(form.wager.max);
    const value = Math.max(0, Math.min(max, Math.floor(Number(form.wager.value) || 0)));
    remember(form.dataset.key, value);
    render();
    await submit(form.dataset.key, value);
  }
});

stage.addEventListener('click', async (event) => {
  const target = event.target.closest('button');
  if (!target) return;
  if (target.id === 'editface') { editing = true; return render(); }
  if (target.id === 'doneface') { editing = false; return render(); }
  if (target.id === 'clearpad') {
    const pad = $('#pad');
    pad.getContext('2d').clearRect(0, 0, pad.width, pad.height);
    return saveFace('sign', null);
  }
  if (target.id === 'buzz') {
    target.disabled = true;
    navigator.vibrate?.(60);
    const at = sync.now();
    const round = view.roundId;
    remember(`bz-${round}`, true);
    // Every tap is timed for 2nd and 3rd place; only the first one claims the buzz.
    submit(`bz-${round}`, at);
    await sync.claim(`rooms/${code}/buzz/${round}`, { at, pid: me.id });
  }
  if (target.dataset.choice !== undefined) {
    const key = `ch-${view.roundId}`;
    const picked = Number(target.dataset.choice);
    remember(key, picked);
    render();
    await submit(key, picked);
  }
});

stage.addEventListener('change', async (event) => {
  if (event.target.id !== 'photofile' || !event.target.files[0]) return;
  try {
    note.textContent = '';
    await saveFace('photo', await squarePhoto(event.target.files[0]));
  } catch {
    note.textContent = 'That picture could not be used. Try another one.';
  }
});

// Signing: draw while the finger is down, save when it lifts.
let pen = null;
const point = (event) => {
  const pad = event.target;
  const box = pad.getBoundingClientRect();
  return [(event.clientX - box.left) * (pad.width / box.width), (event.clientY - box.top) * (pad.height / box.height)];
};
stage.addEventListener('pointerdown', (event) => {
  if (event.target.id !== 'pad') return;
  event.preventDefault();
  event.target.setPointerCapture?.(event.pointerId);
  event.target.dataset.ready = 'yes';
  pen = event.target.getContext('2d');
  Object.assign(pen, { strokeStyle: '#fff', lineWidth: 13, lineCap: 'round', lineJoin: 'round' });
  const [x, y] = point(event);
  pen.beginPath();
  pen.moveTo(x, y);
  pen.lineTo(x + 0.1, y); // so a single tap leaves a dot
  pen.stroke();
});
stage.addEventListener('pointermove', (event) => {
  if (!pen || event.target.id !== 'pad') return;
  pen.lineTo(...point(event));
  pen.stroke();
});
const lift = (event) => {
  if (!pen || event.target.id !== 'pad') return;
  pen = null;
  saveFace('sign', trimmedSignature(event.target));
};
stage.addEventListener('pointerup', lift);
stage.addEventListener('pointercancel', lift);

stage.addEventListener('input', (event) => {
  if (event.target.dataset.q !== undefined && view.poll) {
    remember(`sv-${event.target.dataset.q}`, event.target.value);
    const answers = view.poll.questions.map((q) => [q.id, recall(`sv-${q.id}`) ?? '']);
    submit(`sv-${view.poll.id}`, Object.fromEntries(answers));
    return;
  }
  if (event.target.id !== 'final') return;
  const { key } = event.target.dataset;
  remember(key, event.target.value);
  submit(key, event.target.value);
});

try {
  sync = await connect(problem);
  if (sync.practice) practiceNotice();
  const seat = storage.get('bj-seat');
  if (seat && (!roomFromURL() || roomFromURL() === seat.room)) enter(seat.room, { id: seat.id, name: seat.name });
  else joinScreen();
  setInterval(tick, 250);
} catch (error) {
  problem(error);
}

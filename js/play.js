// Phone buzzer page. Reads the public state, writes only this player's input.
import { connect } from './sync.js';
import { $, esc, money, paint, parseState, practiceNotice, problem, roomFromURL, signed, theme } from './common.js';
import { randomId, wagerMax } from './game.js';

const top = $('#who');
const stage = $('#stage');
const note = $('#note');

let sync;
let view = null;
let stop = null;
let code = '';
let me = null; // { id, name }
let joinedSeen = false;

const storage = {
  get(key) { try { return JSON.parse(sessionStorage.getItem(key)) ?? null; } catch { return null; } },
  set(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* private browsing */ } },
};
// What this phone has already sent for a step, kept through a refresh.
const recall = (key) => storage.get(`bj-${key}`) ?? undefined;
const remember = (key, value) => storage.set(`bj-${key}`, value);
const remembered = () => { try { return localStorage.getItem('bj-name') || ''; } catch { return ''; } };

function joinScreen(message = '') {
  view = null;
  theme();
  me = null;
  top.innerHTML = '';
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
  const players = (await sync.get(`rooms/${room}/players`)) || {};
  // Same name as before means the same seat, so a closed tab can rejoin.
  const existing = Object.entries(players).find(([, p]) => p.name.toLowerCase() === name.toLowerCase());
  const id = existing?.[0] ?? randomId();
  await sync.set(`rooms/${room}/players/${id}`, { name, joinedAt: existing?.[1].joinedAt ?? sync.now() });
  try { localStorage.setItem('bj-name', name); } catch { /* private browsing */ }
  storage.set('bj-seat', { room, id, name });
  enter(room, { id, name });
}

function enter(room, player) {
  code = room;
  me = player;
  joinedSeen = false;
  note.textContent = '';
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

function buzzer(label, enabled) {
  return `<button type="button" class="stud" id="buzz" ${enabled ? '' : 'disabled'}>Buzz</button><p>${label}</p>`;
}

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
      return message('You\'re in', 'Watch the TV. The game starts soon.');
    case 'board':
      return view.picker === me.id
        ? message('Your pick', `Tell ${esc(view.host)} a category and a point value.`)
        : message(`${name(view.picker)} is picking`);
    case 'clue':
      return buzzer(`Wait for ${esc(view.host)} to open the buzzers`, false);
    case 'buzzing':
      if (view.locked.includes(me.id)) return buzzer('You\'re out on this clue', false);
      if (view.buzzedBy === me.id) return message('You buzzed first', 'Say your answer out loud.');
      if (view.buzzedBy) return buzzer(`${name(view.buzzedBy)} buzzed first`, false);
      return buzzer('Tap if you know it', true);
    case 'choices': {
      const picked = recall(`ch-${view.roundId}`);
      return `${clue.choicePrompt ? `<p>${esc(clue.choicePrompt)}</p>` : '<p>Pick one. Right answers get half points.</p>'}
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
      return `<p class="clock" data-ends="${view.final.endsAt}"></p>
        <label>Your answer <textarea id="final" rows="3" maxlength="120" data-key="fa-${view.final.id}">${esc(recall(`fa-${view.final.id}`) ?? '')}</textarea></label>
        <p>It saves as you type.</p>`;
    case 'done':
      return view.winners.includes(me.id) ? message('You win!') : message('Game over', 'Thanks for playing.');
    default:
      return message('Watch the TV');
  }
}

function render() {
  theme(view.color);
  document.title = `Buzzer - ${view.title}`;
  const self = mine();
  if (self) joinedSeen = true;
  else if (joinedSeen) return leave('The host removed you from the game.');
  top.innerHTML = `<span>${esc(me.name)}</span><span>${money(self?.score ?? 0)}</span>`;
  // Right after joining, the host has not listed this phone yet.
  if (!self && view.phase !== 'lobby') { paint(stage, message('Joining…', `Ask ${esc(view.host)} to check the host screen is open.`)); return; }
  // Keep the answer box as it is while the player types.
  if (view.phase === 'final_answer' && $('#final')?.dataset.key === `fa-${view.final.id}`) return tick();
  paint(stage, screen());
  tick();
}

function tick() {
  const clock = $('.clock');
  if (!clock) return;
  const left = Math.max(0, Math.ceil((clock.dataset.ends - sync.now()) / 1000));
  clock.textContent = left ? `${left} seconds` : "Time's up";
  const box = $('#final');
  if (box) box.disabled = !left;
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
  if (target.id === 'buzz') {
    target.disabled = true;
    navigator.vibrate?.(60);
    await sync.claim(`rooms/${code}/buzz/${view.roundId}`, { pid: me.id });
  }
  if (target.dataset.choice !== undefined) {
    const key = `ch-${view.roundId}`;
    const picked = Number(target.dataset.choice);
    remember(key, picked);
    render();
    await submit(key, picked);
  }
});

stage.addEventListener('input', (event) => {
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

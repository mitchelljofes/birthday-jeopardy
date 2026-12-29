// Host screen. This device holds the game and publishes what others may see.
// The host usually plays too, so nothing here says who wrote or voted for what.
import { connect } from '../js/sync.js';
import { $, banner, esc, paint, practiceNotice, problem } from '../js/common.js';
import { roomCode } from '../js/game.js';
import { effects } from '../js/effects.js';
import { keepAwake } from '../js/awake.js';
import { card, face } from './common.js';
import { another, apply, BANK_PATH, draw, familyPrompts, LEVELS, MIN_PLAYERS, newNight, portraits, publicView, submissionKey, withFamily } from './rules.js';

const SAVE_KEY = 'fp-host';
const SEEN_KEY = 'fp-seen'; // prompts played on this device, oldest first
const SETUP_KEY = 'fp-setup';
const CHOICES = { likely: [0, 6, 10, 15, 20], said: [0, 1, 2, 3, 5] };
const main = $('#main');
const tools = $('#tools');

let sync;
let state = load();
let prompts = null;
let family = []; // prompts players added
let familyOpen = false;
let remote = { players: {}, inbox: {} };
let published = '';
let stopListening = [];
let setup = { likely: 10, said: 2, moods: ['sweet', 'roast'] };
let kind = 'likely';
let typed = '';
let confirming = null;
let allIn = { round: '', at: 0 };
const react = effects('host', () => sync.now());

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVE_KEY));
    return saved && { ...saved, plan: saved.plan ?? [], asked: saved.asked ?? 0 };
  } catch {
    return null;
  }
}
function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    banner('This browser cannot save the game, so do not refresh this page.');
  }
}

const seen = () => {
  try { return JSON.parse(localStorage.getItem(SEEN_KEY)) || []; } catch { return []; }
};
function markSeen(id) {
  try { localStorage.setItem(SEEN_KEY, JSON.stringify([...seen().filter((x) => x !== id), id])); } catch { /* private browsing */ }
}

const submissions = () => Object.fromEntries(Object.entries(remote.inbox?.[submissionKey(state)] || {}).filter(([id]) => state.players[id]));
const live = () => ({ submissions: submissions() });

function publish() {
  const text = JSON.stringify(publicView(state, live()));
  if (text === published) return;
  published = text;
  sync.set(`rooms/${state.code}/state`, text).catch(() => { published = ''; });
}

function dispatch(action) {
  const next = apply(state, action);
  if (next === state) return;
  state = next;
  save();
  publish();
  render();
}

function listen() {
  stopListening.forEach((stop) => stop());
  const room = `rooms/${state.code}`;
  stopListening = [
    sync.on(`${room}/players`, (players) => { remote.players = players || {}; dispatch({ type: 'players', players: players || {} }); render(); }),
    sync.on(`${room}/inbox`, (inbox) => { remote.inbox = inbox || {}; publish(); render(); }),
  ];
}

async function open() {
  let code = roomCode();
  while (await sync.get(`rooms/${code}/state`)) code = roomCode();
  state = newNight(code);
  remote = { players: {}, inbox: {} };
  published = '';
  save();
  publish();
  listen();
  render();
}

const name = (id) => esc(state.players[id]?.name ?? 'Nobody');
const button = (label, data, kind = 'primary', disabled = false) => {
  const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
  return `<button type="button" class="btn ${kind}" ${attrs} ${disabled ? 'disabled' : ''}>${label}</button>`;
};
const act = (label, type, kind, disabled) => button(label, { do: type }, kind, disabled);
const actions = (...items) => `<div class="actions">${items.join('')}</div>`;
const person = (id) => ({ id, name: state.players[id].name });
const chips = () => (state.order.length
  ? `<ul class="chips">${state.order.map((id) => `<li>${face(remote.players, person(id))}${name(id)}</li>`).join('')}</ul>`
  : '<p class="quiet">No phones have joined yet.</p>');

function waiting() {
  const inbox = submissions();
  const missing = state.order.filter((id) => !(id in inbox));
  return `<p class="step">${state.order.length - missing.length} of ${state.order.length} are in.${missing.length ? ` Waiting for ${missing.map(name).join(', ')}.` : ''}</p>`;
}

const KINDS = {
  likely: { label: 'Most likely to', example: 'get lost on the way to the bathroom' },
  said: { label: 'Who said it?', example: 'The strangest thing in your car right now' },
};

const toggle = (label, value, on, data) => `<button type="button" class="btn small ${on ? 'primary' : ''}" data-${data}="${value}" aria-pressed="${on}">${label}</button>`;
const chooser = (title, buttons) => `<div class="choose" role="group" aria-label="${title}"><h2>${title}</h2><div class="moods">${buttons}</div></div>`;

/** Everything there is to draw from, and which of it is the family's. */
const bank = () => withFamily(prompts, family);
const ours = () => family.map((p) => p.id);

function familyList() {
  if (!family.length) return '<p class="quiet">Players can add their own prompts from their phones once the portraits are up.</p>';
  const rows = family.map((p) => `<li><span>${p.kind === 'likely' ? 'Most likely to ' : ''}${esc(p.text)} <small>${LEVELS[p.level]}</small></span>
    ${button(confirming === `forget-${p.key}` ? 'Tap again' : 'Remove', { forget: p.key }, 'small')}</li>`);
  return `<details class="family" ${familyOpen ? 'open' : ''}>
    <summary>${family.length} ${family.length === 1 ? 'prompt' : 'prompts'} added by your family</summary><ul>${rows.join('')}</ul></details>`;
}

function setupChoices() {
  const counts = (key) => CHOICES[key].map((n) => toggle(n || 'None', n, setup[key] === n, `count-${key}`)).join('');
  return `${chooser('Most likely to', counts('likely'))}
    ${chooser('Who said it?', counts('said'))}
    <p class="quiet">"Who said it?" rounds take much longer, because every answer gets guessed.</p>
    ${chooser('Mood (pick any)', Object.entries(LEVELS).map(([key, label]) => toggle(label, key, setup.moods.includes(key), 'mood')).join(''))}`;
}

const planned = () => (setup.likely + setup.said) > 0 && setup.moods.length > 0;

function ownForm() {
  return `<details class="own" ${typed ? 'open' : ''}><summary>Write your own instead</summary>
    <form id="own">
      <div class="moods" role="group" aria-label="Round type">${Object.entries(KINDS).map(([key, k]) => toggle(k.label, key, key === kind, 'kind')).join('')}</div>
      <input name="text" id="owntext" maxlength="140" value="${esc(typed)}" aria-label="Your prompt" placeholder="${KINDS[kind].example}" required>
      <button class="btn">Put it on the TV</button>
    </form></details>`;
}

function pickScreen() {
  const next = state.plan?.[0];
  const finished = !state.likely.length && !state.quotes.length;
  if (!next) {
    return `<h1>That was the last round</h1>
      <p>Show everyone their portraits, or keep going.</p>
      ${ownForm()}
      ${actions(act('Show the portraits', 'finish', 'primary', finished), act('Add 5 more rounds', 'extend', 'secondary'))}`;
  }
  const question = next.kind === 'likely' ? `Who’s most likely to ${esc(next.text)}?` : esc(next.text);
  return `<h1>Round ${state.asked + 1} of ${state.asked + state.plan.length}</h1>
    <article class="card"><p class="where">${KINDS[next.kind].label}</p><p class="question">${question}</p></article>
    ${ownForm()}
    ${actions(
      button('Put it on the TV', { do: 'ask' }),
      act('Swap for a different one', 'swap', 'secondary'),
      act('Finish now and show the portraits', 'finish', 'quietly', finished),
    )}`;
}

function phaseScreen() {
  const s = state;
  switch (s.phase) {
    case 'lobby': {
      const short = MIN_PLAYERS - s.order.length;
      return `<h1>Room code <span class="code">${s.code}</span></h1>
        <p>TV: open <a href="tv.html?room=${s.code}" target="_blank">the main screen</a>.<br>
        Phones, yours too: open <b>${esc(new URL('./', location.href).href)}</b></p>
        ${chips()}
        ${setupChoices()}
        ${familyList()}
        ${actions(short > 0 ? act(`Waiting for ${short} more`, 'start', 'primary', true) : act('Start', 'start', 'primary', !planned()))}`;
    }
    case 'pick':
      return pickScreen();
    case 'likely_vote':
      return `<article class="card"><p class="question">Who’s most likely to ${esc(s.prompt.text)}?</p></article>
        ${waiting()}
        ${actions(act('Show the result now', 'tally', 'primary', !Object.keys(submissions()).length), act('Skip this one', 'drop', 'quietly'))}`;
    case 'likely_result': {
      const { winners } = s.likely.at(-1);
      return `<article class="card"><p class="question">Most likely to ${esc(s.prompt.text)}</p>
          <p class="answer">${winners.length ? winners.map(name).join(' and ') : 'No clear winner'}</p></article>
        ${actions(act('Next round', 'drop'))}`;
    }
    case 'said_write':
      return `<article class="card"><p class="where">Who said it?</p><p class="question">${esc(s.prompt.text)}</p></article>
        ${waiting()}
        ${actions(act('Start the guessing', 'collect', 'primary', Object.keys(submissions()).length < 2), act('Skip this one', 'drop', 'quietly'))}`;
    case 'said_guess':
      return `<article class="card"><p class="where">Answer ${s.idx + 1} of ${s.queue.length}</p><p class="question">“${esc(s.answers[s.queue[s.idx]])}”</p></article>
        ${waiting()}
        ${actions(act('Reveal who said it', 'unmask'), act('Skip this answer', 'skipAnswer', 'quietly'))}`;
    case 'said_reveal': {
      const more = s.idx + 1 < s.queue.length;
      return `<article class="card"><p class="question">“${esc(s.answers[s.queue[s.idx]])}”</p>
          <p class="answer">${name(s.queue[s.idx])} said it</p></article>
        ${actions(act(more ? 'Next answer' : 'Next round', 'nextAnswer'), more ? act('Stop this prompt here', 'drop', 'quietly') : '')}`;
    }
    case 'cards':
      return `<h1>Family portraits</h1>
        <p>Print them, or save them as a PDF from the print window.</p>
        <div class="portraits">${portraits(s).map((c) => card(remote.players, person(c.id), c)).join('')}</div>
        ${familyList()}
        ${actions(act('Print the cards', 'print'), act('Play more rounds', 'more', 'secondary'))}`;
    default:
      return '';
  }
}

function toolsPanel() {
  const rows = state.order.map((id) => `<li><span>${name(id)}</span>
    ${button(confirming === `remove-${id}` ? 'Tap again to remove' : 'Remove', { do: 'remove', id }, 'small')}</li>`);
  return `<p>Room <b>${state.code}</b>. <a href="tv.html?room=${state.code}" target="_blank">Open main screen</a></p>
    <ul class="scores">${rows.join('')}</ul>
    ${act(confirming === 'close' ? 'Tap again to close' : 'Close this game', 'close', 'quietly')}
    <p><a href="../host.html">Back to all games</a></p>`;
}

function render() {
  $('#toolbox').hidden = !state;
  if (!state) {
    paint(main, `<h1>Family Portraits</h1>
      <p>Vote on who’s most likely to, guess who said what, and everyone ends the night with a portrait card.</p>
      <p class="quiet">You’ll want at least ${MIN_PLAYERS} players. The host plays too, from a phone.</p>
      ${actions(act('Open a room', 'open'))}
      <p><a href="../host.html">Back to all games</a></p>`);
    return;
  }
  react(state.fx);
  keepAwake();
  const typing = document.activeElement?.id === 'owntext';
  // Do not redraw under someone's thumbs while they write their own prompt.
  if (!(typing && state.phase === 'pick')) paint(main, phaseScreen());
  paint(tools, toolsPanel());
}

/** Once everyone is in, moves on by itself after a short beat. */
function autoNext() {
  const step = { likely_vote: 'tally', said_write: 'collect', said_guess: 'unmask' }[state?.phase];
  if (!step || !state.order.every((id) => id in submissions())) { allIn = { round: '', at: 0 }; return; }
  if (allIn.round !== state.roundId) allIn = { round: state.roundId, at: Date.now() + 2000 };
  else if (Date.now() >= allIn.at) run(step);
}

function run(type, extra = {}) {
  const sent = submissions();
  const input = { tally: { votes: sent }, collect: { answers: sent }, unmask: { guesses: sent } }[type];
  dispatch({ type, ...input, ...extra, now: sync.now() });
}

// Buttons that throw something away need a second tap.
function confirmed(key) {
  if (confirming === key) { confirming = null; return true; }
  confirming = key;
  render();
  setTimeout(() => { if (confirming === key) { confirming = null; render(); } }, 4000);
  return false;
}

document.addEventListener('click', async (event) => {
  const target = event.target.closest('button');
  if (!target) return;
  const { do: type, id, mood, kind: round, countLikely, countSaid, forget } = target.dataset;
  if (forget) {
    if (!confirmed(`forget-${forget}`)) return;
    return sync.set(`${BANK_PATH}/${forget}`, null);
  }
  if (countLikely) { setup.likely = Number(countLikely); return render(); }
  if (countSaid) { setup.said = Number(countSaid); return render(); }
  if (mood) {
    setup.moods = setup.moods.includes(mood) ? setup.moods.filter((m) => m !== mood) : [...setup.moods, mood];
    return render();
  }
  if (round) { kind = round; return render(); }
  if (!type) return;
  switch (type) {
    case 'open':
      target.disabled = true;
      return open().catch((error) => { target.disabled = false; problem(error); });
    case 'print': return window.print();
    case 'start':
      try { localStorage.setItem(SETUP_KEY, JSON.stringify(setup)); } catch { /* private browsing */ }
      return dispatch({ type, plan: draw(bank(), setup, seen(), Math.random, ours()) });
    case 'ask': {
      const next = state.plan[0];
      markSeen(next.id);
      return dispatch({ type, kind: next.kind, text: next.text, id: next.id });
    }
    case 'swap': {
      const next = state.plan[0];
      const taken = [...state.used, ...state.plan.map((p) => p.id)];
      const item = another(bank(), next.kind, setup.moods, taken, seen());
      // Swapped-away prompts count as seen, so they do not come straight back.
      markSeen(next.id);
      return item ? dispatch({ type, item }) : banner('No more prompts like that in the moods you picked.');
    }
    case 'extend': {
      const taken = [...state.used];
      const items = draw(bank(), { likely: 4, said: 1, moods: setup.moods }, [...seen(), ...taken], Math.random, ours());
      return dispatch({ type, items });
    }
    case 'close':
      if (!confirmed('close')) return;
      stopListening.forEach((stop) => stop());
      // Closing a game also deletes the players' photos, signatures and answers.
      state.order.forEach((player) => sync.set(`rooms/${state.code}/players/${player}`, null));
      Object.entries(remote.inbox).forEach(([step, sent]) => Object.keys(sent).forEach((player) => sync.set(`rooms/${state.code}/inbox/${step}/${player}`, null)));
      localStorage.removeItem(SAVE_KEY);
      state = null;
      return render();
    case 'remove':
      if (!confirmed(`remove-${id}`)) return;
      sync.set(`rooms/${state.code}/players/${id}`, null);
      return dispatch({ type, id });
    default:
      return run(type);
  }
});

document.addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.target.id !== 'own') return;
  const ask = { type: 'ask', kind, text: event.target.elements.text.value };
  typed = '';
  document.activeElement?.blur();
  dispatch(ask);
});
// Remembered so a redraw does not snap the list shut.
document.addEventListener('toggle', (event) => {
  if (event.target.classList?.contains('family')) familyOpen = event.target.open;
}, true);
document.addEventListener('input', (event) => {
  if (event.target.id === 'owntext') typed = event.target.value;
});

try {
  sync = await connect(problem);
  if (sync.practice) practiceNotice();
  prompts = await fetch('prompts.json', { cache: 'no-store' }).then((r) => r.json());
  try { setup = { ...setup, ...JSON.parse(localStorage.getItem(SETUP_KEY)) }; } catch { /* first time */ }
  if (state) { publish(); listen(); }
  sync.on(BANK_PATH, (stored) => { family = familyPrompts(stored); render(); });
  render();
  setInterval(() => { if (state) autoNext(); }, 250);
} catch (error) {
  problem(error);
}

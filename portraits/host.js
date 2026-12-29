// Host screen. This device holds the game and publishes what others may see.
// The host usually plays too, so nothing here says who wrote or voted for what.
import { connect } from '../js/sync.js';
import { $, banner, esc, paint, practiceNotice, problem } from '../js/common.js';
import { roomCode } from '../js/game.js';
import { card, face } from './common.js';
import { apply, LEVELS, MIN_PLAYERS, newNight, portraits, publicView, submissionKey } from './rules.js';

const SAVE_KEY = 'fp-host';
const main = $('#main');
const tools = $('#tools');

let sync;
let state = load();
let prompts = null;
let remote = { players: {}, inbox: {} };
let published = '';
let stopListening = [];
let level = 'roast';
let kind = 'likely';
let typed = '';
let confirming = null;
let allIn = { round: '', at: 0 };

function load() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY)); } catch { return null; }
}
function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    banner('This browser cannot save the game, so do not refresh this page.');
  }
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
  likely: { label: 'Most likely to', hint: 'Everyone votes for a person.', example: 'get lost on the way to the bathroom' },
  said: { label: 'Who said it?', hint: 'Everyone answers, then guesses who wrote what.', example: 'The strangest thing in your car right now' },
};

const toggle = (label, key, on, data) => `<button type="button" class="btn small ${on ? 'primary' : ''}" data-${data}="${key}" aria-pressed="${on}">${label}</button>`;

function pickScreen() {
  const played = state.likely.length + state.used.filter((id) => id.startsWith('said')).length;
  const list = (prompts?.[kind]?.[level] || [])
    .map((text, i) => ({ id: `${kind}:${level}:${i}`, text }))
    .filter((p) => !state.used.includes(p.id));
  return `<h1>Pick the next round</h1>
    <p>${played ? `${played} played so far. ` : ''}Tap a prompt to put it on the TV.</p>
    <div class="moods" role="group" aria-label="Round type">${Object.entries(KINDS).map(([key, k]) => toggle(k.label, key, key === kind, 'kind')).join('')}</div>
    <div class="moods" role="group" aria-label="Mood">${Object.entries(LEVELS).map(([key, label]) => toggle(label, key, key === level, 'level')).join('')}</div>
    <section class="deck"><p class="quiet">${KINDS[kind].hint}</p>
      ${list.map((p) => `<button type="button" class="prompt" data-ask="${kind}" data-id="${p.id}" data-text="${esc(p.text)}">${kind === 'likely' ? '…' : ''}${esc(p.text)}</button>`).join('')
        || '<p class="quiet">All used. Try another mood.</p>'}
    </section>
    <form id="own" class="own">
      <h2>Write your own</h2>
      <input name="text" id="owntext" maxlength="140" value="${esc(typed)}" aria-label="Your prompt" placeholder="${KINDS[kind].example}" required>
      <button class="btn">Put it on the TV</button>
    </form>
    ${actions(act('Finish and show the portraits', 'finish', 'secondary', !state.likely.length && !state.quotes.length))}`;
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
        ${actions(short > 0 ? act(`Waiting for ${short} more`, 'start', 'primary', true) : act('Start', 'start'))}`;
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
  dispatch({ type, ...input, ...extra });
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
  const { do: type, ask, id, text, level: mood, kind: round } = target.dataset;
  if (mood) { level = mood; return render(); }
  if (round) { kind = round; return render(); }
  if (ask) return dispatch({ type: 'ask', kind: ask, id, text });
  if (!type) return;
  switch (type) {
    case 'open':
      target.disabled = true;
      return open().catch((error) => { target.disabled = false; problem(error); });
    case 'print': return window.print();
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
document.addEventListener('input', (event) => {
  if (event.target.id === 'owntext') typed = event.target.value;
});

try {
  sync = await connect(problem);
  if (sync.practice) practiceNotice();
  prompts = await fetch('prompts.json', { cache: 'no-store' }).then((r) => r.json());
  if (state) { publish(); listen(); }
  render();
  setInterval(() => { if (state) autoNext(); }, 250);
} catch (error) {
  problem(error);
}

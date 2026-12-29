// Phone page. Reads the public state, writes only this player's input.
import { connect } from '../js/sync.js';
import { $, esc, paint, parseState, practiceNotice, problem, roomFromURL } from '../js/common.js';
import { randomId } from '../js/game.js';
import { card, face } from './common.js';
import { effects } from '../js/effects.js';
import { keepAwake } from '../js/awake.js';
import { editor, fillEditor, keepFace, listenForFace, pictures, savedFace } from './editor.js';
import { ANSWER_LIMIT, BANK_PATH, LEVELS, tidyPrompt } from './rules.js';

const top = $('#who');
const stage = $('#stage');
const note = $('#note');

let sync;
let view = null;
let faces = {};
let stops = [];
let code = '';
let me = null; // { id, name }
let joinedSeen = false;
let editing = false;
let react = () => {};
// A prompt being written for next time.
const idea = { kind: 'likely', level: 'roast', text: '', added: [] };

const storage = {
  get(key) { try { return JSON.parse(sessionStorage.getItem(key)) ?? null; } catch { return null; } },
  set(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* private browsing */ } },
};
// What this phone has already sent for a step, kept through a refresh.
const recall = (key) => storage.get(`fp-${key}`) ?? undefined;
const remember = (key, value) => storage.set(`fp-${key}`, value);
const remembered = () => { try { return localStorage.getItem('bj-name') || ''; } catch { return ''; } };

function joinScreen(message = '') {
  view = null;
  me = null;
  paint(top, '');
  note.textContent = message;
  paint(stage, `<form id="join">
    <h1>Join Family Portraits</h1>
    <label>Room code <input name="room" maxlength="4" autocomplete="off" autocapitalize="characters" value="${esc(roomFromURL())}" required></label>
    <label>Your name <input name="name" maxlength="20" autocomplete="given-name" value="${esc(remembered())}" required></label>
    <button class="btn primary">Join</button></form>`);
}

async function join(room, name) {
  note.textContent = 'Joining…';
  const state = parseState(await sync.get(`rooms/${room}/state`));
  if (!state) { note.textContent = `No game found for ${room}. Check the code on the TV.`; return; }
  // A Jeopardy code belongs to the other phone page.
  if (state.game !== 'portraits') { location.href = `../?room=${room}`; return; }
  const players = (await sync.get(`rooms/${room}/players`)) || {};
  // Same name as before means the same seat, so a closed tab can rejoin.
  const existing = Object.entries(players).find(([, p]) => p.name.toLowerCase() === name.toLowerCase());
  const id = existing?.[0] ?? randomId();
  await sync.set(`rooms/${room}/players/${id}`, {
    name,
    joinedAt: existing?.[1].joinedAt ?? sync.now(),
    ...savedFace(name),
    ...pictures(existing?.[1]),
  });
  try { localStorage.setItem('bj-name', name); } catch { /* private browsing */ }
  storage.set('fp-seat', { room, id, name });
  enter(room, { id, name });
}

function enter(room, player) {
  code = room;
  me = player;
  joinedSeen = false;
  editing = false;
  react = effects(me.id, () => sync.now());
  keepAwake();
  note.textContent = '';
  stops.forEach((stop) => stop());
  stops = [
    sync.on(`rooms/${code}/state`, (text) => {
      view = parseState(text);
      if (!view) return leave('That game has ended.');
      render();
    }),
    sync.on(`rooms/${code}/players`, (value) => { faces = value || {}; if (view) render(); }),
  ];
}

function leave(message) {
  stops.forEach((stop) => stop());
  stops = [];
  storage.set('fp-seat', null);
  joinScreen(message);
}

const player = (id) => view.players.find((p) => p.id === id) ?? { id, name: 'Someone' };
const message = (title, text = '') => `<h1>${title}</h1>${text ? `<p>${text}</p>` : ''}`;

function nameButtons(list, picked) {
  return `<div class="people">${list.map((p) => `<button type="button" class="person ${picked === p.id ? 'picked' : ''}" data-pick="${p.id}" aria-pressed="${picked === p.id}">
    ${face(faces, p)}<span>${esc(p.name)}</span></button>`).join('')}</div>`;
}

const toggle = (label, value, on, data) => `<button type="button" class="btn small ${on ? 'primary' : ''}" data-${data}="${value}" aria-pressed="${on}">${label}</button>`;

function suggestForm() {
  const likely = idea.kind === 'likely';
  return `<form id="suggest">
    <h2>Add a prompt for next time</h2>
    <div class="moods" role="group" aria-label="Round type">${toggle('Most likely to', 'likely', likely, 'kind')}${toggle('Who said it?', 'said', !likely, 'kind')}</div>
    <div class="moods" role="group" aria-label="Mood">${Object.entries(LEVELS).map(([key, label]) => toggle(label, key, idea.level === key, 'level')).join('')}</div>
    <label>${likely ? 'Who’s most likely to…' : 'Ask everyone…'}<input name="text" id="idea" maxlength="140" value="${esc(idea.text)}" placeholder="${likely ? 'start a food fight' : 'Your worst holiday memory'}" required></label>
    <button class="btn primary">Add it</button>
  </form>
  <p role="status">${idea.added.length ? `Added: ${idea.added.map(esc).join(' / ')}` : ''}</p>`;
}

function screen() {
  const { phase, prompt, answer, reveal, roundId } = view;
  switch (phase) {
    case 'lobby':
      return message('You’re in', 'Add a photo and sign your name. They go on your portrait card.') + editor;
    case 'pick':
      if (editing) return `${editor}<button type="button" class="btn primary" id="doneface">Done</button>`;
      return `${message('Watch the TV')}<button type="button" class="btn quietly" id="editface">Change photo or signature</button>`;
    case 'likely_vote':
      return `<p class="lead">Who’s most likely to ${esc(prompt.text)}?</p>${nameButtons(view.players, recall(`v-${roundId}`))}`;
    case 'likely_result': {
      const votes = view.result.counts[me.id] || 0;
      if (view.result.winners.includes(me.id)) return message('That title is yours', `Most likely to ${esc(prompt.text)}.`);
      return message(votes === 1 ? '1 vote for you' : `${votes} votes for you`, 'Look at the TV.');
    }
    case 'said_write': {
      const sent = recall(`a-${roundId}`);
      return `<form id="answer" data-key="a-${roundId}">
        <label>${esc(prompt.text)}<textarea name="answer" rows="3" maxlength="${ANSWER_LIMIT}" required>${esc(sent ?? '')}</textarea></label>
        <button class="btn primary">${sent === undefined ? 'Send it' : 'Change it'}</button></form>
        <p role="status">${sent === undefined ? 'Nobody sees your name until the reveal.' : 'Sent. Keep a straight face.'}</p>`;
    }
    case 'said_guess': {
      // Only this phone knows what it wrote; the shared state never says whose it is.
      const mine = recall('mine') === answer.text;
      return `<p class="lead">“${esc(answer.text)}”</p>
        <p>${mine ? 'That one is yours. Tap any name so nobody can tell.' : 'Who said it?'}</p>
        ${nameButtons(view.players.filter((p) => p.id !== me.id), recall(`g-${roundId}`))}`;
    }
    case 'said_reveal': {
      const who = esc(player(reveal.author).name);
      if (reveal.author === me.id) return message('That was you', reveal.fooled === 1 ? 'You fooled 1 person.' : `You fooled ${reveal.fooled} people.`);
      return message(reveal.right.includes(me.id) ? 'You got it' : 'Not this time', `${who} said it.`);
    }
    case 'cards': {
      const mine = view.cards.find((c) => c.id === me.id);
      return `${mine ? `${card(faces, player(me.id), mine)}<p>Screenshot your card to keep it.</p>` : ''}${suggestForm()}`;
    }
    default:
      return message('Watch the TV');
  }
}

function render() {
  if (view.game !== 'portraits') { location.href = `../?room=${code}`; return; }
  react(view.fx);
  const self = view.players.find((p) => p.id === me.id);
  if (self) joinedSeen = true;
  else if (joinedSeen) return leave('The host removed you from the game.');
  if (!['lobby', 'pick'].includes(view.phase)) editing = false;
  paint(top, `<span>${face(faces, me)}${esc(me.name)}</span>`);
  // Right after joining, the host has not listed this phone yet.
  if (!self && view.phase !== 'lobby') { paint(stage, message('Joining…', 'Ask the host to check the host screen is open.')); return; }
  // The same for a prompt idea.
  if (view.phase === 'cards' && document.activeElement?.id === 'idea') return;
  // Leave the answer box alone while it is being typed in.
  if (view.phase === 'said_write' && document.activeElement?.name === 'answer' && $('#answer')?.dataset.key === `a-${view.roundId}`) return;
  paint(stage, screen());
  fillEditor(faces[me.id] || {});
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
  if (form.id === 'suggest') {
    const text = tidyPrompt(idea.kind, form.elements.text.value);
    if (!text) return;
    try {
      await sync.set(`${BANK_PATH}/${idea.kind}-${idea.level}/${randomId()}`, text);
    } catch (error) {
      return problem(error);
    }
    idea.added.push(text);
    idea.text = '';
    document.activeElement?.blur();
    return render();
  }
  if (form.id === 'answer') {
    const text = form.elements.answer.value.trim().slice(0, ANSWER_LIMIT);
    if (!text) return;
    const { key } = form.dataset;
    remember(key, text);
    remember('mine', text);
    document.activeElement?.blur();
    render();
    await submit(key, text);
  }
});

stage.addEventListener('click', async (event) => {
  const target = event.target.closest('button');
  if (!target) return;
  if (target.id === 'editface') { editing = true; return render(); }
  if (target.id === 'doneface') { editing = false; return render(); }
  if (target.dataset.kind) { idea.kind = target.dataset.kind; return render(); }
  if (target.dataset.level) { idea.level = target.dataset.level; return render(); }
  if (target.dataset.pick) {
    const key = `${view.phase === 'likely_vote' ? 'v' : 'g'}-${view.roundId}`;
    remember(key, target.dataset.pick);
    render();
    await submit(key, target.dataset.pick);
  }
});

stage.addEventListener('input', (event) => {
  if (event.target.id === 'idea') idea.text = event.target.value;
});

listenForFace(stage, async (key, value) => {
  const kept = { ...pictures(faces[me.id]) };
  if (value) kept[key] = value;
  else delete kept[key];
  faces = { ...faces, [me.id]: { ...faces[me.id], [key]: value } };
  keepFace(me.name, kept);
  render();
  await sync.set(`rooms/${code}/players/${me.id}/${key}`, value || null);
}, (text) => { note.textContent = text; });

try {
  sync = await connect(problem);
  if (sync.practice) practiceNotice();
  const seat = storage.get('fp-seat');
  if (seat && (!roomFromURL() || roomFromURL() === seat.room)) enter(seat.room, { id: seat.id, name: seat.name });
  else joinScreen();
} catch (error) {
  problem(error);
}

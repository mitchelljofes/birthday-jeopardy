// Main screen. It only ever reads the public state the host publishes.
import { connect } from '../js/sync.js';
import { $, esc, paint, parseState, practiceNotice, problem, roomFromURL } from '../js/common.js';
import { effects } from '../js/effects.js';
import { keepAwake } from '../js/awake.js';
import { card, face } from './common.js';

const stage = $('#stage');
const strip = $('#scores');
const code = roomFromURL();
let view = null;
let faces = {};
let sync;
const react = effects('tv', () => sync.now());

const player = (id) => view.players.find((p) => p.id === id) ?? { id, name: 'Someone' };
const names = (ids) => ids.map((id) => esc(player(id).name)).join(', ');
const brick = (colour, body) => `<div class="bigbrick c${colour}">${body}</div>`;
const counter = () => `${view.submitted.length} of ${view.players.length}`;
const star = (id) => `<figure>${face(faces, player(id), 'big')}<figcaption>${esc(player(id).name)}</figcaption></figure>`;
const joinAddress = () => new URL('./', location.href).href.replace(/^https?:\/\//, '');

function result() {
  const { counts, winners } = view.result;
  const ranked = view.players.filter((p) => counts[p.id]).sort((a, b) => counts[b.id] - counts[a.id]);
  const top = Math.max(...ranked.map((p) => counts[p.id]));
  const bars = ranked.map((p) => `<li class="${winners.includes(p.id) ? 'top' : ''}">
    <span>${esc(p.name)}</span><i style="--share:${counts[p.id] / top}"></i><b>${counts[p.id]}</b></li>`).join('');
  return brick(5, `<p class="sub">Most likely to ${esc(view.prompt.text)}</p>
    ${winners.length ? `<div class="stars">${winners.map(star).join('')}</div>` : '<p class="shout">No clear winner</p>'}
    <ul class="bars">${bars}</ul>`);
}

function screen() {
  const { phase, prompt, answer, reveal } = view;
  switch (phase) {
    case 'lobby':
      return brick(4, `<p class="sub">On your phone, go to <b>${esc(joinAddress())}</b></p>
        <p class="roomcode">${view.code}</p>
        <p class="sub">${view.players.length ? 'Add a photo while you wait' : 'Waiting for players'}</p>`);
    case 'pick':
      return brick(1, `<p class="shout">${view.round > view.total ? 'That’s all of them' : `Round ${view.round} of ${view.total}`}</p>`);
    case 'likely_vote':
      return brick(5, `<p class="where">Who’s most likely to</p><p class="shout ask">${esc(prompt.text)}?</p>
        <p class="sub">Vote on your phone: ${counter()}</p>`);
    case 'likely_result':
      return result();
    case 'said_write':
      return brick(3, `<p class="where">Who said it?</p><p class="shout ask">${esc(prompt.text)}</p>
        <p class="sub">Write yours on your phone: ${counter()}</p>`);
    case 'said_guess':
      return brick(3, `<p class="where">${esc(prompt.text)}</p><p class="solution said">“${esc(answer.text)}”</p>
        <p class="sub">Who said it? Guess on your phone: ${counter()}</p>
        <p class="sub small">Answer ${answer.n} of ${answer.of}</p>`);
    case 'said_reveal':
      return brick(3, `<p class="solution said">“${esc(answer.text)}”</p>
        <div class="stars">${star(reveal.author)}</div>
        <p class="sub">${reveal.right.length ? `Guessed right: ${names(reveal.right)}` : 'Nobody guessed it'}</p>`);
    case 'cards':
      return `<div class="portraits" style="--cols:${Math.min(4, Math.ceil(view.cards.length / (view.cards.length > 3 ? 2 : 1)))}">
        ${view.cards.map((c) => card(faces, player(c.id), c, view.cards.length > 4 ? 2 : 3)).join('')}</div>`;
    default:
      return '';
  }
}

function render() {
  if (!view) return;
  $('#room').textContent = view.code;
  react(view.fx);
  keepAwake();
  paint(stage, screen());
  strip.hidden = view.phase === 'cards';
  paint(strip, view.players.map((p) => {
    const done = view.submitted.includes(p.id);
    return `<li class="${done ? 'buzzed' : ''}">${face(faces, p)}<span class="name">${esc(p.name)}</span></li>`;
  }).join(''));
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
    sync.on(`rooms/${code}/state`, (text) => {
      view = parseState(text);
      if (view?.game === 'portraits') render();
      else askForCode(`No Family Portraits game found for ${code}.`);
    });
    sync.on(`rooms/${code}/players`, (value) => { faces = value || {}; render(); });
  }
} catch (error) {
  problem(error);
}

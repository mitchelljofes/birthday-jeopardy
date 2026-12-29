import { apply, boardCleared, clampWager, currentClue, everyonePicked, newGame, publicView, roomArt, roomCode, submissionKey, validateBank, wagerMax } from './game.js';
import { listGames, toBank } from './draft.js';
import { safeImage } from './face.js';
import { effects } from './effects.js';
import { drawQuestions, surveyAnswers } from './survey.js';
import { keepAwake } from './awake.js';
import { hubScreen, jeopardyScreen } from './posters.js';
import { connect } from './sync.js';
import { $, banner, esc, money, paint, practiceNotice, problem, signed, theme } from './common.js';

const SAVE_KEY = 'bj-host';
const REVEAL_DELAY_MS = 3000;
const main = $('#main');
const tools = $('#tools');

let sync;
let state = load();
let remote = { buzz: {}, inbox: {} };
let published = '';
let stopListening = [];
let ddDraft = '';
let autoReveal = { round: null, at: 0 };
let confirming = null;
let localBank = null;
let questionBank = null;
let typed = {}; // survey questions part way through being reworded
const react = effects('host', () => sync.now());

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

const live = () => ({
  buzz: remote.buzz?.[state.roundId],
  submissions: remote.inbox?.[submissionKey(state)] || {},
  line: remote.inbox?.[`bz-${state.roundId}`] || {},
});

function publish() {
  const text = JSON.stringify(publicView(state, live()));
  if (text === published) return;
  published = text;
  sync.set(`rooms/${state.code}/state`, text).catch(() => { published = ''; });
}

function dispatch(action) {
  const next = apply(state, action);
  if (next === state) return;
  if (next.roundId !== state.roundId) ddDraft = '';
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
    sync.on(`${room}/buzz`, (buzz) => { remote.buzz = buzz || {}; publish(); render(); }),
    sync.on(`${room}/inbox`, (inbox) => { remote.inbox = inbox || {}; publish(); render(); }),
  ];
}

async function fetchBank(mode) {
  if (mode === 'file') {
    const bank = localBank ?? state?.bank;
    if (!bank) throw new Error('Choose the game file again.');
    return bank;
  }
  // "mine:ID" is a game built on this device.
  if (mode === 'mine' || mode.startsWith('mine:')) {
    const games = listGames();
    const draft = (games.find((game) => `mine:${game.id}` === mode) ?? games[0])?.draft;
    if (!draft) throw new Error('That game is no longer saved on this device.');
    const { bank, problem: missing } = toBank(draft);
    if (missing) throw new Error(`Finish your game in the builder first. ${missing}`);
    return bank;
  }
  const file = mode === 'test' ? 'test-questions.json' : 'questions.json';
  const response = await fetch(file, { cache: 'no-store' });
  if (!response.ok) throw new Error(`Could not load ${file}.`);
  let bank;
  try { bank = await response.json(); } catch (error) { throw new Error(`${file} has a typo: ${error.message}`); }
  const wrong = validateBank(bank);
  if (wrong) throw new Error(`${file}: ${wrong}`);
  return bank;
}

/** Starts a fresh game. Pass keepRoom to play again with the same phones. */
async function begin(mode, keepRoom) {
  try {
    const bank = await fetchBank(mode);
    let code = keepRoom ? state.code : roomCode();
    while (!keepRoom && await sync.get(`rooms/${code}/state`)) code = roomCode();
    const roster = keepRoom ? { players: state.players, order: state.order } : {};
    state = newGame(bank, { mode, code, ...roster });
    remote = { buzz: {}, inbox: {} };
    published = '';
    save();
    sync.set(`rooms/${code}/art`, roomArt(bank)).catch(() => {});
    publish();
    listen();
    render();
  } catch (error) {
    // A TypeError here is the browser failing to reach the file or database.
    const reason = error instanceof TypeError
      ? 'Could not load that game. Check your internet connection and try again.'
      : error.message;
    const slot = $('#startproblem');
    if (slot) slot.textContent = reason;
    else alert(reason);
  }
}

const name = (id) => esc(state.players[id]?.name ?? 'Nobody');
const button = (label, data, kind = 'primary') => {
  const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
  return `<button type="button" class="btn ${kind}" ${attrs}>${label}</button>`;
};
const act = (label, type, kind, extra = {}) => button(label, { do: type, ...extra }, kind);
const actions = (...items) => `<div class="actions">${items.join('')}</div>`;

function clueCard(clue, category) {
  return `<article class="card">
    <p class="where">${esc(category)} for ${clue.value}</p>
    <p class="question">${esc(clue.clue)}</p>
    <p class="answer">${esc(clue.answer)}</p>
    ${clue.talk ? `<p class="talk"><b>Talk about:</b> ${esc(clue.talk)}</p>` : ''}
  </article>`;
}

function brownies(clue) {
  const points = state.bank.bonusPoints || 50;
  const buttons = state.order.map((id) => (state.brownies?.[id]
    ? `<button type="button" class="btn small" disabled>${name(id)} got ${points}</button>`
    : act(name(id), 'bonus', 'small', { id }))).join('');
  const hint = clue?.bonus ? ' This question asks for the most creative answer.' : '';
  return `<div class="bonus"><p><b>Brownie points</b> (+${points}), if you like.${hint}</p>${buttons}</div>`;
}

function playerList() {
  if (!state.order.length) return '<p class="quiet">No phones have joined yet.</p>';
  const chip = (id) => {
    const photo = safeImage(remote.players?.[id]?.photo);
    return `<li>${photo ? `<img class="avatar" src="${esc(photo)}" alt="">` : ''}${name(id)}</li>`;
  };
  return `<ul class="chips">${state.order.map(chip).join('')}</ul>`;
}

/** The line under a poster's title. */
const inside = ({ categories: { length: n }, double }) =>
  `${n} ${n === 1 ? 'category' : 'categories'}${double ? ', Double Jeopardy' : ''} and a final`;
function boardNow() {
  if (state.round === 2) return state.bank.double.categories;
  return state.survey ? [...state.bank.categories, state.survey] : state.bank.categories;
}

async function newQuestions() {
  try {
    questionBank ??= await (await fetch('portraits/prompts.json')).json();
  } catch {
    return banner('Could not load the survey questions. Check your internet and try again.');
  }
  typed = {};
  dispatch({ type: 'poll', questions: drawQuestions(questionBank, 3, state.poll?.questions.map((q) => q.text)) });
}

/** Takes the typed answers back out of the database. */
function forgetSurvey() {
  if (!state.poll) return;
  state.order.forEach((id) => sync.set(`rooms/${state.code}/inbox/sv-${state.poll.id}/${id}`, null));
}

function surveyPanel() {
  if (!state.poll) {
    return `<div class="survey"><p><b>Family survey</b> (optional). Everyone answers on their phone, and it becomes a "Who said it?" category.</p>
      ${act('Add the survey', 'survey', 'small')}</div>`;
  }
  const sent = live().submissions;
  const answered = state.order.filter((id) => surveyAnswers(state.poll.questions, sent[id]).length).length;
  return `<div class="survey"><p><b>Family survey:</b> ${answered} of ${state.order.length} have answered. Start the game once they are done. It takes two people's answers to make the category.</p>
    ${state.poll.questions.map((q, i) => `<label>Question ${i + 1}<input id="sq${i}" data-question="${i}" maxlength="140" value="${esc(typed[i] ?? q.text)}"></label>`).join('')}
    ${act('Different questions', 'survey', 'small')} ${act('No survey', 'nosurvey', 'small')}</div>`;
}

/** A poster for a game built on this device. Unfinished ones open in the builder. */
function ownPoster({ id, draft }) {
  const { bank, problem: missing } = toBank(draft);
  const edit = `build.html?game=${encodeURIComponent(id)}`;
  const art = draft.categories.map((category) => category.art);
  const base = { title: draft.title?.trim() || 'My game', art, color: draft.color };
  return missing
    ? { ...base, detail: 'Not finished yet', go: 'Finish', href: edit }
    : { ...base, detail: inside(bank), mode: `mine:${id}`, edit };
}

function setupScreen() {
  const built = listGames();
  const file = localBank && {
    mode: 'file',
    title: localBank.title || 'Game from file',
    detail: inside(localBank),
    art: localBank.categories.map((category) => category.art),
    color: localBank.color,
  };
  const games = [
    { mode: 'party', title: "Mitch's game", detail: 'The birthday game, with a final round' },
    ...built.map(ownPoster),
    file,
    { mode: 'test', title: 'Test game', detail: 'A short one to rehearse with' },
  ].filter(Boolean);
  return location.hash === '#jeopardy'
    ? jeopardyScreen(games, { fileLoaded: !!localBank })
    : hubScreen(games.length);
}

function boardPicker() {
  const columns = boardNow().map((cat, c) => `<div class="column c${c % 6}">
    <h2>${esc(cat.name)}</h2>
    ${cat.clues.map((clue, r) => {
      const key = `${c}-${r}`;
      const dd = key === state.dd || key === state.dd2 ? '<span class="dd">Daily Double</span>' : '';
      return `<button type="button" class="tile" data-open="${key}" ${state.used[key] ? 'disabled' : ''}>${clue.value}${dd}</button>`;
    }).join('')}
  </div>`).join('');
  return `<div class="minigrid" style="--cols:${boardNow().length}">${columns}</div>`;
}

function pickerSelect() {
  const options = state.order.map((id) => `<option value="${id}" ${id === state.picker ? 'selected' : ''}>${name(id)}</option>`);
  return `<label class="picker">Picking now <select data-picker>${options.join('')}</select></label>`;
}

function phaseScreen() {
  const s = state;
  const data = live();
  const clue = currentClue(s);
  const card = clue ? clueCard(clue, boardNow()[s.clue.c].name) : '';
  const count = Object.keys(data.submissions).filter((id) => s.players[id]).length;
  const total = s.order.length;

  switch (s.phase) {
    case 'lobby':
      return `<h1>Room code <span class="code">${s.code}</span></h1>
        <p>TV: open <a href="tv.html?room=${s.code}" target="_blank">the main screen</a>, or enter the code there.<br>
        Phones: open <b>${esc(new URL('./', location.href).href)}</b></p>
        ${playerList()}
        ${surveyPanel()}
        ${actions(state.order.length ? act('Start the game', 'start') : '<button class="btn primary" disabled>Waiting for players</button>')}`;
    case 'board': {
      const weight = boardCleared(s) ? 'primary' : 'quietly';
      const next = s.bank.double && s.round !== 2
        ? [act('Start Double Jeopardy', 'startDouble', weight), act('Skip to Final Jeopardy', 'startFinal', 'quietly')]
        : [act('Start Final Jeopardy', 'startFinal', weight)];
      return `${s.round === 2 ? '<p class="step">Double Jeopardy</p>' : ''}${pickerSelect()}${boardPicker()}
        ${actions(...next)}`;
    }
    case 'clue':
    case 'buzzing': {
      const open = s.phase === 'buzzing';
      const id = data.buzz?.pid;
      if (open && s.players[id] && !s.locked[id]) {
        const { answerBy, behind = [] } = publicView(s, data);
        const next = behind.slice(0, 2).map((other, i) => `${['2nd', '3rd'][i]}: ${name(other)}`).join(', ');
        const left = answerBy ? ` <span class="clock" data-ends="${answerBy}"></span>` : '';
        return `${card}<p class="step buzzed">${name(id)} buzzed first.${left}</p>${next ? `<p class="step">${next}</p>` : ''}
          ${actions(act('Right', 'judge', 'right', { id, right: 1 }), act('Wrong', 'judge', 'wrong', { id, right: 0 }))}`;
      }
      // Not listed as out: whoever wrote a survey answer.
      const out = Object.keys(s.locked).filter((other) => other !== clue.by).map(name).join(', ');
      const status = open ? 'Buzzers are open.' : `Read it aloud. Buzzers open by themselves in <span class="countdown" data-ends="${s.opensAt}"></span>.`;
      const author = clue.by ? ` ${name(clue.by)} wrote it, so they sit out.` : '';
      return `${card}<p class="step">${status}${out ? ` Out on this clue: ${out}.` : ''}${author}</p>
        ${clue.choices
          ? actions(act('Show choices', 'showChoices'), act('Reveal answer, no points', 'reveal', 'quietly'))
          : actions(act('Reveal answer, no points', 'reveal'))}`;
    }
    case 'choices': {
      const at = revealAt();
      const status = at
        ? `Everyone has picked. Showing the answer in <span class="countdown" data-ends="${at}"></span>.`
        : `${count} of ${total} have picked.`;
      return `${card}<p class="step">${status}</p>
        ${actions(act('Reveal answer and score', 'scoreChoices'))}`;
    }
    case 'reveal': {
      const results = s.outcome.length
        ? s.outcome.map((o) => `${name(o.id)} ${signed(o.delta)}`).join(', ')
        : 'No points this time.';
      return `${card}<p class="step">${results}</p>${brownies(clue)}${actions(act('Back to the board', 'board'))}`;
    }
    case 'dd_wager': {
      const sent = data.submissions[s.picker];
      const value = ddDraft !== '' ? ddDraft : sent ?? '';
      return `${card}<p class="step"><b>Daily Double</b> for ${name(s.picker)}, who can wager up to ${wagerMax(s.scores[s.picker], s.round)}.
        ${sent === undefined ? 'Waiting for their wager.' : `They wagered ${clampWager(sent, s.scores[s.picker], s.round)}.`}</p>
        ${pickerSelect()}
        <label class="picker">Wager <input type="number" min="0" inputmode="numeric" id="ddwager" value="${esc(value)}"></label>
        ${actions(act('Show the clue', 'ddShow'))}`;
    }
    case 'dd_clue':
      return `${card}<p class="step">${name(s.picker)} wagered ${s.wager}. Only they answer.</p>
        ${actions(act('Right', 'judge', 'right', { id: s.picker, right: 1 }), act('Wrong', 'judge', 'wrong', { id: s.picker, right: 0 }))}`;
    case 'final_wager':
      return `<article class="card"><p class="where">Final Jeopardy: ${esc(s.bank.final.category)}</p>
          <p class="question">${esc(s.bank.final.clue)}</p><p class="answer">${esc(s.bank.final.answer)}</p></article>
        <p class="step">${count} of ${total} wagers are in. A missing wager counts as 0.</p>
        ${actions(act(`Show the clue and start ${30} seconds`, 'finalClue'))}`;
    case 'final_answer':
      return `<p class="step"><span class="clock" data-ends="${s.final.endsAt}"></span></p>
        <p class="step">${count} of ${total} have started typing.</p>
        ${actions(act('Collect answers', 'lockAnswers'))}`;
    case 'final_reveal': {
      const f = s.final;
      const id = f.order[f.idx];
      const judged = id in f.results;
      const info = `<article class="card"><p class="where">${name(id)}, ${f.idx + 1} of ${f.order.length}</p>
        <p class="question">${esc(f.answers[id] || 'No answer')}</p>
        <p class="talk">Wagered ${f.wagers[id]}</p><p class="answer">${esc(s.bank.final.answer)}</p></article>`;
      if (!f.shown) return info + actions(act(`Show ${name(id)}'s answer on TV`, 'showEntry'));
      if (!judged) return info + actions(act('Right', 'judgeFinal', 'right', { right: 1 }), act('Wrong', 'judgeFinal', 'wrong', { right: 0 }));
      return info + actions(act(f.idx + 1 < f.order.length ? 'Next player' : 'Done with answers', 'nextEntry'));
    }
    case 'final_correct':
      return `<article class="card"><p class="answer">${esc(s.bank.final.answer)}</p>
          ${s.bank.final.talk ? `<p class="talk">${esc(s.bank.final.talk)}</p>` : ''}</article>
        <p class="step">The correct answer is on the TV.</p>
        ${brownies()}
        ${actions(act('Announce the winner', 'finish'))}`;
    case 'done': {
      const ranked = [...s.order].sort((a, b) => s.scores[b] - s.scores[a]);
      return `<h1>Final scores</h1>
        <ol class="ranking">${ranked.map((id) => `<li>${name(id)} <b>${money(s.scores[id])}</b></li>`).join('')}</ol>
        ${actions(act('Play again, same players', 'again', 'primary', { mode: s.mode }), act('New room', 'newroom', 'secondary'))}`;
    }
    default:
      return '';
  }
}

function toolsPanel() {
  const rows = state.order.map((id) => `<li><span>${name(id)} <b>${money(state.scores[id])}</b></span>
    ${[-100, -50, 50, 100].map((d) => act(signed(d), 'adjust', 'small', { id, delta: d })).join('')}
    ${act(confirming === `remove-${id}` ? 'Tap again to remove' : 'Remove', 'remove', 'small', { id })}</li>`);
  const two = (key, label) => (confirming === key ? 'Tap again to confirm' : label);
  return `<p>Room <b>${state.code}</b>, ${esc(state.bank.title)}.
      <a href="tv.html?room=${state.code}" target="_blank">Open main screen</a></p>
    <ul class="scores">${rows.join('')}</ul>
    ${state.history.length ? act('Undo last step', 'undo', 'secondary') : ''}
    ${act(two(`again-${state.mode}`, 'Restart this game'), 'again', 'quietly', { mode: state.mode })}
    ${act(two('newroom', 'Close this game'), 'newroom', 'quietly')}`;
}

function render() {
  $('#toolbox').hidden = !state;
  document.body.classList.toggle('setup', !state);
  if (!state) {
    paint(main, setupScreen());
    return;
  }
  theme(state.bank.color);
  react(state.fx);
  keepAwake();
  const focused = document.activeElement?.id;
  if (paint(main, phaseScreen()) && (focused === 'ddwager' || focused?.startsWith('sq'))) {
    const field = $(`#${focused}`);
    field?.focus();
    if (field?.type === 'text') field.setSelectionRange(field.value.length, field.value.length);
  }
  paint(tools, toolsPanel());
  tick();
}

/** The host's device is the one that opens the buzzers when the delay is up. */
function autoOpen() {
  if (state?.phase === 'clue' && sync.now() >= (state.opensAt || 0)) dispatch({ type: 'openBuzzers' });
}

/** When the choices will reveal themselves, or 0 while the host or a pick is awaited. */
function revealAt() {
  if (state?.phase !== 'choices' || !everyonePicked(state, live().submissions)) {
    if (autoReveal.at) autoReveal = { round: null, at: 0 };
    return 0;
  }
  if (autoReveal.round !== state.roundId) autoReveal = { round: state.roundId, at: sync.now() + REVEAL_DELAY_MS };
  return autoReveal.at;
}

function scoreChoices() {
  // Once scored, Undo leaves the choices up until the host taps the button.
  autoReveal = { round: state.roundId, at: 0 };
  dispatch({ type: 'scoreChoices', picks: live().submissions, now: sync.now() });
}

function autoScore() {
  const at = revealAt();
  if (at && sync.now() >= at) scoreChoices();
}

function tick() {
  const countdown = $('.countdown');
  if (countdown) countdown.textContent = Math.max(1, Math.ceil((countdown.dataset.ends - sync.now()) / 1000));
  const clock = $('.clock');
  if (!clock) return;
  const left = Math.max(0, Math.ceil((clock.dataset.ends - sync.now()) / 1000));
  clock.textContent = left ? `${left} seconds left` : "Time's up";
}

// Buttons that throw something away need a second tap.
function confirmed(key) {
  if (confirming === key) { confirming = null; return true; }
  confirming = key;
  render();
  setTimeout(() => { if (confirming === key) { confirming = null; render(); } }, 4000);
  return false;
}

/** Starts the chosen poster's game, showing that the press was heard. */
async function setOff(poster, mode) {
  if (main.querySelector('.poster.busy')) return;
  const go = poster.querySelector('.go');
  poster.classList.add('busy');
  go.textContent = 'Starting…';
  $('#startproblem').textContent = '';
  await begin(mode);
  // Only still here if it failed.
  poster.classList.remove('busy');
  go.textContent = 'Start';
}

document.addEventListener('click', (event) => {
  const target = event.target.closest('button');
  if (!target) return;
  const { do: type, open, id, mode, right, delta } = target.dataset;

  if (open) {
    const [c, r] = open.split('-').map(Number);
    return dispatch({ type: 'open', c, r, now: sync.now() });
  }
  if (!type) return;

  const inTools = tools.contains(target);
  switch (type) {
    case 'begin': return setOff(target, mode);
    case 'again':
      if (inTools && !confirmed(`again-${mode}`)) return;
      forgetSurvey();
      return begin(mode, true);
    case 'survey': return newQuestions();
    case 'nosurvey':
      forgetSurvey();
      return dispatch({ type: 'poll', questions: [] });
    case 'start': return dispatch({ type, answers: live().submissions });
    case 'newroom':
      if (inTools && !confirmed('newroom')) return;
      stopListening.forEach((stop) => stop());
      // Closing a game also deletes the players' photos, signatures and survey answers.
      forgetSurvey();
      state.order.forEach((player) => sync.set(`rooms/${state.code}/players/${player}`, null));
      localStorage.removeItem(SAVE_KEY);
      state = null;
      remote = { buzz: {}, inbox: {} };
      theme();
      return render();
    case 'remove':
      if (!confirmed(`remove-${id}`)) return;
      sync.set(`rooms/${state.code}/players/${id}`, null);
      return dispatch({ type, id });
    case 'ddShow': return dispatch({ type, wager: $('#ddwager').value });
    case 'scoreChoices': return scoreChoices();
    case 'finalClue': return dispatch({ type, wagers: live().submissions, now: sync.now() });
    case 'lockAnswers': return dispatch({ type, answers: live().submissions });
    default:
      return dispatch({ type, id, right: right === '1', delta: Number(delta), now: sync.now() });
  }
});

// Opening and leaving a folder, including with the back button.
window.addEventListener('hashchange', () => {
  if (state || !sync) return;
  render();
  window.scrollTo(0, 0);
});

document.addEventListener('change', async (event) => {
  if (event.target.matches('[data-picker]')) dispatch({ type: 'setPicker', id: event.target.value });
  const { question } = event.target.dataset;
  if (question !== undefined && state?.poll) {
    const questions = state.poll.questions.map((q) => q.text);
    questions[question] = event.target.value;
    delete typed[question];
    dispatch({ type: 'poll', questions });
  }
  if (event.target.id === 'bankfile') {
    const file = event.target.files[0];
    if (!file) return;
    let wrong;
    try {
      const bank = JSON.parse(await file.text());
      wrong = validateBank(bank);
      if (!wrong) localBank = bank;
    } catch (error) {
      wrong = error.message;
    }
    if (wrong) $('#bankstatus').textContent = `Not loaded: ${wrong}`;
    else render();
  }
});

document.addEventListener('input', (event) => {
  if (event.target.id === 'ddwager') ddDraft = event.target.value;
  if (event.target.dataset.question !== undefined) typed[event.target.dataset.question] = event.target.value;
});

try {
  sync = await connect(problem);
  if (sync.practice) practiceNotice();
  if (state) { publish(); listen(); }
  render();
  setInterval(() => { autoOpen(); autoScore(); tick(); }, 200);
} catch (error) {
  problem(error);
}

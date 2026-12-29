// Game rules. No screen or network code in here.
// The host holds the full private state; publicView() is the only thing
// that ever leaves the host device, so secrets are filtered in one place.
import { stamp } from './effects.js';
import { surveyCategory } from './survey.js';

export const FINAL_SECONDS = 30;
// Buzzers open by themselves this long after a clue appears, so it can be read out.
export const BUZZ_DELAY_SECONDS = 4;
// How long whoever buzzed has to answer. The host still decides what counts.
const ANSWER_SECONDS = 10;
const HISTORY_LIMIT = 30;

export const randomId = (rand = Math.random) => rand().toString(36).slice(2, 10) || 'x';

export function roomCode(rand = Math.random) {
  const letters = 'BCDFGHJKLMNPQRSTVWXZ';
  return Array.from({ length: 4 }, () => letters[Math.floor(rand() * letters.length)]).join('');
}

/** Returns a plain-English problem with a question file, or null if it is fine. */
export function validateBank(bank) {
  if (!bank || !Array.isArray(bank.categories) || !bank.categories.length) return 'The file has no "categories" list.';
  const extra = bank.double?.categories;
  if (bank.double !== undefined && !(Array.isArray(extra) && extra.length)) return 'The "double" round has no "categories" list.';
  for (const cat of [...bank.categories, ...(extra ?? [])]) {
    if (!cat.name) return 'A category is missing its "name".';
    if (!Array.isArray(cat.clues) || !cat.clues.length) return `"${cat.name}" has no clues.`;
    for (const [i, clue] of cat.clues.entries()) {
      const where = `"${cat.name}" clue ${i + 1}`;
      if (!clue.clue || !clue.answer) return `${where} needs both "clue" and "answer".`;
      if (!(clue.value > 0)) return `${where} needs a "value" above 0.`;
      const c = clue.choices;
      if (c !== undefined && !(Array.isArray(c) && c.length === 4 && c.every(Boolean))) {
        return `${where} needs exactly 4 "choices" (correct one first), or none at all.`;
      }
    }
  }
  const f = bank.final;
  if (!f || !f.category || !f.clue || !f.answer) return 'The file needs a "final" with "category", "clue" and "answer".';
  return null;
}

// Uploaded photos are too big to resend with every update, so the host stores
// them once per room and the public state only points at them.
const artRef = (art, col, round) => (art?.startsWith('data:') ? `room:${round === 2 ? 'd' : 'c'}${col}` : art);
export const roomArt = (bank) => {
  const named = (categories, letter) => categories.map((cat, c) => [`${letter}${c}`, cat.art]);
  const photos = [...named(bank.categories, 'c'), ...named(bank.double?.categories ?? [], 'd')]
    .filter(([, art]) => art?.startsWith('data:'));
  return photos.length ? Object.fromEntries(photos) : null;
};

// Anyone low on points can still wager the top value on the board.
export const wagerMax = (score, round) => Math.max(score || 0, round === 2 ? 1000 : 500);

export function clampWager(value, score, round) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, wagerMax(score, round));
}

function shuffle(list, rand) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const keysOf = (categories) => categories.flatMap((cat, c) => cat.clues.map((_, r) => `${c}-${r}`));
/** The board being played: the second one once Double Jeopardy has started. */
function boardOf(s) {
  if (s.round === 2) return s.bank.double.categories;
  // The family survey's category lives in the state, so Undo can take it away.
  return s.survey ? [...s.bank.categories, s.survey] : s.bank.categories;
}
const daily = (s, key) => key === s.dd || key === s.dd2;

export function newGame(bank, { mode, code, players = {}, order = [] }, rand = Math.random) {
  const keys = keysOf(bank.categories);
  return {
    code, mode, bank,
    phase: 'lobby',
    players: { ...players },
    order: [...order],
    scores: Object.fromEntries(order.map((id) => [id, 0])),
    picker: null,
    used: {},
    dd: keys[Math.floor(rand() * keys.length)],
    clue: null,
    roundId: randomId(rand),
    opensAt: 0,
    locked: {},
    wager: null,
    choiceOrder: null,
    outcome: [],
    fx: null,
    brownies: {},
    final: null,
    history: [],
  };
}

export const currentClue = (s) => (s.clue ? boardOf(s)[s.clue.c].clues[s.clue.r] : null);
export const boardCleared = (s) => keysOf(boardOf(s)).every((key) => s.used[key]);

/** True once every player has picked from the choices on screen. */
export const everyonePicked = (s, picks = {}) =>
  s?.phase === 'choices' && s.order.length > 0 && s.order.every((id) => picks[id] != null);

/** Where phones drop their picks, wagers and answers for the current step. */
export function submissionKey(s) {
  if (s.phase === 'lobby' && s.poll) return `sv-${s.poll.id}`;
  if (s.phase === 'choices') return `ch-${s.roundId}`;
  if (s.phase === 'dd_wager') return `dd-${s.roundId}`;
  if (s.phase === 'final_wager') return `fw-${s.final.id}`;
  if (s.phase === 'final_answer') return `fa-${s.final.id}`;
  return null;
}

const countdown = (s, now = 0) => {
  s.phase = 'clue';
  s.opensAt = now + BUZZ_DELAY_SECONDS * 1000;
};

function addScore(s, id, delta) {
  s.scores[id] = (s.scores[id] || 0) + delta;
  s.outcome.push({ id, delta });
}

// Screens flash or celebrate from this.
const judged = (s, now, id, right) => { s.fx = stamp(s.fx, now, right ? [id] : [], right ? [] : [id]); };

// Each action returns false when it does not apply to the current step,
// which makes double taps harmless.
const actions = {
  // Sets or clears the family survey. An unchanged question keeps its answers.
  poll(s, { questions = [] }, rand) {
    if (s.phase !== 'lobby') return false;
    const before = s.poll?.questions ?? [];
    const texts = questions.map((text) => String(text).trim().slice(0, 140)).filter(Boolean);
    s.poll = texts.length ? {
      id: s.poll?.id ?? randomId(rand),
      questions: texts.map((text) => before.find((q) => q.text === text) ?? { id: randomId(rand), text }),
    } : null;
  },
  start(s, { answers }, rand) {
    if (s.phase !== 'lobby' || !s.order.length) return false;
    s.phase = 'board';
    if (s.poll) s.survey = surveyCategory(s.poll.questions, answers, s.players, s.order, rand);
    if (!s.players[s.picker]) s.picker = s.order[Math.floor(rand() * s.order.length)];
  },
  setPicker(s, { id }) {
    if (!s.players[id] || !['lobby', 'board', 'dd_wager'].includes(s.phase)) return false;
    s.picker = id;
    if (s.phase === 'dd_wager') s.roundId = randomId();
  },
  open(s, { c, r, now }, rand) {
    const key = `${c}-${r}`;
    if (s.phase !== 'board' || s.used[key] || !boardOf(s)[c]?.clues[r]) return false;
    if (!s.players[s.picker]) s.picker = s.order[0];
    s.clue = { c, r };
    s.used[key] = true;
    s.locked = {};
    s.outcome = [];
    s.wager = null;
    s.choiceOrder = null;
    s.brownies = {};
    s.roundId = randomId(rand);
    const { by } = currentClue(s);
    if (by) s.locked[by] = true; // nobody guesses their own survey answer
    if (daily(s, key)) s.phase = 'dd_wager';
    else countdown(s, now);
  },
  openBuzzers(s, _a, rand) {
    if (s.phase !== 'clue') return false;
    s.roundId = randomId(rand);
    s.phase = 'buzzing';
  },
  judge(s, { id, right, now }, rand) {
    if (!s.players[id]) return false;
    if (s.phase === 'dd_clue') {
      if (id !== s.picker) return false;
      addScore(s, id, right ? s.wager : -s.wager);
      judged(s, now, id, right);
      s.phase = 'reveal';
      return;
    }
    if (s.phase !== 'buzzing' || s.locked[id]) return false;
    const value = currentClue(s).value;
    addScore(s, id, right ? value : -value);
    judged(s, now, id, right);
    if (right) {
      s.picker = id;
      s.phase = 'reveal';
    } else {
      // Everyone else gets the clue back for a moment before buzzing again.
      s.locked[id] = true;
      s.roundId = randomId(rand);
      countdown(s, now);
    }
  },
  showChoices(s, _a, rand) {
    if (!['clue', 'buzzing'].includes(s.phase) || !currentClue(s).choices) return false;
    s.choiceOrder = shuffle([0, 1, 2, 3], rand);
    s.roundId = randomId(rand);
    s.outcome = [];
    s.phase = 'choices';
  },
  scoreChoices(s, { picks = {}, now }) {
    if (s.phase !== 'choices') return false;
    s.outcome = [];
    const { value, by } = currentClue(s);
    const half = Math.round(value / 2);
    // Whoever wrote a survey answer picks too, so as not to give it away, for nothing.
    const guessers = s.order.filter((id) => id !== by);
    for (const id of guessers) {
      if (s.choiceOrder[picks[id]] === 0) addScore(s, id, half);
    }
    const right = s.outcome.map((o) => o.id);
    const wrong = guessers.filter((id) => picks[id] != null && !right.includes(id));
    if (right.length || wrong.length) s.fx = stamp(s.fx, now, right, wrong);
    s.phase = 'reveal';
  },
  reveal(s) {
    if (!['clue', 'buzzing', 'dd_clue'].includes(s.phase)) return false;
    s.phase = 'reveal';
  },
  board(s) {
    if (s.phase !== 'reveal') return false;
    s.phase = 'board';
    s.clue = null;
    s.outcome = [];
    s.choiceOrder = null;
  },
  ddShow(s, { wager }) {
    if (s.phase !== 'dd_wager' || wager === null || wager === undefined || wager === '') return false;
    s.wager = clampWager(wager, s.scores[s.picker], s.round);
    s.phase = 'dd_clue';
  },
  // Brownie points: the host's to hand out after any question, once per player each time.
  bonus(s, { id }) {
    if (!s.players[id] || !['reveal', 'final_correct'].includes(s.phase) || s.brownies?.[id]) return false;
    addScore(s, id, s.bank.bonusPoints || 50);
    s.brownies = { ...s.brownies, [id]: true };
  },
  adjust(s, { id, delta }) {
    if (!s.players[id]) return false;
    s.scores[id] = (s.scores[id] || 0) + delta;
  },
  startDouble(s, _a, rand) {
    if (s.phase !== 'board' || s.round === 2 || !s.bank.double) return false;
    s.round = 2;
    s.used = {};
    // Two Daily Doubles this time, and whoever is furthest behind picks first.
    [s.dd, s.dd2 = null] = shuffle(keysOf(s.bank.double.categories), rand);
    s.picker = [...s.order].sort((a, b) => (s.scores[a] || 0) - (s.scores[b] || 0))[0] ?? null;
  },
  startFinal(s, _a, rand) {
    if (s.phase !== 'board') return false;
    s.final = { id: randomId(rand), wagers: {}, answers: {}, results: {}, order: [], idx: 0, shown: false, endsAt: 0 };
    s.brownies = {};
    s.phase = 'final_wager';
  },
  finalClue(s, { wagers = {}, now }) {
    if (s.phase !== 'final_wager') return false;
    for (const id of s.order) s.final.wagers[id] = clampWager(wagers[id] ?? 0, s.scores[id]);
    s.final.endsAt = now + FINAL_SECONDS * 1000;
    s.phase = 'final_answer';
  },
  lockAnswers(s, { answers = {} }) {
    if (s.phase !== 'final_answer') return false;
    for (const id of s.order) s.final.answers[id] = String(answers[id] ?? '').slice(0, 120);
    // Lowest score goes first, so the leader is revealed last.
    s.final.order = [...s.order].sort((a, b) => (s.scores[a] || 0) - (s.scores[b] || 0));
    s.final.idx = 0;
    s.final.shown = false;
    s.phase = 'final_reveal';
  },
  showEntry(s) {
    if (s.phase !== 'final_reveal' || s.final.shown) return false;
    s.final.shown = true;
  },
  judgeFinal(s, { right, now }) {
    const f = s.final;
    if (s.phase !== 'final_reveal' || !f.shown) return false;
    const id = f.order[f.idx];
    if (id in f.results) return false;
    f.results[id] = !!right;
    judged(s, now, id, right);
    const wager = f.wagers[id] || 0;
    s.scores[id] = (s.scores[id] || 0) + (right ? wager : -wager);
  },
  nextEntry(s) {
    const f = s.final;
    if (s.phase !== 'final_reveal' || !(f.order[f.idx] in f.results)) return false;
    f.idx += 1;
    f.shown = false;
    if (f.idx >= f.order.length) s.phase = 'final_correct';
  },
  finish(s) {
    if (s.phase !== 'final_correct') return false;
    s.phase = 'done';
  },
  remove(s, { id }) {
    if (!s.players[id]) return false;
    delete s.players[id];
    delete s.scores[id];
    delete s.locked[id];
    s.order = s.order.filter((x) => x !== id);
    if (s.final) {
      const at = s.final.order.indexOf(id);
      if (at >= 0) {
        s.final.order.splice(at, 1);
        if (at < s.final.idx) s.final.idx -= 1;
        else if (at === s.final.idx) s.final.shown = false;
        if (s.phase === 'final_reveal' && s.final.idx >= s.final.order.length) s.phase = 'final_correct';
      }
    }
    if (s.picker === id) s.picker = s.order[0] ?? null;
  },
};

const snapshot = ({ bank, history, ...rest }) => JSON.stringify(rest);

export function apply(state, action, rand = Math.random) {
  if (action.type === 'players') return mergePlayers(state, action.players);
  if (action.type === 'undo') return undo(state);
  const handler = actions[action.type];
  if (!handler) return state;
  const next = { ...JSON.parse(snapshot(state)), bank: state.bank, history: state.history };
  if (handler(next, action, rand) === false) return state;
  // Removing a player cannot be undone: their phone has been signed out.
  // Buzzers opening is automatic, so it is not a step anyone can undo.
  if (action.type === 'remove') next.history = [];
  else if (!['openBuzzers', 'poll'].includes(action.type)) next.history = [...state.history, snapshot(state)].slice(-HISTORY_LIMIT);
  return next;
}

function mergePlayers(state, incoming = {}) {
  const entries = Object.entries(incoming)
    .filter(([, p]) => p && p.name)
    .sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  const fresh = entries.filter(([id, p]) => state.players[id]?.name !== p.name);
  if (!fresh.length) return state;
  const next = { ...state, players: { ...state.players }, scores: { ...state.scores }, order: [...state.order] };
  for (const [id, p] of fresh) {
    next.players[id] = { name: String(p.name).slice(0, 20) };
    if (!next.order.includes(id)) {
      next.order.push(id);
      next.scores[id] = 0;
    }
  }
  return next;
}

function undo(state) {
  if (!state.history.length) return state;
  const prev = JSON.parse(state.history[state.history.length - 1]);
  // Anyone who joined since then stays in the game.
  for (const id of state.order) {
    if (!prev.players[id]) {
      prev.players[id] = state.players[id];
      prev.order.push(id);
      prev.scores[id] = state.scores[id];
    }
  }
  return { ...prev, bank: state.bank, history: state.history.slice(0, -1) };
}

/** Everything the TV and phones are allowed to know right now. */
export function publicView(s, live = {}) {
  const view = {
    code: s.code,
    mode: s.mode,
    title: s.bank.title,
    host: s.bank.host || 'the host',
    color: s.bank.color,
    phase: s.phase,
    roundId: s.roundId,
    picker: s.picker,
    players: s.order.map((id) => ({ id, name: s.players[id].name, score: s.scores[id] || 0 })),
    board: boardOf(s).map((cat, c) => ({
      name: cat.name,
      art: artRef(cat.art, c, s.round),
      clues: cat.clues.map((clue, r) => ({ value: clue.value, used: !!s.used[`${c}-${r}`] })),
    })),
    submitted: Object.keys(live.submissions || {}).filter((id) => s.players[id]),
  };

  if (s.fx) view.fx = s.fx;
  if (s.round === 2) view.round = 2;
  if (s.phase === 'lobby' && s.poll) view.poll = s.poll;

  const clue = currentClue(s);
  if (clue) {
    view.clue = {
      col: s.clue.c,
      category: boardOf(s)[s.clue.c].name,
      art: artRef(boardOf(s)[s.clue.c].art, s.clue.c, s.round),
      value: clue.value,
      daily: daily(s, `${s.clue.c}-${s.clue.r}`),
    };
    if (s.phase !== 'dd_wager') view.clue.text = clue.clue;
    if (clue.survey) view.clue.survey = clue.survey;
    if (s.phase === 'choices' || (s.phase === 'reveal' && s.choiceOrder)) {
      view.clue.choices = s.choiceOrder.map((i) => clue.choices[i]);
      if (clue.choicePrompt) view.clue.choicePrompt = clue.choicePrompt;
    }
    if (s.phase === 'reveal') {
      view.clue.answer = clue.answer;
      if (s.choiceOrder) view.clue.correct = s.choiceOrder.indexOf(0);
      view.outcome = s.outcome;
    }
    if (s.phase === 'clue' || s.phase === 'buzzing') view.locked = Object.keys(s.locked);
    if (s.phase === 'clue') view.opensAt = s.opensAt;
    if (s.phase === 'buzzing') {
      const id = live.buzz?.pid;
      if (s.players[id] && !s.locked[id]) {
        view.buzzedBy = id;
        if (live.buzz.at > 0) view.answerBy = live.buzz.at + ANSWER_SECONDS * 1000;
        // Everyone else who tapped, quickest first. It changes nothing about who answers.
        const behind = Object.entries(live.line || {})
          .filter(([other, at]) => other !== id && s.players[other] && !s.locked[other] && at > 0)
          .sort((a, b) => a[1] - b[1])
          .map(([other]) => other);
        if (behind.length) view.behind = behind;
      }
      view.outcome = s.outcome;
    }
    if (s.phase === 'dd_wager') view.wagerMax = wagerMax(s.scores[s.picker], s.round);
    if (s.phase === 'dd_clue') view.wager = s.wager;
  }

  if (s.final) {
    const f = s.final;
    const col = s.bank.categories.findIndex((cat) => cat.name === s.bank.final.category);
    const art = artRef(s.bank.categories[col]?.art, col);
    view.final = { id: f.id, category: s.bank.final.category, art };
    if (s.phase !== 'final_wager') view.final.text = s.bank.final.clue;
    if (s.phase === 'final_answer') view.final.endsAt = f.endsAt;
    if (s.phase === 'final_reveal' && f.shown) {
      const id = f.order[f.idx];
      view.final.entry = { id, answer: f.answers[id] || '', wager: f.wagers[id] || 0 };
      if (id in f.results) view.final.entry.right = f.results[id];
    }
    if (s.phase === 'final_correct' || s.phase === 'done') view.final.answer = s.bank.final.answer;
  }

  if (s.phase === 'done') {
    const best = Math.max(...view.players.map((p) => p.score));
    view.winners = view.players.filter((p) => p.score === best).map((p) => p.id);
  }
  return view;
}

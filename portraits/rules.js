// Family Portraits: "Most likely to" and "Who said it" rounds that build a
// title card for each player. No screen or network code in here.
// The host holds the full state; publicView() is all that leaves that device.
import { randomId } from '../js/game.js';
import { stamp } from '../js/effects.js';

export const LEVELS = { sweet: 'Sweet', roast: 'Playful', spicy: 'Spicy' };
export const MIN_PLAYERS = 3;
export const ANSWER_LIMIT = 120;
// Prompts the family added. Room codes have no vowels, so no game can be "BANK".
export const BANK_PATH = 'rooms/BANK/inbox';

export const newNight = (code, rand = Math.random) => ({
  game: 'portraits',
  code,
  phase: 'lobby',
  players: {},
  order: [],
  roundId: randomId(rand),
  prompt: null,
  plan: [],     // rounds still to play, next first
  used: [],     // prompts already played or swapped away
  asked: 0,
  likely: [],   // results of finished "most likely to" rounds
  quotes: [],   // answers that have been unmasked
  points: {},   // right guesses
  fooled: {},   // how many wrong guesses an author caused
  answers: {},
  queue: [],
  idx: 0,
  last: null,
});

/** Typed prompts may start with "Who is most likely to"; cards add that themselves. */
export const tidyPrompt = (kind, text) => {
  const trimmed = String(text ?? '').trim().slice(0, 140);
  if (kind !== 'likely') return trimmed;
  return trimmed.replace(/^(who(['’]s| is)\s+)?(the\s+)?(most likely\s+)?(to\s+)?/i, '').replace(/\?+$/, '').trim();
};

/** What is stored under BANK_PATH, as { "likely-roast": { id: text } }, made into a list. */
export function familyPrompts(stored) {
  return Object.entries(stored || {}).flatMap(([group, entries]) => {
    const [kind, level] = group.split('-');
    if (!['likely', 'said'].includes(kind) || !LEVELS[level]) return [];
    return Object.entries(entries || {}).flatMap(([key, value]) => {
      const text = typeof value === 'string' ? tidyPrompt(kind, value) : '';
      return text ? [{ kind, level, text, id: `${kind}:${level}:${text}`, key: `${group}/${key}` }] : [];
    });
  });
}

/** The built-in bank with the family's prompts mixed in, without repeats. */
export function withFamily(bank, family) {
  const merged = {};
  const have = new Set(Object.values(bank).flatMap((moods) => Object.values(moods).flat()).map((t) => t.toLowerCase()));
  for (const kind of ['likely', 'said']) merged[kind] = Object.fromEntries(Object.keys(LEVELS).map((level) => [level, [...(bank[kind]?.[level] || [])]]));
  for (const { kind, level, text } of family) {
    if (have.has(text.toLowerCase())) continue;
    have.add(text.toLowerCase());
    merged[kind][level].push(text);
  }
  return merged;
}

export function submissionKey(s) {
  const prefix = { likely_vote: 'v', said_write: 'a', said_guess: 'g' }[s.phase];
  return prefix ? `${prefix}-${s.roundId}` : null;
}

/** Every prompt of one kind in the chosen moods. */
const pool = (bank, kind, moods) => moods.flatMap((mood) => (bank[kind]?.[mood] || [])
  .map((text) => ({ kind, level: mood, text, id: `${kind}:${mood}:${text}` })));

/** Random order, but anything played before goes last, the longest ago first. */
const freshFirst = (list, seen, rand) => shuffle(list, rand).sort((a, b) => seen.indexOf(a.id) - seen.indexOf(b.id));

/** Up to a third of them are the family's own, if there are unplayed ones waiting. */
function pick(bank, kind, count, moods, seen, rand, ours) {
  const all = freshFirst(pool(bank, kind, moods), seen, rand);
  const own = all.filter((p) => ours.includes(p.id) && !seen.includes(p.id)).slice(0, Math.ceil(count / 3));
  return shuffle([...own, ...all.filter((p) => !own.includes(p))].slice(0, count), rand);
}

/** A night's rounds: counts per kind, with the longer "who said it" spread out. */
export function draw(bank, { likely = 0, said = 0, moods = [] }, seen = [], rand = Math.random, ours = []) {
  const plan = pick(bank, 'likely', likely, moods, seen, rand, ours);
  const guessing = pick(bank, 'said', said, moods, seen, rand, ours);
  const gap = plan.length / (guessing.length + 1);
  guessing.forEach((item, i) => plan.splice(Math.round(gap * (i + 1)) + i, 0, item));
  return plan;
}

/** Another prompt of the same kind, or null if the chosen moods have run out. */
export function another(bank, kind, moods, taken, seen = [], rand = Math.random) {
  return freshFirst(pool(bank, kind, moods).filter((p) => !taken.includes(p.id)), seen, rand)[0] ?? null;
}

function shuffle(list, rand) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const author = (s) => s.queue[s.idx];

/** Moves on to the next answer, or back to choosing a prompt. */
function advance(s, rand) {
  s.idx += 1;
  while (s.idx < s.queue.length && !s.players[author(s)]) s.idx += 1;
  if (s.idx < s.queue.length) {
    s.phase = 'said_guess';
    s.roundId = randomId(rand);
  } else {
    s.phase = 'pick';
  }
}

// Each action returns false when it does not apply, so double taps are harmless.
const actions = {
  start(s, { plan = [] }) {
    if (s.phase !== 'lobby' || s.order.length < MIN_PLAYERS || !plan.length) return false;
    s.plan = plan;
    s.phase = 'pick';
  },
  /** Trades the next round for a different prompt before anyone sees it. */
  swap(s, { item }) {
    if (s.phase !== 'pick' || !item || !s.plan.length) return false;
    s.used.push(s.plan[0].id);
    s.plan[0] = item;
  },
  extend(s, { items = [] }) {
    if (s.phase !== 'pick' || !items.length) return false;
    s.plan.push(...items);
  },
  ask(s, { kind, text, id }, rand) {
    const clean = tidyPrompt(kind, text);
    if (s.phase !== 'pick' || !['likely', 'said'].includes(kind) || !clean) return false;
    s.prompt = { kind, text: clean };
    // A prompt from the plan uses up its round; a typed one is extra.
    if (id) {
      s.used.push(id);
      s.plan = s.plan.filter((p) => p.id !== id);
    }
    s.asked += 1;
    s.roundId = randomId(rand);
    s.phase = kind === 'likely' ? 'likely_vote' : 'said_write';
  },
  tally(s, { votes = {} }) {
    if (s.phase !== 'likely_vote') return false;
    const counts = {};
    for (const voter of s.order) {
      const target = votes[voter];
      if (s.players[target]) counts[target] = (counts[target] || 0) + 1;
    }
    const top = Math.max(0, ...Object.values(counts));
    if (!top) return false;
    // One vote each is no verdict, so a title needs at least two.
    const winners = top >= 2 ? s.order.filter((id) => counts[id] === top) : [];
    s.likely.push({ text: s.prompt.text, counts, winners });
    s.phase = 'likely_result';
  },
  collect(s, { answers = {} }, rand) {
    if (s.phase !== 'said_write') return false;
    const written = s.order.filter((id) => typeof answers[id] === 'string' && answers[id].trim());
    if (written.length < 2) return false;
    s.answers = Object.fromEntries(written.map((id) => [id, answers[id].trim().slice(0, ANSWER_LIMIT)]));
    s.queue = shuffle(written, rand);
    s.idx = 0;
    s.roundId = randomId(rand);
    s.phase = 'said_guess';
  },
  unmask(s, { guesses = {}, now }) {
    if (s.phase !== 'said_guess') return false;
    const who = author(s);
    const others = s.order.filter((id) => id !== who && s.players[guesses[id]]);
    const right = others.filter((id) => guesses[id] === who);
    for (const id of right) s.points[id] = (s.points[id] || 0) + 1;
    s.fooled[who] = (s.fooled[who] || 0) + others.length - right.length;
    s.quotes.push({ id: who, prompt: s.prompt.text, text: s.answers[who] });
    s.last = { right, fooled: others.length - right.length };
    if (others.length) s.fx = stamp(s.fx, now, right, others.filter((id) => !right.includes(id)));
    s.phase = 'said_reveal';
  },
  nextAnswer(s, _a, rand) {
    if (s.phase !== 'said_reveal') return false;
    advance(s, rand);
  },
  skipAnswer(s, _a, rand) {
    if (s.phase !== 'said_guess') return false;
    advance(s, rand);
  },
  /** Ends or abandons the current round. */
  drop(s) {
    if (['lobby', 'pick', 'cards'].includes(s.phase)) return false;
    s.phase = 'pick';
  },
  finish(s) {
    if (s.phase !== 'pick' || (!s.likely.length && !s.quotes.length)) return false;
    s.phase = 'cards';
  },
  more(s) {
    if (s.phase !== 'cards') return false;
    s.phase = 'pick';
  },
  remove(s, { id }, rand) {
    if (!s.players[id]) return false;
    const wasAuthor = s.phase === 'said_guess' && author(s) === id;
    delete s.players[id];
    s.order = s.order.filter((x) => x !== id);
    if (wasAuthor) advance(s, rand);
  },
};

function mergePlayers(state, incoming = {}) {
  const fresh = Object.entries(incoming)
    .filter(([id, p]) => p?.name && state.players[id]?.name !== p.name)
    .sort((a, b) => (a[1].joinedAt || 0) - (b[1].joinedAt || 0));
  if (!fresh.length) return state;
  const next = { ...state, players: { ...state.players }, order: [...state.order] };
  for (const [id, p] of fresh) {
    next.players[id] = { name: String(p.name).slice(0, 20) };
    if (!next.order.includes(id)) next.order.push(id);
  }
  return next;
}

export function apply(state, action, rand = Math.random) {
  if (action.type === 'players') return mergePlayers(state, action.players);
  const handler = actions[action.type];
  if (!handler) return state;
  const next = JSON.parse(JSON.stringify(state));
  return handler(next, action, rand) === false ? state : next;
}

/** One card per player: the titles they earned and something they said. */
export function portraits(s) {
  const bestGuess = Math.max(0, ...s.order.map((id) => s.points[id] || 0));
  const mostFooled = Math.max(0, ...s.order.map((id) => s.fooled[id] || 0));
  const some = (tally, best) => best && s.order.filter((id) => tally[id] === best).length < s.order.length;
  const guessAward = some(s.points, bestGuess);
  const fooledAward = some(s.fooled, mostFooled);
  return s.order.map((id) => {
    const titles = s.likely.filter((r) => r.winners.includes(id)).map((r) => `Most likely to ${r.text}`);
    if (guessAward && s.points[id] === bestGuess) titles.push('Knows the family best');
    if (fooledAward && s.fooled[id] === mostFooled) titles.push('Hardest to read');
    if (!titles.length) {
      // Nobody goes home with an empty card.
      const close = s.likely.filter((r) => r.counts[id]).sort((a, b) => b.counts[id] - a.counts[id])[0];
      titles.push(close ? `Nearly the most likely to ${close.text}` : 'The family’s dark horse');
    }
    const quote = s.quotes.filter((q) => q.id === id).at(-1);
    return { id, titles, quote: quote ? { prompt: quote.prompt, text: quote.text } : null };
  });
}

/** Everything the TV and phones are allowed to know right now. */
export function publicView(s, live = {}) {
  const view = {
    game: s.game,
    code: s.code,
    phase: s.phase,
    roundId: s.roundId,
    players: s.order.map((id) => ({ id, name: s.players[id].name })),
    submitted: Object.keys(live.submissions || {}).filter((id) => s.players[id]),
    round: s.phase === 'pick' ? s.asked + 1 : s.asked,
    total: s.asked + s.plan.length,
  };
  if (s.fx) view.fx = s.fx;
  if (!['lobby', 'pick', 'cards'].includes(s.phase)) view.prompt = s.prompt;
  if (s.phase === 'likely_result') view.result = s.likely.at(-1);
  if (s.phase === 'said_guess' || s.phase === 'said_reveal') {
    view.answer = { text: s.answers[author(s)], n: s.idx + 1, of: s.queue.length };
  }
  if (s.phase === 'said_reveal') view.reveal = { author: author(s), ...s.last };
  if (s.phase === 'cards') view.cards = portraits(s);
  return view;
}

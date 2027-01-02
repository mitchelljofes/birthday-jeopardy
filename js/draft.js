// The builder's working copy of a game, and its conversion to and from the
// question-file format. A draft may be half finished; a question file may not.
import { validateBank } from './game.js';

export const DRAFT_KEY = 'bj-my-game'; // the single game kept before there was a folder
export const GAMES_KEY = 'bj-games';
export const MAX_CATEGORIES = 6;
export const MAX_CLUES = 5;

const text = (value) => String(value ?? '').trim();

export const blankClue = () => ({ clue: '', answer: '', talk: '', bonus: false, right: '', wrong: ['', '', ''], prompt: '' });
export const blankCategory = () => ({ name: '', art: '', clues: Array.from({ length: MAX_CLUES }, blankClue) });
export const blankDraft = () => ({
  title: '', host: '', color: '#ff8a1f',
  categories: [blankCategory()],
  final: { category: '', clue: '', answer: '', talk: '' },
});

/** The games this browser holds, oldest first: [{ id, draft, at, made }]. */
export function listGames(storage) {
  try {
    const from = storage ?? localStorage;
    const saved = JSON.parse(from.getItem(GAMES_KEY));
    if (saved) return saved;
    const old = JSON.parse(from.getItem(DRAFT_KEY));
    return old ? [{ id: 'first', draft: old }] : [];
  } catch {
    return [];
  }
}

/** Adds or replaces one game. Throws if the browser cannot store it. */
export function saveGame(id, draft, storage = localStorage, now = Date.now()) {
  const games = listGames(storage);
  const index = games.findIndex((game) => game.id === id);
  const entry = { id, draft, at: now, made: games[index]?.made ?? now };
  if (index < 0) games.push(entry);
  else games[index] = entry;
  storage.setItem(GAMES_KEY, JSON.stringify(games));
  return entry;
}

export function deleteGame(id, storage = localStorage) {
  storage.setItem(GAMES_KEY, JSON.stringify(listGames(storage).filter((game) => game.id !== id)));
}

const draftBoard = (categories) => categories.slice(0, MAX_CATEGORIES).map((cat) => ({
  name: cat.name,
  art: cat.art || '',
  clues: Array.from({ length: MAX_CLUES }, (_, i) => {
    const c = cat.clues[i];
    if (!c) return blankClue();
    const [right = '', ...wrong] = c.choices || [];
    return {
      clue: c.clue, answer: c.answer, talk: c.talk || '', bonus: !!c.bonus,
      right, wrong: [0, 1, 2].map((n) => wrong[n] || ''), prompt: c.choicePrompt || '',
      ...(c.picture ? { picture: c.picture, shape: c.shape } : {}),
    };
  }),
}));

export function fromBank(bank) {
  return {
    title: bank.title || '',
    host: bank.host || '',
    color: bank.color || '#ff8a1f',
    categories: draftBoard(bank.categories),
    // Only games with a Double Jeopardy round have this.
    ...(bank.double?.categories?.length ? { double: draftBoard(bank.double.categories) } : {}),
    final: { category: '', clue: '', answer: '', talk: '', ...bank.final },
  };
}

/** Reads a whole game out of an AI's reply. Returns a draft, or null. */
export function readGame(reply) {
  try {
    const bank = JSON.parse(reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1));
    if (!bank.categories.length) return null;
    const draft = fromBank(bank);
    if (!/^#[0-9a-f]{6}$/i.test(draft.color)) draft.color = blankDraft().color;
    return draft;
  } catch {
    return null;
  }
}

/** Returns { bank, problem }. Empty rows and empty categories are left out. */
export function toBank(draft) {
  const problems = [];
  const categories = bankBoard(draft.categories, 100, '', problems);
  const double = bankBoard(draft.double ?? [], 200, 'Double Jeopardy: ', problems);
  const f = draft.final;
  const bank = {
    title: text(draft.title) || 'Family Jeopardy',
    host: text(draft.host) || 'the host',
    color: draft.color,
    bonusPoints: 50,
    categories,
    ...(double.length ? { double: { categories: double } } : {}),
    final: { category: text(f.category), clue: text(f.clue), answer: text(f.answer), talk: text(f.talk) },
  };
  if (!categories.length) problems.unshift('Add at least one category with a clue.');
  if (!bank.final.category || !bank.final.clue || !bank.final.answer) problems.push('Final Jeopardy needs a category, clue and answer.');
  return { bank, problem: problems[0] || validateBank(bank) };
}

/** One board's filled-in categories, noting anything half done. */
function bankBoard(list, step, label, problems) {
  const categories = [];
  for (const [c, cat] of list.entries()) {
    const clues = [];
    for (const [i, row] of cat.clues.entries()) {
      const where = `${label}${text(cat.name) || `Category ${c + 1}`}, ${(i + 1) * step}`;
      const wrong = row.wrong.map(text);
      if (!text(row.clue) && !text(row.answer)) continue;
      if (!text(row.clue) || !text(row.answer)) problems.push(`${where} needs both a clue and an answer.`);
      const made = { value: (i + 1) * step, clue: text(row.clue), answer: text(row.answer) };
      if (text(row.talk)) made.talk = text(row.talk);
      if (row.bonus) made.bonus = true;
      if (wrong.every(Boolean)) {
        made.choices = [text(row.right) || made.answer, ...wrong];
        if (text(row.prompt)) made.choicePrompt = text(row.prompt);
      } else if (wrong.some(Boolean)) {
        problems.push(`${where} needs all three wrong options, or none.`);
      }
      if (row.picture) Object.assign(made, { picture: row.picture, shape: row.shape });
      clues.push(made);
    }
    if (!clues.length && !text(cat.name)) continue;
    if (!text(cat.name)) problems.push(`${label}Category ${c + 1} needs a name.`);
    if (!clues.length) problems.push(`${label}${text(cat.name)} has no clues yet.`);
    categories.push({ name: text(cat.name), ...(cat.art ? { art: cat.art } : {}), clues });
  }
  return categories;
}

/** Clues that have a question and answer but no multiple-choice options. */
// Double Jeopardy clues are told apart by a "d" in front of their number.
const needingOptions = (draft) => [['', draft.categories], ['d', draft.double ?? []]]
  .flatMap(([mark, list]) => list.flatMap((cat, c) => cat.clues
    .map((row, r) => ({ id: `${mark}${c}-${r}`, category: cat.name, row }))
    .filter(({ row }) => text(row.clue) && text(row.answer) && !row.wrong.every((w) => text(w)))));

/** Text to paste into an AI chat so it can write the options. */
export function optionRequest(draft) {
  const items = needingOptions(draft).map(({ id, category, row }) => ({ id, category, clue: row.clue, answer: row.answer }));
  if (!items.length) return null;
  return `Write multiple-choice options for a family Jeopardy game.
For each item give one correct option and three wrong options. Wrong options must be clearly incorrect but believable, the same kind of thing as the correct one, and friendly for people who do not know the topic well.
If the answer is open-ended (for example "any 3"), make "correct" one valid example and add a short "prompt" such as "Which of these is a ...?". Otherwise leave "prompt" empty.
Reply with only a JSON list, nothing else:
[{"id":"0-0","correct":"","wrong":["","",""],"prompt":""}]

Items:
${JSON.stringify(items, null, 1)}`;
}

/** Fills options from the AI's reply. Returns how many clues were filled. */
export function applyOptions(draft, reply) {
  let list;
  try {
    list = JSON.parse(reply.slice(reply.indexOf('['), reply.lastIndexOf(']') + 1));
  } catch {
    return 0;
  }
  if (!Array.isArray(list)) return 0;
  let filled = 0;
  for (const item of list) {
    const [, mark, c, r] = String(item?.id).match(/^(d?)(\d+)-(\d+)$/) ?? [];
    const row = (mark ? draft.double : draft.categories)?.[c]?.clues[r];
    if (!row || !text(item.correct) || !Array.isArray(item.wrong) || item.wrong.filter((w) => text(w)).length < 3) continue;
    row.right = text(item.correct);
    row.wrong = item.wrong.slice(0, 3).map(text);
    row.prompt = text(item.prompt);
    filled += 1;
  }
  return filled;
}

// Games made in the builder live on the site (in the database), so any device can
// carry on with them. The browser keeps its own copy too, for when there is no
// internet. The newest change wins.
import { GAMES_KEY, listGames } from './draft.js';

// Room codes are four consonants, so this can never collide with a game night.
export const LIBRARY = 'rooms/GAMES/inbox/g';

const isText = (value) => typeof value === 'string';
const isBoard = (list) => Array.isArray(list) && list.every((cat) => cat && isText(cat.name) && isText(cat.art)
  && Array.isArray(cat.clues) && cat.clues.every((clue) => clue && Array.isArray(clue.wrong)));

/** The game inside a saved record, or null if there isn't a usable one. */
export function readRecord(record) {
  try {
    const draft = JSON.parse(record.json);
    const usable = isText(draft.title) && isBoard(draft.categories) && (!draft.double || isBoard(draft.double)) && draft.final;
    return usable ? { draft, at: record.at || 0, made: record.made || 0 } : null;
  } catch {
    return null;
  }
}

/**
 * Settles this browser's copies against what is on the site. Returns the games
 * to keep here and the ones the site needs. A deleted game leaves a marker, so
 * one that is merely missing from the site is sent again rather than lost.
 */
export function merge(local, online, now) {
  const remote = { ...(online || {}) };
  const games = [];
  const send = [];
  for (const mine of local) {
    const record = remote[mine.id];
    delete remote[mine.id];
    const newer = record && record.at >= (mine.at || 0);
    if (newer && record.deleted) continue;
    const theirs = newer ? readRecord(record) : null;
    if (theirs) {
      games.push({ id: mine.id, ...theirs });
    } else {
      const entry = { ...mine, at: mine.at || now, made: mine.made || mine.at || now };
      games.push(entry);
      send.push(entry);
    }
  }
  const others = Object.entries(remote)
    .map(([id, record]) => ({ id, ...readRecord(record) }))
    .filter((game) => game.draft)
    .sort((a, b) => a.made - b.made);
  return { games: [...games, ...others], send };
}

export const upload = (sync, { id, draft, at, made }) => sync.set(`${LIBRARY}/${id}`, { json: JSON.stringify(draft), at, made });

export const removeOnline = (sync, id) => sync.set(`${LIBRARY}/${id}`, { deleted: true, at: sync.now() });

/** Brings this browser and the site into line. */
export function settle(sync, online, storage = localStorage) {
  const { games, send } = merge(listGames(storage), online, sync.now());
  try {
    storage.setItem(GAMES_KEY, JSON.stringify(games));
  } catch {
    // Too big for this browser; the site still has them.
  }
  for (const game of send) upload(sync, game).catch(() => {});
}

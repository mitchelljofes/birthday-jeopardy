import { MAX_CATEGORIES, applyOptions, blankCategory, blankDraft, deleteGame, fromBank, listGames, optionRequest, readGame, saveGame, toBank } from './draft.js';
import { LIBRARY, readRecord, removeOnline, settle, upload } from './library.js';
import { connect } from './sync.js';
import { randomId } from './game.js';
import { $, banner, esc, picture, theme } from './common.js';

const COLORS = [['#ff8a1f', 'Orange'], ['#ffd23f', 'Yellow'], ['#ff7aa8', 'Pink'], ['#5cc8ff', 'Sky blue'], ['#9be05c', 'Lime'], ['#c3a6ff', 'Lavender']];
const DRAWINGS = [['art/space.svg', 'Space'], ['art/dice.svg', 'Dice'], ['art/fantasy.svg', 'Fantasy'], ['art/bricks.svg', 'Bricks'], ['art/controller.svg', 'Games'], ['art/clapper.svg', 'Movies']];
const form = $('#form');

/** Gives up on anything the internet is too slow to answer. */
const within = (promise, ms = 6000) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error('timed out')), ms)),
]);

// Fetch the site's games before showing one. Without internet, carry on with
// this browser's copies; they are sent the next time it is online.
form.innerHTML = '<p role="status">Loading your games…</p>';
let sync = null;
try {
  sync = await within(connect());
  settle(sync, await within(sync.get(LIBRARY)));
} catch {
  banner('Could not reach the saved games. Changes stay on this device until you are back online.');
}

// ?game=ID edits that game, ?new starts another, and neither opens the latest.
const params = new URLSearchParams(location.search);
const saved = listGames();
const wanted = params.has('new') ? null : params.get('game') ?? saved.at(-1)?.id;
const found = saved.find((game) => game.id === wanted);
const gameId = found?.id ?? randomId();
let draft = found?.draft ?? blankDraft();
let armed = false;

let unsent = null; // the latest change not yet sent to the site
let timer;
const savedNote = (message) => { $('#saved').textContent = message; };

async function send() {
  clearTimeout(timer);
  const entry = unsent;
  if (!entry || !sync) return;
  unsent = null;
  const slow = setTimeout(() => savedNote('Not on the site yet. Check your internet.'), 6000);
  try {
    await upload(sync, entry);
    if (!unsent) savedNote('Saved to the site.');
  } catch {
    savedNote('Not saved to the site. Download the game file to be safe.');
  }
  clearTimeout(slow);
}

function save() {
  const now = sync ? sync.now() : Date.now();
  let entry = { id: gameId, draft, at: now, made: now };
  try {
    entry = saveGame(gameId, draft, localStorage, now);
  } catch {
    if (!sync) banner('This browser could not save your game. Download the game file before leaving.');
  }
  // So a refresh comes back to this game rather than starting another.
  history.replaceState(null, '', `?game=${gameId}`);
  unsent = entry;
  savedNote(sync ? 'Saving…' : 'Saved on this device only, until you are online.');
  clearTimeout(timer);
  timer = setTimeout(send, 700);
  status();
}

// Don't wait when the page is being left.
window.addEventListener('pagehide', send);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') send(); });

function status() {
  const { problem } = toBank(draft);
  $('#status').textContent = problem ? `Still to do: ${problem}` : 'Your game is ready to play.';
}

const walk = (keys) => keys.reduce((node, key) => node[key], draft);
const get = (path) => walk(path.split('.'));
function set(path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  walk(keys)[last] = value;
}

const field = (label, path, { area = false, max = 200, hint = '' } = {}) => `<label>${label}${area
  ? `<textarea data-path="${path}" maxlength="${max}" rows="2" placeholder="${esc(hint)}">${esc(get(path))}</textarea>`
  : `<input data-path="${path}" maxlength="${max}" value="${esc(get(path))}" placeholder="${esc(hint)}">`}</label>`;

// `base` is where a category sits in the draft, such as "categories.0" or "double.1".
function pictureChooser(cat, base) {
  const kind = !cat.art ? '' : cat.art.startsWith('data:') ? 'photo' : cat.art.includes('/') ? cat.art : 'emoji';
  return `<div class="art-row">
    <span class="preview">${picture(cat.art)}</span>
    <label>Picture<select data-art="${base}">
      <option value="">None</option>
      ${DRAWINGS.map(([src, label]) => `<option value="${src}" ${kind === src ? 'selected' : ''}>${label} drawing</option>`).join('')}
      <option value="emoji" ${kind === 'emoji' ? 'selected' : ''}>An emoji</option>
      <option value="photo" ${kind === 'photo' ? 'selected' : ''}>My own photo</option>
    </select></label>
    ${kind === 'emoji' ? `<label>Emoji<input data-emoji="${base}" maxlength="8" value="${esc(cat.art)}"></label>` : ''}
    <label class="upload" ${kind === 'photo' ? '' : 'hidden'}>Photo<input type="file" accept="image/*" data-photo="${base}"></label>
  </div>`;
}

function clueRow(category, r, step) {
  const base = `${category}.clues.${r}`;
  const row = get(base);
  return `<details class="clue" data-open="${base}">
    <summary><b>${(r + 1) * step}</b> <span data-title="${base}">${esc(row.clue || 'Empty')}</span></summary>
    ${field('Clue', `${base}.clue`, { area: true, max: 300 })}
    ${field('Answer', `${base}.answer`)}
    ${field('What you will talk about (only you see this)', `${base}.talk`)}
    <label class="check"><input type="checkbox" data-path="${base}.bonus" ${row.bonus ? 'checked' : ''}> Remind me to reward the most creative answer</label>
    <fieldset><legend>Multiple choice, used if nobody buzzes (optional)</legend>
      ${field('Right option', `${base}.right`, { hint: 'Leave empty to use the answer' })}
      ${[0, 1, 2].map((n) => field(`Wrong option ${n + 1}`, `${base}.wrong.${n}`)).join('')}
      ${field('Question above the options', `${base}.prompt`, { hint: 'For example: Which of these is a planet?' })}
    </fieldset>
  </details>`;
}

function categoryPanel(cat, list, c, step) {
  const base = `${list}.${c}`;
  // The first board always keeps one category; removing the last of the second drops the round.
  const removable = list === 'double' || draft.categories.length > 1;
  return `<section class="panel c${c % 6}">
    <h2>${list === 'double' ? 'Double Jeopardy category' : 'Category'} ${c + 1}</h2>
    ${field('Name', `${base}.name`, { max: 30 })}
    ${pictureChooser(cat, base)}
    ${cat.clues.map((_, r) => clueRow(base, r, step)).join('')}
    ${removable ? `<button type="button" class="btn quietly" data-remove="${base}">Remove this category</button>` : ''}
  </section>`;
}

function doubleRound() {
  const list = draft.double ?? [];
  const intro = `<section class="panel">
    <h2>Double Jeopardy (optional)</h2>
    <p>A second board, played after the first, worth 200 to 1000, with two Daily Doubles.</p>
    ${list.length ? '' : '<button type="button" class="btn" id="adddouble">Add a Double Jeopardy round</button>'}
  </section>`;
  const more = list.length && list.length < MAX_CATEGORIES
    ? '<button type="button" class="btn" id="adddouble">Add a Double Jeopardy category</button>' : '';
  return intro + list.map((cat, c) => categoryPanel(cat, 'double', c, 200)).join('') + more;
}

function render() {
  // Keep open clues open when the form is redrawn.
  const open = [...form.querySelectorAll('details[open]')].map((d) => d.dataset.open);
  theme(draft.color);
  form.innerHTML = `
    <section class="panel">
      <h2>Your game</h2>
      ${field('Game name', 'title', { max: 60, hint: "Grandma's 70th Jeopardy" })}
      ${field('Host name', 'host', { max: 20, hint: 'Who runs the game' })}
      <fieldset class="swatches"><legend>Highlight color</legend>
        ${COLORS.map(([hex, label]) => `<label style="--swatch:${hex}"><input type="radio" name="color" value="${hex}" ${draft.color === hex ? 'checked' : ''}><span>${label}</span></label>`).join('')}
      </fieldset>
    </section>
    ${draft.categories.map((cat, c) => categoryPanel(cat, 'categories', c, 100)).join('')}
    ${draft.categories.length < MAX_CATEGORIES ? '<button type="button" class="btn" id="add">Add a category</button>' : ''}
    ${doubleRound()}
    <section class="panel">
      <h2>Final Jeopardy</h2>
      ${field('Category', 'final.category', { max: 30 })}
      ${field('Clue', 'final.clue', { area: true, max: 300 })}
      ${field('Answer', 'final.answer')}
      ${field('What you will talk about', 'final.talk')}
    </section>`;
  for (const id of open) form.querySelector(`details[data-open="${id}"]`)?.setAttribute('open', '');
  status();
}

/** Shrinks a photo so it is quick to send to the TV. */
async function shrink(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 240 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.8);
}

const note = (message) => { $('#message').textContent = message; };

form.addEventListener('submit', (event) => event.preventDefault());

form.addEventListener('input', (event) => {
  const { path, emoji } = event.target.dataset;
  if (path) {
    set(path, event.target.type === 'checkbox' ? event.target.checked : event.target.value);
    const clue = path.match(/^(.+\.clues\.\d+)\.clue$/);
    if (clue) $(`[data-title="${clue[1]}"]`).textContent = event.target.value || 'Empty';
  } else if (emoji !== undefined) {
    // Slashes would be read as a file path.
    get(emoji).art = event.target.value.replaceAll('/', '') || '⭐';
    event.target.closest('.art-row').querySelector('.preview').innerHTML = picture(get(emoji).art);
  } else if (event.target.name === 'color') {
    draft.color = event.target.value;
    theme(draft.color);
  } else {
    return;
  }
  save();
});

form.addEventListener('change', async (event) => {
  const { art, photo } = event.target.dataset;
  if (art !== undefined) {
    const choice = event.target.value;
    if (choice === 'photo') {
      const row = event.target.closest('.art-row');
      row.querySelector('.upload').hidden = false;
      return row.querySelector('[data-photo]').click();
    }
    get(art).art = choice === 'emoji' ? '⭐' : choice;
  } else if (photo !== undefined && event.target.files[0]) {
    try {
      get(photo).art = await shrink(event.target.files[0]);
    } catch {
      return note('That picture could not be read. Try a JPG or PNG.');
    }
  } else {
    return;
  }
  save();
  render();
});

form.addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.id === 'add') {
    draft.categories.push(blankCategory());
  } else if (button.id === 'adddouble') {
    draft.double = [...(draft.double ?? []), blankCategory()];
  } else if (button.dataset.remove !== undefined) {
    if (button.textContent !== 'Tap again to remove it') {
      button.textContent = 'Tap again to remove it';
      return;
    }
    const [list, at] = button.dataset.remove.split('.');
    draft[list].splice(Number(at), 1);
    if (list === 'double' && !draft.double.length) delete draft.double;
    form.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'));
  } else {
    return;
  }
  save();
  render();
});

function replaceDraft(next, message) {
  form.innerHTML = '';
  draft = next;
  save();
  render();
  note(message);
}

$('#download').addEventListener('click', () => {
  const { bank, problem } = toBank(draft);
  if (problem) return note(`Not downloaded yet. ${problem}`);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(bank, null, 2)], { type: 'application/json' }));
  link.download = `${bank.title.replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'jeopardy'}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  note('Game file downloaded.');
});

$('#open').addEventListener('change', async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    const next = fromBank(JSON.parse(await file.text()));
    replaceDraft(next, 'Game file opened.');
  } catch {
    note('That file is not a game file.');
  }
});

$('#example').addEventListener('click', async () => {
  const example = fromBank(await (await fetch('test-questions.json')).json());
  if (toBank(draft).bank.categories.length && !confirm('Replace your current game with the example?')) return;
  replaceDraft(example, 'Example loaded. Change anything you like.');
});

$('#clear').addEventListener('click', (event) => {
  if (!armed) {
    armed = true;
    event.target.textContent = 'Tap again to erase your game';
    setTimeout(() => { armed = false; event.target.textContent = 'Start over'; }, 4000);
    return;
  }
  armed = false;
  event.target.textContent = 'Start over';
  replaceDraft(blankDraft(), 'Started a new, empty game.');
});

$('#delete').addEventListener('click', (event) => {
  if (event.target.textContent !== 'Tap again to delete it everywhere') {
    event.target.textContent = 'Tap again to delete it everywhere';
    setTimeout(() => { event.target.textContent = 'Delete this game'; }, 4000);
    return;
  }
  remove(event.target);
});

async function remove(button) {
  if (!sync) return note('You need to be online to delete a game.');
  clearTimeout(timer);
  unsent = null;
  stopFollowing();
  try {
    await within(removeOnline(sync, gameId));
  } catch {
    button.textContent = 'Delete this game';
    follow();
    return note('Could not delete it. Check your internet and try again.');
  }
  deleteGame(gameId);
  location.href = 'host.html#jeopardy';
}

// Fetched ahead of time: browsers only allow copying straight from a tap.
const prompt = fetch('ai-prompt.txt').then((r) => (r.ok ? r.text() : '')).catch(() => '');
let promptText = '';
prompt.then((value) => { promptText = value; });
const promptNote = (message) => { $('#promptnote').textContent = message; };

$('#copyprompt').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(promptText || await prompt);
    promptNote('Copied. Paste it into your AI chat.');
  } catch {
    promptNote('Could not copy. Open "Read the prompt" and copy it from there.');
  }
});

$('#loadgame').addEventListener('click', () => {
  const next = readGame($('#gamereply').value);
  if (!next) return promptNote('No game found. Copy the whole code block from your AI, from the first { to the last }.');
  if (toBank(draft).bank.categories.length && !confirm('Replace your current game with this one?')) return;
  replaceDraft(next, '');
  $('#gamereply').value = '';
  const { problem } = toBank(next);
  promptNote(problem ? `Loaded. Still to do: ${problem}` : 'Loaded. Check it below, then go to the host screen.');
});

$('#copy').addEventListener('click', async () => {
  const request = optionRequest(draft);
  if (!request) return note('Every clue with an answer already has options.');
  $('#request').value = request;
  try {
    await navigator.clipboard.writeText(request);
    note('Copied. Paste it into Claude or another AI chat, then paste the reply below.');
  } catch {
    $('#request').hidden = false;
    $('#request').select();
    note('Copy the text in the box, paste it into an AI chat, then paste the reply below.');
  }
});

$('#fill').addEventListener('click', () => {
  const filled = applyOptions(draft, $('#reply').value);
  if (!filled) return note('No options found. Paste the whole reply, including the [ and ] brackets.');
  $('#reply').value = '';
  save();
  render();
  note(`Filled options for ${filled} ${filled === 1 ? 'clue' : 'clues'}. Open each clue to check them.`);
});

render();

// Pick up changes made to this game on another device while it is open here.
var stopFollowing = () => {};
function follow() {
  if (!sync) return;
  stopFollowing = sync.on(`${LIBRARY}/${gameId}`, (record) => {
    const mine = listGames().find((game) => game.id === gameId);
    if (!record || !(record.at > (mine?.at ?? 0))) return;
    if (record.deleted) return note('This game was deleted on another device. Typing here brings it back.');
    const next = readRecord(record);
    if (!next) return;
    draft = next.draft;
    unsent = null;
    try { saveGame(gameId, draft, localStorage, next.at); } catch { /* the site has it */ }
    render();
    note('Updated with changes from another device.');
  });
}
follow();

// Shared storage for all screens. Two versions with the same five methods:
//   Firebase  - real game, any device anywhere.
//   Practice  - used while firebase-config.js is empty; syncs browser tabs
//               on one computer only.
import { firebaseConfig } from '../firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';

export async function connect(onProblem = () => {}) {
  if (!firebaseConfig) return practiceSync();
  const [appSdk, dbSdk] = await Promise.all([
    import(`${SDK}/firebase-app.js`),
    import(`${SDK}/firebase-database.js`),
  ]);
  const app = appSdk.initializeApp(firebaseConfig);
  return firebaseSync(dbSdk, dbSdk.getDatabase(app), onProblem);
}

export function firebaseSync(sdk, db, onProblem = () => {}) {
  let offset = 0;
  sdk.onValue(sdk.ref(db, '.info/serverTimeOffset'), (snap) => { offset = snap.val() || 0; });
  const fail = (error) => { onProblem(error); throw error; };
  return {
    practice: false,
    now: () => Date.now() + offset,
    get: (path) => sdk.get(sdk.ref(db, path)).then((snap) => snap.val(), fail),
    set: (path, value) => sdk.set(sdk.ref(db, path), value).catch(fail),
    /** Writes only if nothing is there yet. True means this caller won. */
    async claim(path, value) {
      const mine = JSON.stringify(value);
      try {
        const result = await sdk.runTransaction(
          sdk.ref(db, path),
          (current) => (current === null ? value : undefined),
          { applyLocally: false },
        );
        return result.committed && JSON.stringify(result.snapshot.val()) === mine;
      } catch (error) {
        return fail(error);
      }
    },
    on: (path, callback) => sdk.onValue(sdk.ref(db, path), (snap) => callback(snap.val()), onProblem),
  };
}

export function practiceSync(storage = window.localStorage, key = 'bj-practice-db') {
  const listeners = new Set();
  const read = () => JSON.parse(storage.getItem(key) || '{}');
  const lookup = (tree, path) => path.split('/').reduce((node, part) => node?.[part], tree) ?? null;
  const lock = (work) => (navigator.locks ? navigator.locks.request(key, work) : Promise.resolve(work()));

  function write(path, value) {
    const tree = read();
    const parts = path.split('/');
    const last = parts.pop();
    let node = tree;
    for (const part of parts) node = node[part] ??= {};
    if (value === null) delete node[last];
    else node[last] = value;
    storage.setItem(key, JSON.stringify(tree));
    notify();
  }

  function notify() {
    const tree = read();
    for (const listener of listeners) {
      const value = lookup(tree, listener.path);
      const text = JSON.stringify(value);
      if (text !== listener.seen) {
        listener.seen = text;
        listener.callback(value);
      }
    }
  }

  window.addEventListener('storage', (event) => { if (event.key === key) notify(); });

  return {
    practice: true,
    now: () => Date.now(),
    get: async (path) => lookup(read(), path),
    set: (path, value) => lock(() => write(path, value)),
    claim: (path, value) => lock(() => {
      if (lookup(read(), path) !== null) return false;
      write(path, value);
      return true;
    }),
    on(path, callback) {
      const listener = { path, callback, seen: undefined };
      listeners.add(listener);
      queueMicrotask(notify);
      return () => listeners.delete(listener);
    },
  };
}

// Keeps one plan the same on several devices, through a private file in the person's own Google Drive.
// No DOM and no storage in here, so everything can be unit tested.
import { normalize, uid } from './logic.js';

/* ---------- what is shared ----------
   Reminders, theme and screen time belong to one device. Everything else travels. */
const DEVICE = ['notify', 'notifyAsked', 'lastBackup', 'ready', 'theme'];
const LISTS = ['tasks', 'goals', 'groceries'];
export function shared(state) {
  const { screen, v, ...rest } = state;
  return { ...rest, settings: Object.fromEntries(Object.entries(state.settings).filter(([k]) => !DEVICE.includes(k))) };
}
/** Put a shared plan onto this device, keeping the device's own settings. */
export function onDevice(data, state) {
  const own = Object.fromEntries(DEVICE.map((k) => [k, state.settings[k]]));
  return normalize({ ...data, screen: state.screen, settings: { ...data.settings, ...own, ready: true } });
}

const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const flat = (x) => (Array.isArray(x) ? x.map(flat) : isObj(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, flat(x[k])])) : x);
export const same = (a, b) => JSON.stringify(flat(a)) === JSON.stringify(flat(b));

/* ---------- merging ----------
   Three versions go in: the last one both sides had in common, this device's, and the other's.
   A change made on only one side wins. An edit beats a delete, so nothing written gets lost. */
function three(base, a, b) {
  if (same(a, b)) return a;
  if (same(a, base)) return b;
  if (same(b, base)) return a;
  if (isObj(a) && isObj(b)) {
    const out = {}, was = isObj(base) ? base : {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      const x = three(was[k], a[k], b[k]);
      if (x !== undefined) out[k] = x;
    }
    return out;
  }
  return a === undefined ? b : a;
}
const byId = (xs) => Object.fromEntries((xs || []).map((x) => [x.id, x]));
const asSet = (xs) => Object.fromEntries((xs || []).map((x) => [x, true]));
const open = (d) => d && { ...d, ...Object.fromEntries(LISTS.map((k) => [k, byId(d[k])])), periods: asSet(d.periods), settings: { ...d.settings, areas: byId(d.settings.areas), hiddenAreas: asSet(d.settings.hiddenAreas) } };
const close = (d) => ({ ...d, ...Object.fromEntries(LISTS.map((k) => [k, Object.values(d[k])])), periods: Object.keys(d.periods).sort(), settings: { ...d.settings, areas: Object.values(d.settings.areas), hiddenAreas: Object.keys(d.settings.hiddenAreas) } });
/** Where both changed the very same thing, `a` wins. */
export const merge = (base, a, b) => close(three(open(base), open(a), open(b)));

/** Two devices set up separately both have "Lunch". Give twins the same id, so joining does not double them. */
export function matchTwins(mine, theirs) {
  const ids = {};
  const pair = (xs, ys, key) => {
    const free = new Map(ys.filter((y) => !xs.some((x) => x.id === y.id)).map((y) => [key(y), y.id]));
    for (const x of xs) { const k = key(x); if (free.has(k)) { ids[x.id] = free.get(k); free.delete(k); } }
  };
  const low = (s) => s.trim().toLowerCase();
  pair(mine.settings.areas, theirs.settings.areas, (a) => low(a.name));
  pair(mine.goals, theirs.goals, (g) => `${g.week} ${low(g.title)}`);
  pair(mine.tasks, theirs.tasks, (t) => (t.repeat === 'none' ? `${t.date} ${t.times} ${low(t.title)}` : `${t.repeat} ${[...t.days].sort()} ${low(t.title)}`));
  pair(mine.groceries, theirs.groceries, (g) => `${g.done} ${low(g.name)}`);
  const id = (x) => ids[x] || x, fix = (x) => ({ ...x, id: id(x.id), ...('cat' in x ? { cat: id(x.cat) } : {}), ...(x.goalId ? { goalId: id(x.goalId) } : {}) });
  return { ...mine, ...Object.fromEntries(LISTS.map((k) => [k, mine[k].map(fix)])), settings: { ...mine.settings, areas: mine.settings.areas.map(fix) } };
}

/* ---------- the file in Google Drive ---------- */
const API = 'https://www.googleapis.com/';
export function driveClient(getToken, fetchFn = (...a) => fetch(...a)) {
  const call = async (path, opt = {}, again = true) => {
    const res = await fetchFn(API + path, { ...opt, headers: { ...opt.headers, Authorization: `Bearer ${await getToken(!again)}` } });
    if (res.status === 401 && again) return call(path, opt, false); // the pass ran out: ask for a fresh one, once
    if (!res.ok) throw Object.assign(new Error(`Google Drive answered ${res.status}`), { status: res.status });
    return res;
  };
  const json = { 'Content-Type': 'application/json' };
  return {
    who: async () => (await (await call('drive/v3/about?fields=user(emailAddress,permissionId)')).json()).user,
    list: async () => (await (await call(`drive/v3/files?spaces=appDataFolder&orderBy=createdTime&fields=files(id)&q=${encodeURIComponent("name='bevy.json'")}`)).json()).files.map((f) => f.id),
    read: async (id) => JSON.parse(await (await call(`drive/v3/files/${id}?alt=media`)).text()),
    async create(doc) {
      const cut = `bevy${uid()}`;
      const part = (x) => `--${cut}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(x)}\r\n`;
      await call('upload/drive/v3/files?uploadType=multipart', { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${cut}` }, body: `${part({ name: 'bevy.json', parents: ['appDataFolder'] })}${part(doc)}--${cut}--` });
    },
    write: (id, doc) => call(`upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: json, body: JSON.stringify(doc) }),
    remove: (id) => call(`drive/v3/files/${id}`, { method: 'DELETE' }),
  };
}

/* ---------- one round of syncing ----------
   Every upload gets a number and lists the ones it was built on. If two devices upload at the same
   moment, the one that was overwritten can tell, and merges again from the last version they shared.

   store: get() -> state, put(state) -> false if it could not be saved, meta(), setMeta(m)
   choose(): asked once, when both this device and Google Drive already have a plan. 'both' | 'cloud' | 'device' | null */
export async function syncOnce({ drive, store, choose }) {
  const ids = await drive.list(), docs = [];
  for (const id of ids) docs.push(await drive.read(id));
  for (const d of docs) {
    if (d?.app !== 'bevy') throw new Error('The BEVY file in Google Drive could not be read.');
    if (d.v > 1) throw new Error('Update BEVY on this device first. Another device has a newer version.');
  }
  const plan = (d) => shared(normalize({ ...d.data, settings: { ...d.data.settings } }));
  let theirs = docs.length ? plan(docs[0]) : null;
  const seen = [...new Set(docs.flatMap((d) => d.seen || []))];
  for (const d of docs.slice(1)) theirs = merge(null, theirs, plan(d)); // two devices made a file at the same time

  let how = 'merge';
  if (theirs && !store.meta()?.rev) how = store.get().settings.ready ? await choose() : 'cloud';
  if (!how) return { cancelled: true };
  if (!theirs && !store.get().settings.ready) return { empty: true };

  // From here to put() nothing waits, so a change the person makes meanwhile cannot slip through.
  const state = store.get(), mine = shared(state), meta = store.meta() || {};
  let next = mine;
  if (theirs) {
    const common = [meta, meta.older].find((m) => m?.rev && seen.includes(m.rev))?.base;
    if (how === 'cloud') next = theirs;
    else if (how === 'both') next = merge(null, theirs, matchTwins(mine, theirs));
    else if (how === 'merge') next = merge(common || null, mine, theirs);
  }
  const full = onDevice(next, state); next = shared(full);
  const changed = !same(next, mine);
  if (changed && store.put(full) === false) throw new Error('This device could not save the plan.');
  const at = theirs ? { base: theirs, rev: docs[0].rev } : { base: null, rev: null };
  if (theirs) store.setMeta({ ...at, older: null });
  const upload = !theirs || docs.length > 1 || !same(next, theirs);
  if (upload) {
    const rev = uid(), doc = { app: 'bevy', v: 1, rev, seen: [rev, ...seen].slice(0, 200), data: next };
    if (ids.length) await drive.write(ids[0], doc); else await drive.create(doc);
    store.setMeta({ base: next, rev, older: at.rev ? at : null });
    for (const id of ids.slice(1)) await drive.remove(id);
  }
  return { changed, upload };
}

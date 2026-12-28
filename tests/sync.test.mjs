// Two pretend phones and a pretend Google Drive.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import * as S from '../js/sync.js';

const day = '2026-12-28';
const cloud = () => {
  const files = new Map(); let n = 0;
  return { files, list: async () => [...files.keys()], read: async (id) => JSON.parse(files.get(id)), create: async (d) => { files.set(`f${++n}`, JSON.stringify(d)); }, write: async (id, d) => { files.set(id, JSON.stringify(d)); }, remove: async (id) => { files.delete(id); } };
};
const phone = (drive, ready = true, pick = 'both') => {
  const p = { state: L.emptyState(), m: null, asked: 0 };
  p.state.settings.ready = ready;
  p.store = { get: () => p.state, put: (s) => { p.state = s; }, meta: () => p.m, setMeta: (m) => { p.m = JSON.parse(JSON.stringify(m)); } };
  p.sync = (d = drive) => S.syncOnce({ drive: d, store: p.store, choose: async () => { p.asked++; return pick; } });
  p.add = (title, x = {}) => { const t = L.newTask({ title, date: day, ...x }); p.state.tasks.push(t); return t.id; };
  p.find = (title) => p.state.tasks.find((t) => t.title === title);
  p.titles = () => p.state.tasks.map((t) => t.title).sort();
  return p;
};
const pair = async () => { const d = cloud(), a = phone(d), b = phone(d, false); a.add('Lunch', { repeat: 'daily', times: ['13:00'] }); a.add('Rent'); await a.sync(); await b.sync(); return { d, a, b }; };

test('a new device picks up the whole plan without being asked', async () => {
  const { a, b } = await pair();
  assert.deepEqual(b.titles(), ['Lunch', 'Rent']); assert.equal(b.asked, 0); assert.ok(b.state.settings.ready);
  assert.deepEqual(await b.sync(), { changed: false, upload: false });
  assert.deepEqual(await a.sync(), { changed: false, upload: false });
});
test('changes on both devices are all kept, and deletes travel', async () => {
  const { a, b } = await pair();
  a.add('Gym'); b.add('Call Mum'); b.find('Lunch').done[`${day}#0`] = true; a.find('Lunch').times = ['12:30'];
  b.state.tasks = b.state.tasks.filter((t) => t.title !== 'Rent'); a.state.periods = [day]; b.state.periods = ['2026-12-01'];
  await a.sync(); await b.sync(); await a.sync();
  for (const p of [a, b]) {
    assert.deepEqual(p.titles(), ['Call Mum', 'Gym', 'Lunch']); assert.deepEqual(p.state.periods, ['2026-12-01', day]);
    assert.deepEqual(p.find('Lunch').times, ['12:30']); assert.ok(p.find('Lunch').done[`${day}#0`]);
  }
});
test('unticking a task travels too', async () => {
  const { a, b } = await pair(), k = `${day}#0`;
  a.find('Rent').done[k] = true; await a.sync(); await b.sync(); assert.ok(b.find('Rent').done[k]);
  delete b.find('Rent').done[k]; await b.sync(); await a.sync(); assert.ok(!a.find('Rent').done[k]);
});
test('an edit beats a delete', async () => {
  const { a, b } = await pair();
  a.state.tasks = a.state.tasks.filter((t) => t.title !== 'Rent'); b.find('Rent').note = 'ask about the deposit';
  await a.sync(); await b.sync(); await a.sync();
  assert.equal(a.find('Rent').note, 'ask about the deposit');
});
test('two uploads at the same moment lose nothing', async () => {
  const { d, a, b } = await pair();
  a.add('From A'); b.add('From B'); a.state.tasks = a.state.tasks.filter((t) => t.title !== 'Rent');
  // Both read before either writes
  let waiting = 0, go; const gate = new Promise((r) => { go = r; });
  const slow = { ...d, write: async (...x) => { if (++waiting === 2) go(); await gate; return d.write(...x); } };
  await Promise.all([a.sync(slow), b.sync(slow)]);
  for (let i = 0; i < 2; i++) { await a.sync(); await b.sync(); }
  for (const p of [a, b]) assert.deepEqual(p.titles(), ['From A', 'From B', 'Lunch']);
});
test('two devices that make a file at once end up with one', async () => {
  const d = cloud(), a = phone(d), b = phone(d); a.add('A'); b.add('B');
  const none = { ...d, list: async () => [] };
  await Promise.all([a.sync(none), b.sync(none)]); assert.equal(d.files.size, 2);
  for (let i = 0; i < 2; i++) { await a.sync(); await b.sync(); }
  assert.equal(d.files.size, 1); assert.deepEqual(a.titles(), ['A', 'B']); assert.deepEqual(b.titles(), ['A', 'B']);
});
test('joining two plans does not double the routines', async () => {
  const d = cloud(), a = phone(d), b = phone(d);
  for (const p of [a, b]) { p.add('Lunch', { repeat: 'daily', times: ['13:00'] }); const id = L.addArea(p.state.settings, { name: 'Garden' }); p.add(p === a ? 'Dig' : 'Water beds', { cat: id }); }
  await a.sync(); await b.sync(); await a.sync();
  assert.equal(b.asked, 1);
  for (const p of [a, b]) { assert.deepEqual(p.titles(), ['Dig', 'Lunch', 'Water beds']); assert.equal(p.state.settings.areas.length, 1); assert.equal(p.find('Dig').cat, p.find('Water beds').cat); }
});
test('the other choices: use the plan in Drive, use this one, or stop', async () => {
  for (const [pick, want] of [['cloud', ['A']], ['device', ['B']], [null, ['B']]]) {
    const d = cloud(), a = phone(d), b = phone(d, true, pick); a.add('A'); b.add('B'); await a.sync(); await b.sync(); await a.sync();
    assert.deepEqual(b.titles(), want); assert.deepEqual(a.titles(), pick === 'device' ? ['B'] : ['A']);
  }
});
test('a change made while syncing is kept', async () => {
  const { d, a, b } = await pair(); b.add('B'); await b.sync(); a.add('A');
  await a.sync({ ...d, write: async (...x) => { a.add('Typed meanwhile'); return d.write(...x); } });
  await a.sync(); await b.sync(); assert.deepEqual(b.titles(), ['A', 'B', 'Lunch', 'Rent', 'Typed meanwhile']);
});
test('a failed upload is safe to repeat', async () => {
  const { d, a, b } = await pair(); a.add('A'); b.add('B'); await b.sync();
  await assert.rejects(a.sync({ ...d, write: async () => { throw new Error('offline'); } }));
  await a.sync(); await b.sync(); assert.deepEqual(a.titles(), b.titles()); assert.equal(a.titles().length, 4);
});
test('reminders, theme and screen time stay on their own device', async () => {
  const { d, a, b } = await pair();
  a.state.settings.theme = 'dark'; a.state.settings.notify = true; a.state.screen[day] = 99; a.state.settings.name = 'Asha'; await a.sync(); await b.sync();
  assert.equal(b.state.settings.name, 'Asha'); assert.equal(b.state.settings.theme, 'auto'); assert.equal(b.state.settings.notify, false); assert.deepEqual(b.state.screen, {});
  assert.ok(![...d.files.values()].join().includes('"screen"'));
});
test('a damaged or newer file is never overwritten', async () => {
  const { d, a } = await pair(); const id = [...d.files.keys()][0];
  for (const bad of ['{"app":"bevy","v":2,"data":{}}', '{"x":1}', '{"app":"bevy","v":1,"rev":"z","seen":[],"data":{}}']) { d.files.set(id, bad); a.add('X'); await assert.rejects(a.sync()); assert.equal(d.files.get(id), bad); }
});
test('an expired pass is renewed once', async () => {
  const asked = []; let n = 0;
  const c = S.driveClient(async (fresh) => { asked.push(fresh); return 't'; }, async (u, o) => { assert.equal(o.headers.Authorization, 'Bearer t'); return n++ ? { ok: true, status: 200, json: async () => ({ files: [{ id: 'q' }] }) } : { ok: false, status: 401 }; });
  assert.deepEqual(await c.list(), ['q']); assert.deepEqual(asked, [false, true]);
});

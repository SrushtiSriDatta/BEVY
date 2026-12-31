import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';
import * as F from '../js/life.js';

const S = { ...L.DEFAULT_SETTINGS, areas: [] }, T = '2026-12-28';
const read = (day, off = '', month = '') => F.readLife({ day, off, month }, S);
const d = (b) => (b.days.length === 7 ? 'all' : b.days.join(''));
const show = (r) => r.blocks.map((b) => `${b.guess ? '~' : ''}${b.times[0] || 'any'} ${b.dur} ${d(b)} ${b.title}`);

test('a CS student, told in full sentences', () => {
  const r = read("I'm a CS student. I wake up at 6:30 and I have to go to college from 9 to 4. After coming from college I need to do my assignments and learn Python, DSA and AI. I sleep at 11.",
    'I do household work like washing, cooking and spend time with family. I need to bring the groceries.', 'Learn Python, DSA and gen AI, and build one project');
  assert.deepEqual([r.wake, r.bed, r.kind], ['06:30', '23:00', 'split']);
  const week = show(r).filter((x) => / 12345 /.test(x)), end = r.blocks.filter((b) => d(b) === '60').map((b) => b.title);
  assert.deepEqual(week, ['09:00 420 12345 College', '~16:00 90 12345 Assignments', '~17:30 60 12345 Learn Python, DSA, AI']);
  assert.deepEqual(end, ['Washing', 'Cooking', 'Spend time with family', 'Bring the groceries']);
  assert.deepEqual(r.aims.map((a) => [a.title, a.linked]), [['Learn Python', true], ['Learn DSA', true], ['Learn Gen AI', true], ['Build one project', false]]);
});
test('a working professional: travel both ways, and a slip between am and pm', () => {
  const r = read('I wake up at 7. I work from 9 a.m. to 6 a.m. and going by bus, train or metro. I cook dinner at 8 and sleep by 11:30', 'Watch movies, upskill, build one project and edit videos for my page', 'post 3 reels a week');
  assert.deepEqual(show(r).filter((x) => / 12345 /.test(x)), ['~08:15 45 12345 Travel by bus', '09:00 540 12345 Work', '~18:00 45 12345 Travel home by bus', '20:00 45 12345 Cook dinner']);
  assert.equal(r.blocks.filter((b) => d(b) === '60').length, 4); assert.deepEqual(r.aims.map((a) => [a.title, a.per]), [['Post 3 reels', 3]]);
});
test('an international student: some days only, a part-time job, late nights', () => {
  const r = read('Classes 10 am to 1 pm. Part-time job on Monday, Wednesday and Friday from 5 to 10pm. I cook lunch at 2. Call my parents at 9 pm. Sleep at 1', 'Laundry and groceries on Saturday. Sunday church at 9 and rest', 'apply for internships twice a week');
  const x = show(r); assert.equal(r.bed, '01:00');
  for (const want of ['10:00 180 12345 Classes', '17:00 300 135 Part-time job', '14:00 45 12345 Cook lunch', '21:00 60 12345 Call my parents', '09:00 30 0 Church']) assert.ok(x.includes(want), `${want} in ${x.join(' | ')}`);
  assert.ok(r.blocks.some((b) => b.title === 'Groceries' && d(b).includes('6'))); assert.equal(r.aims[0].per, 2);
});
test('spoken without any full stops, and weekends that only leave something out', () => {
  const r = read('in the morning I wake up at seven then I go to college from nine to four after coming home I do my assignments and learn python then dinner at eight and I sleep at eleven', 'same but no college');
  assert.deepEqual(show(r), ['09:00 420 12345 College', '~16:00 90 all Assignments', '~17:30 60 all Learn python', '20:00 45 all Dinner']);
});
test('nights are for work, and every day is the same', () => {
  const r = read('I sleep from 6 am to 2 pm. Work from 8 pm to 4 am. Gym at 5 pm', 'Same as every day');
  assert.deepEqual([r.wake, r.bed, r.kind, show(r)], ['14:00', '06:00', 'same', ['17:00 45 all Gym', '20:00 480 all Work']]);
});
test('days that keep changing get no times they did not ask for', () => {
  const r = read('My days keep changing. I practise guitar, go for a walk and write');
  assert.equal(r.kind, 'change'); assert.deepEqual(show(r), ['any 60 all Practise guitar', 'any 45 all Walk', 'any 45 all Write']);
});
test('nothing said means nothing filled in, and odd text never breaks it', () => {
  assert.deepEqual([read('').blocks, read('').aims, read('').knowsWake], [[], [], false]);
  for (const x of ['...', ',,, and and', 'at 25 from 99 to 3', '⟦0⟧ ⟦9⟧', '<b>hi</b>', '9 to 5', 'सुबह योग\nकॉलेज 9 से 4', 'I '.repeat(900), 'sleep', 'no', 'gym '.repeat(500)]) {
    const r = read(x, x, x);
    for (const b of r.blocks) { assert.ok(b.title.length <= 120 && !/⟦/.test(b.title) && b.dur >= 5 && b.dur <= 720 && b.days.length, x); assert.ok(b.times.every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)), x); }
  }
});
test('guessed times never land on top of the times someone gave', () => {
  const r = read('Up at 6. College 8 to 3. Tuition 4 to 6. Gym, homework, dinner at 8, read, sleep at 10:30', '', 'learn java, learn guitar, write a blog, save money');
  for (const day of L.ALL_DAYS) {
    const on = r.blocks.filter((b) => b.times.length && b.days.includes(day)).map((b) => [L.toMin(b.times[0]), L.toMin(b.times[0]) + b.dur, b.title]).sort((a, b) => a[0] - b[0]);
    on.slice(1).forEach((x, i) => assert.ok(x[0] >= on[i][1], `${on[i][2]} and ${x[2]}`));
  }
});
test('a 30-day goal counts its own sessions and anything with its name', () => {
  const st = L.emptyState(), aim = F.newAim({ id: 'g', title: 'Learn Python', cat: 'skill', per: 3 }, T);
  assert.equal(aim.target, 13); st.aims.push(aim);
  st.tasks.push(L.newTask({ title: 'Evening practice', date: T, repeat: 'daily', dur: 45, goalId: 'g', done: { [`${T}#0`]: true, '2026-12-20#0': true } }), L.newTask({ title: 'Learn Python, DSA, AI', date: T, dur: 60, done: { [`${T}#0`]: true } }), L.newTask({ title: 'Feed the pythons', date: T, done: { [`${T}#0`]: true } }));
  const p = F.aimProgress(st, aim, T); assert.deepEqual([p.done, p.min, p.end, p.left, p.next.date], [2, 105, '2027-01-26', 30, '2026-12-29']);
  assert.equal(F.aimProgress(st, aim, '2027-01-27').over, true); assert.ok(!F.fitsAim('Anything', 'Learn'));
});
test('what was done today, and the week, add up', () => {
  const st = L.emptyState(); st.settings.ready = true;
  st.tasks.push(L.newTask({ title: 'Water', cat: 'health', date: T, repeat: 'daily', times: ['08:00', '10:00'], dur: 5, done: { [`${T}#0`]: true, [`${T}#1`]: true } }), L.newTask({ title: 'Study', cat: 'study', date: T, dur: 60, done: { [`${T}#0`]: true } }), L.newTask({ title: 'Not yet', date: T }));
  assert.deepEqual(L.doneOn(st, T), { items: [{ title: 'Study', cat: 'study', n: 1 }, { title: 'Water', cat: 'health', n: 2 }].sort((a, b) => L.doneOn(st, T).items.findIndex((x) => x.title === a.title) - L.doneOn(st, T).items.findIndex((x) => x.title === b.title)), n: 3, min: 60 });
  const w = L.weekRecap(st, T, T); assert.deepEqual([w.days.length, w.tasks, w.habits, w.active], [7, 1, 2, 1]);
});
test('leaving, working and coming home are one job with travel on both sides', () => {
  const day = (x) => read(x).blocks.map((b) => `${b.times[0]} ${b.dur} ${b.title}`);
  assert.deepEqual(day('I wake up at 6 am, leave to work at 7:30, work from 9 to 6, back to home at 7 pm, sleep at 11:30 pm'), ['07:30 90 Travel to work', '09:00 540 Work', '18:00 60 Travel home']);
  assert.deepEqual(day('i wake up at six then i leave home at seven thirty i reach office at nine work till six and i come back home at seven and sleep at eleven'), ['07:30 90 Travel to work', '09:00 540 Work', '18:00 60 Travel home']);
  assert.deepEqual(day('Wake at 7, catch the college bus at 8, college 9 to 4, sleep at 11'), ['08:00 60 Travel to college', '09:00 420 College', '16:00 60 Travel home']);
  assert.deepEqual(day('wake up 6, office is 10 to 7, it takes 90 minutes to reach office, sleep 11'), ['08:30 90 Travel to office', '10:00 540 Office', '19:00 90 Travel home']);
  assert.deepEqual(day('night shift 10 pm to 6 am, leave home at 9 pm, reach home at 7 am, sleep from 8 am to 3 pm').sort(), ['06:00 60 Travel home', '21:00 60 Travel to night shift', '22:00 480 Night shift']);
  assert.deepEqual(day('Up at 7. Work from home 9 to 6. Sleep at 11'), ['09:00 540 Work from home']);
  assert.ok(!day('Up at 7, office 10 to 6, gym at 7, home at 8:30, sleep 11').some((x) => /Travel/.test(x)));
});
test('travel is asked for once, makes room, and is never something to tick', () => {
  const r = read('Up at 7. College 9 to 4. Assignments. Sleep at 11'), set = { ...S, wake: r.wake, bed: r.bed }, b = F.travelAsk(r.blocks, [1]);
  assert.equal(b.title, 'College');
  const next = F.giveTravel(r.blocks, b, 60, set); assert.equal(F.travelAsk(next, [1]), null);
  assert.equal(next.find((x) => x.title === 'Assignments').times[0], '17:00');
  assert.equal(F.giveTravel(r.blocks, b, 150, set), null); // before waking up
  assert.equal(F.travelAsk(r.blocks.map((x) => (x === b ? { ...b, trip: 'none' } : x)), [1]), null);
  const s = L.emptyState(); Object.assign(s.settings, { wake: '07:00', bed: '23:00' }); L.applyDay(s, next, T);
  assert.deepEqual(L.normalize(JSON.parse(JSON.stringify(s))).tasks.map((t) => t.trip || ''), s.tasks.map((t) => t.trip || ''));
  const st = L.dayStatus(s, new Date(2026, 11, 28, 22, 0)); assert.equal(st.total, 2); assert.equal(st.missed.length, 2);
  for (const t of s.tasks) if (!t.trip) t.done[`${T}#0`] = true;
  assert.ok(L.dayDone(s, T)); assert.equal(L.dayHours(s, T, new Date(2026, 11, 28, 22, 0)).way, 120);
  assert.match(L.upcoming(s, new Date(2026, 11, 29, 6, 0), 1)[0].body, /Time to go. You are there by/);
  const w = L.weekRecap(s, T, '2026-12-30'); // Wednesday: two days are over, one of them done
  assert.deepEqual(w.plan.map((x) => [x.title, x.done, x.due]).sort(), [['Assignments', 1, 2], ['College', 1, 2]]); assert.equal(w.travel, 240);
});

test('the chosen colours are kept, and an unknown one falls back to Sunrise', () => {
  const look = (v) => L.normalize({ ...L.emptyState(), settings: { ...L.DEFAULT_SETTINGS, look: v } }).settings.look;
  assert.equal(look('ocean'), 'ocean'); assert.equal(look('nope'), 'sunrise'); assert.equal(look(undefined), 'sunrise');
});

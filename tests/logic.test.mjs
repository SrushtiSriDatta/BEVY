// Run with: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../js/logic.js';

const S = { ...L.DEFAULT_SETTINGS };
const NOW = new Date(2026, 11, 25, 10, 0); // Friday 25 Dec 2026, 10:00
const T = '2026-12-25';
const q = (s, now = NOW, set = S) => L.parseQuick(s, set, now);
const mk = (tasks = [], extra = {}) => ({ ...L.emptyState(), tasks: tasks.map(L.newTask), ...extra });

test('quick add: date, time, category', () => {
  const t = q('buy milk tomorrow 6pm');
  assert.deepEqual([t.title, t.date, t.times, t.cat], ['Buy milk', '2026-12-26', ['18:00'], 'home']);
  assert.deepEqual([q('meeting on monday at 11:30').date, q('meeting on monday at 11:30').times], ['2026-12-28', ['11:30']]);
  assert.equal(q('submit report 5 jan').date, '2027-01-05');
  assert.equal(q('exam march 5 9am').date, '2027-03-05');
  assert.deepEqual(q('exam march 5 9am').times, ['09:00']);
  assert.deepEqual(q('call mom at 5').times, ['17:00']);
});
test('quick add: repeats and durations', () => {
  const t = q('study DSA daily 7am for 45m');
  assert.deepEqual([t.title, t.repeat, t.times, t.dur, t.cat], ['Study DSA', 'daily', ['07:00'], 45, 'study']);
  const w = q('gym every mon, wed and fri 6:30pm for 1 hour');
  assert.deepEqual([w.title, w.days, w.times, w.dur], ['Gym', [1, 3, 5], ['18:30'], 60]);
  assert.deepEqual(q('standup weekdays 10am').days, [1, 2, 3, 4, 5]);
  assert.equal(q('course 1h 30m').dur, 90);
  const m = q('take medicine daily 9am, 2pm and 9pm');
  assert.deepEqual([m.title, m.times], ['Take medicine', ['09:00', '14:00', '21:00']]);
});
test('quick add: water every 2 hours spreads over the waking day', () => {
  const t = q('drink water every 2 hours');
  assert.deepEqual([t.title, t.repeat, t.times[0], t.times.at(-1), t.times.length, t.dur], ['Drink water', 'daily', '06:30', '20:30', 8, 5]);
});
test('quick add: a time already gone means tomorrow; ordinary words survive', () => {
  assert.equal(q('call bank 8am').date, '2026-12-26');
  assert.equal(q('call bank 11am').date, T);
  assert.equal(q('read chapter 5').title, 'Read chapter 5');
  assert.deepEqual(q('read chapter 5').times, []);
  assert.equal(q('plan birthday !').star, true);
  assert.equal(q('fix bike #home').cat, 'home');
  assert.equal(q('tomorrow').title, 'Tomorrow');
});
test('repeat rules, skips and end dates', () => {
  const t = L.newTask({ title: 'x', date: T, repeat: 'weekly', days: [1, 5], until: '2027-01-05' });
  assert.equal(L.occursOn(t, T), true);
  assert.equal(L.occursOn(t, '2026-12-26'), false);
  assert.equal(L.occursOn(t, '2026-12-21'), false);
  assert.equal(L.occursOn(t, '2027-01-08'), false);
  t.skip['2026-12-28'] = true;
  assert.equal(L.occursOn(t, '2026-12-28'), false);
});
test('moving a repeating occurrence leaves the routine alone', () => {
  const s = mk([{ title: 'Job', date: T, repeat: 'weekly', days: [5], times: ['17:00'] }]);
  L.moveOccurrence(s, s.tasks[0].id, T, 0, '2026-12-26');
  assert.equal(L.occurrences(s, T).length, 0);
  assert.equal(L.occurrences(s, '2026-12-26')[0].time, '17:00');
  assert.equal(L.occurrences(s, '2027-01-01').length, 1);
});
test('moving one slot of a multi-time task keeps the others ticked correctly', () => {
  const s = mk([{ title: 'Pills', date: T, times: ['08:00', '12:00', '20:00'], done: { [`${T}#0`]: true, [`${T}#2`]: true } }]);
  L.moveOccurrence(s, s.tasks[0].id, T, 1, '2026-12-26');
  assert.deepEqual(L.occurrences(s, T).map((o) => [o.time, o.done]), [['08:00', true], ['20:00', true]]);
  assert.equal(L.occurrences(s, '2026-12-26')[0].time, '12:00');
});
test('bedtime after midnight belongs to the same day', () => {
  const owl = { ...S, wake: '09:00', bed: '01:00' };
  assert.deepEqual(L.clock(owl, new Date(2026, 11, 26, 0, 30)), { date: T, min: 1470 });
  assert.equal(L.clock(owl, new Date(2026, 11, 26, 2, 30)).date, '2026-12-26');
  const s = { ...mk([{ title: 'late', date: T, times: ['00:15'] }, { title: 'early', date: T, times: ['10:00'] }]), settings: owl };
  assert.deepEqual(L.occurrences(s, T).map((o) => o.task.title), ['early', 'late']);
  assert.match(L.buildIcs(s, NOW).text, /DTSTART:20261226T001500/);
  assert.equal(L.sleepTarget(owl), 480);
});
test('current, next and missed', () => {
  const s = mk([
    { title: 'A', date: T, times: ['08:00'], dur: 60 }, { title: 'B', date: T, times: ['09:30'], dur: 60 },
    { title: 'Water', date: T, times: ['08:30'], dur: 5 }, { title: 'C', date: T, times: ['12:00'] },
  ]);
  const d = L.dayStatus(s, NOW);
  assert.deepEqual([d.current.task.title, d.next.task.title, d.missed.map((o) => o.task.title)], ['B', 'C', ['A']]);
});
test('free slot search avoids busy blocks and bedtime', () => {
  const s = mk([{ title: 'A', date: T, times: ['10:00'], dur: 90 }, { title: 'B', date: T, times: ['12:00'], dur: 60 }]);
  assert.equal(L.findSlot(s, T, 30, 600), '11:30');
  assert.equal(L.findSlot(s, T, 60, 600), '13:00');
  assert.equal(L.findSlot(s, T, 60, 1330), null);
});
test('mentor: overload names something movable, and less sleep lowers capacity', () => {
  const s = mk([
    { title: 'Work', cat: 'work', date: T, times: ['11:00'], dur: 360 },
    { title: 'Deep clean', cat: 'home', date: T, times: ['17:00'], dur: 120 },
  ], { sleep: { [T]: { bed: '02:00', wake: '06:30', q: 1 } } });
  const m = L.mentor(s, NOW).find((x) => x.id === 'overload');
  assert.match(m.text, /6 h is realistic/);
  assert.equal(m.actions[0].ids, `${s.tasks[1].id}|0`);
  s.sleep = {};
  assert.equal(L.mentor(s, NOW).some((x) => x.id === 'overload'), false);
});
test('mentor: clash offers a slot that really is free', () => {
  const s = mk([{ title: 'A', date: T, times: ['11:00'], dur: 60 }, { title: 'B', date: T, times: ['11:30'], dur: 60 }], { sleep: { [T]: { bed: '22:30', wake: '06:30', q: 3 } } });
  const a = L.mentor(s, NOW).find((x) => x.id === 'clash').actions[0];
  assert.equal(a.time, '12:00');
  s.tasks[1].moved[a.key] = a.time;
  assert.equal(L.clashes(L.occurrences(s, T)).length, 0);
});
test('mentor: after bedtime it only tells you to sleep', () => {
  const m = L.mentor(mk([{ title: 'old', date: '2026-12-20' }]), new Date(2026, 11, 25, 23, 0));
  assert.deepEqual(m.map((x) => x.id), ['night']);
});
test('goal progress and shortfall', () => {
  const s = mk([], { goals: [{ id: 'g', title: 'DSA', cat: 'study', week: '2026-12-21', target: 3 }] });
  s.tasks.push(L.newTask({ title: 'DSA', goalId: 'g', date: '2026-12-22', times: ['09:00'], done: { '2026-12-22#0': true } }));
  s.tasks.push(L.newTask({ title: 'DSA', goalId: 'g', date: '2026-12-24', times: ['09:00'] }));
  const p = L.goalProgress(s, s.goals[0], T);
  assert.deepEqual([p.done, p.target, p.upcoming, p.short], [1, 3, 0, 2]);
});
test('streak survives an unfinished today and days off', () => {
  const t = L.newTask({ title: 'x', date: '2026-12-14', repeat: 'weekly', days: [1, 2, 3, 4, 5] });
  for (const d of ['21', '22', '23', '24', '18']) t.done[`2026-12-${d}#0`] = true;
  const r = L.routineStats(mk(), t, T);
  assert.equal(r.streak, 5);
  assert.equal(r.days.length, 14);
  assert.equal(r.days.at(-1).date, T);
  assert.equal(new Set(r.days.map((d) => d.date)).size, 14);
});
test('cycle estimates learn from history and report lateness', () => {
  const s = mk([], { periods: ['2026-10-01', '2026-10-31', '2026-11-30'] });
  s.settings.cycleOn = true;
  const c = L.cycleInfo(s, T);
  assert.deepEqual([c.len, c.day, c.next, c.inDays], [30, 26, '2026-12-30', 5]);
  assert.equal(L.cycleInfo(s, '2027-01-02').late, 3);
  assert.equal(L.periodOn(s, '2026-12-01'), 'logged');
  assert.equal(L.periodOn(s, '2026-12-31'), 'expected');
  assert.equal(L.periodOn(s, '2026-12-20'), null);
  s.settings.cycleOn = false;
  assert.equal(L.cycleInfo(s, T), null);
});
test('sleep length crosses midnight', () => {
  assert.equal(L.sleepMinutes({ bed: '23:15', wake: '06:45' }), 450);
  assert.equal(L.sleepMinutes({ bed: '01:00', wake: '08:00' }), 420);
});
test('calendar file: repeats, exceptions, escaping, line length, no cycle data', () => {
  const s = mk([
    { title: 'Water, cold; fresh', date: '2026-12-01', repeat: 'daily', times: ['08:00', '10:00'], dur: 5, skip: { '2026-12-27': true }, moved: { '2026-12-26#1': '11:00' } },
    { title: 'पानी '.repeat(20), date: T, times: ['20:00'] }, { title: 'old', date: '2026-12-01', times: ['08:00'] },
  ], { periods: ['2026-12-20'] });
  const { text, count } = L.buildIcs(s, NOW);
  assert.equal(count, 4);
  assert.match(text, /SUMMARY:Water\\, cold\\; fresh/);
  assert.match(text, /DTSTART:20261225T080000/);
  assert.match(text, /EXDATE:20261227T100000/);
  assert.match(text, /EXDATE:20261226T100000/);
  assert.match(text, /DTSTART:20261226T110000/);
  assert.doesNotMatch(text, /period|cycle/i);
  assert.ok(text.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
});
test('backup round trip, and hostile or broken files are cleaned or refused', () => {
  const s = mk([{ title: 'A', date: T, times: ['10:00'], done: { [`${T}#0`]: true } }], { periods: [T] });
  assert.deepEqual(L.normalize(JSON.parse(JSON.stringify(s))), s);
  assert.throws(() => L.normalize({ hello: 1 }));
  assert.throws(() => L.normalize(null));
  const bad = L.normalize({ settings: { wake: '99:99', bed: 5 }, tasks: [{ id: '"><img>', title: 'x', date: T, cat: 'nope', times: ['25:00', '10:00'] }, { title: 'no date' }] });
  assert.equal(bad.tasks.length, 1);
  assert.match(bad.tasks[0].id, /^[\w-]+$/);
  assert.deepEqual([bad.tasks[0].cat, bad.tasks[0].times, bad.settings.wake], ['personal', ['10:00'], '06:30']);
});
test('visual map groups by area, folds repeats and goal sessions together', () => {
  const s = mk([
    { title: 'Water', cat: 'health', date: T, repeat: 'daily', times: ['08:00', '10:00'], dur: 5, done: { [`${T}#0`]: true } },
    { title: 'DSA', cat: 'personal', goalId: 'g', date: T, dur: 60, done: { [`${T}#0`]: true } },
    { title: 'DSA', cat: 'study', goalId: 'g', date: '2026-12-26', dur: 60 },
  ], { goals: [{ id: 'g', title: 'DSA', cat: 'study', week: '2026-12-21', target: 2 }] });
  const m = L.lifeMap(s, [T, '2026-12-26']);
  assert.deepEqual(m.branches.map((b) => [b.cat, b.items.length, b.done, b.total, b.min]), [['study', 1, 1, 2, 120], ['health', 1, 1, 4, 20]]);
  assert.deepEqual([m.done, m.total, m.empty.length], [2, 6, 7]);
  assert.equal(L.lifeMap(mk(), [T]).branches.length, 0);
});
test('water times are the ones the user picks', () => {
  assert.deepEqual(L.spread('12:00', '20:00', 120), ['12:00', '14:00', '16:00', '18:00', '20:00']);
  assert.deepEqual(L.spread('22:00', '01:00', 60), ['22:00', '23:00', '00:00', '01:00']);
  assert.equal(L.spread('00:00', '23:59', 1).length, 24);
  const t = L.newTask({ title: 'Water', date: '2026-12-01', repeat: 'daily', times: ['08:00', '12:00', '14:00'], done: { [`${T}#1`]: true, [`${T}#0`]: true, '2026-12-24#2': true } });
  L.setTimes(t, ['12:00', '14:00'], T);
  assert.deepEqual(t.done, { [`${T}#0`]: true, '2026-12-24#2': true });
});
test('reminders fire once, on time, and only when wanted', () => {
  const s = mk([
    { title: 'Water', date: T, times: ['12:00', '14:00'], dur: 5 }, { title: 'Quiet', date: T, times: ['12:00'], remind: false },
    { title: 'Done', date: T, times: ['12:00'], done: { [`${T}#0`]: true } },
  ]);
  const at = (min) => ({ date: T, min });
  const names = (a, b) => L.dueBetween(s, a, b).map((o) => `${o.task.title} ${o.time}`);
  assert.deepEqual(names(at(719), at(720)), ['Water 12:00']);
  assert.deepEqual(names(at(720), at(721)), []);
  assert.deepEqual(names(at(600), at(800)), []); // computer was asleep: too late to nag
  assert.equal((L.buildIcs(s, NOW).text.match(/BEGIN:VALARM/g) || []).length, 2);
});
test('phone alarms: future only, right moment after midnight, capped', () => {
  const s = mk([
    { title: 'Water', date: T, repeat: 'daily', times: ['09:00', '12:00'], dur: 5, done: { '2026-12-26#0': true } },
    { title: 'Quiet', date: T, times: ['13:00'], remind: false }, { title: 'Late', date: T, times: ['00:15'] },
  ]);
  Object.assign(s.settings, { wake: '09:00', bed: '01:00' });
  const u = L.upcoming(s, NOW, 2);
  assert.deepEqual(u.map((x) => [x.title, x.at.getDate(), x.at.getHours(), x.at.getMinutes()]), [['Water', 25, 12, 0], ['Late', 26, 0, 15], ['Water', 26, 12, 0]]);
  assert.equal(L.upcoming(s, NOW, 14, 5).length, 5);
});

test('people can add, rename and remove their own areas without limit', () => {
  const s = mk([]), st = s.settings;
  const garden = L.addArea(st, { name: 'Garden', focus: true });
  assert.equal(L.addArea(st, { name: ' garden ' }), garden);
  for (let i = 0; i < 60; i++) L.addArea(st, { name: `Area ${i}` });
  assert.equal(L.areasOf(st).length, 70);
  const parse = (x) => L.parseQuick(x, st, new Date(2026, 11, 25, 9)).cat;
  assert.equal(parse('Water the garden 6pm'), garden);
  assert.equal(parse('Buy pots #garden'), garden);
  assert.equal(parse('Gardenia show 6pm'), 'personal');
  L.addArea(st, { name: 'C++ (hard)' });
  assert.equal(L.areaName(st, parse('Practise C++ (hard) 6pm')), 'C++ (hard)');
  assert.equal(L.areaName(st, parse('\u0938\u0902\u0917\u0940\u0924 #C++')), 'Personal');
  s.tasks.push(L.newTask({ title: 'Dig', cat: garden, date: T, times: ['10:00'], dur: 60 }));
  assert.equal(L.loadOf(L.occurrences(s, T)), 60);
  assert.equal(L.lifeMap(s, [T]).branches[0].cat, garden);
  const back = L.normalize(JSON.parse(JSON.stringify(s)));
  assert.deepEqual([back.tasks[0].cat, back.settings.areas.length], [garden, 62]);
  L.removeArea(s, garden); L.removeArea(s, 'potd'); L.removeArea(s, 'personal');
  assert.equal(s.tasks[0].cat, 'personal');
  assert.deepEqual(st.hiddenAreas, ['potd']);
  assert.ok(!L.lifeMap(s, [T]).empty.includes('potd'));
  assert.equal(L.addArea(st, { name: 'POTD' }), 'potd');
  assert.deepEqual(st.hiddenAreas, []);
  const bad = L.normalize({ settings: { areas: [{ id: 'x}body{', name: 'A', tint: 'url(x)' }, { name: '' }, null], hiddenAreas: ['personal', 'zz'] }, tasks: [] }).settings;
  assert.match(bad.areas[0].id, /^\w+$/); assert.equal(bad.areas[0].tint, 'personal'); assert.deepEqual([bad.areas.length, bad.hiddenAreas], [1, []]);
});

test('screen time: limit, average, phone data and advice', () => {
  const s = mk([{ title: 'Read', date: T, times: ['18:00'] }], { sleep: { [T]: { bed: '22:30', wake: '06:30', q: 2 } } });
  const at = (h) => new Date(2026, 11, 25, h);
  assert.equal(L.screenSummary(s, T).min, null);
  assert.ok(!L.mentor(s, at(15)).some((m) => m.id === 'screen'));
  assert.equal(L.mergeScreen(s, [{ date: '2026-12-24', minutes: 120 }, { date: T, minutes: 250 }], T), true);
  assert.equal(L.mergeScreen(s, [{ date: '2026-12-24', minutes: 40 }, { date: T, minutes: 250 }], T), false);
  const x = L.screenSummary(s, T);
  assert.deepEqual([x.min, x.over, x.avg, x.days.length], [250, 70, 120, 7]);
  assert.match(L.mentor(s, at(15)).find((m) => m.id === 'screen').text, /4 h 10 min of screen time today, 1 h 10 min over your limit.*6:00 PM/);
  const n = L.normalize({ settings: { screenLimit: 5 }, tasks: [], screen: { [T]: 5000, bad: 3, '2026-12-24': 'x' } });
  assert.deepEqual([n.settings.screenLimit, n.screen], [30, { [T]: 1440 }]);
  assert.deepEqual(L.normalize({ settings: {}, tasks: [] }).screen, {});
});

test('one-tap tasks learn from the person and skip what is already planned', () => {
  const st = L.emptyState(), day = '2026-12-28';
  st.settings.hiddenAreas = Object.keys(L.CATS).filter((c) => !['personal', 'home'].includes(c));
  const add = (title, date) => st.tasks.push(L.newTask({ title, cat: 'home', date, dur: 15 }));
  add('Water plants', '2026-12-20'); add('Water plants', '2026-12-24'); add('Wash the dishes', day);
  const picks = L.quickPicks(st, day);
  assert.equal(picks[0].title, 'Water plants'); assert.equal(picks[0].dur, 15);
  assert.ok(!picks.some((p) => p.title === 'Wash the dishes'));
  assert.ok(picks.every((p) => ['home', 'personal'].includes(p.cat)));
});

test('month recap counts only what was ticked in that month', () => {
  const k = (d, i = 0) => [`${d}#${i}`, true], from = (...xs) => Object.fromEntries(xs);
  const st = mk([
    { title: 'Study', cat: 'study', repeat: 'daily', date: '2026-11-28', times: ['18:00'], dur: 60, done: from(k('2026-11-30'), k('2026-12-01'), k('2026-12-02'), k('2026-12-03'), k('2026-12-05')) },
    { title: 'Drink water', cat: 'health', repeat: 'daily', date: '2026-12-01', times: ['08:00', '10:00', '12:00'], dur: 5, done: from(k('2026-12-01'), k('2026-12-01', 1), k('2026-12-02')) },
    { title: 'Rent', cat: 'home', date: '2026-12-03', dur: 30, done: from(k('2026-12-03')) }, { title: 'Not done', date: '2026-12-04' },
  ], { reviews: { '2026-12-02': { mood: 3, win: 'Finished arrays' }, '2026-11-02': { mood: 3, win: 'Old' } }, sleep: { '2026-12-01': { bed: '22:00', wake: '06:00', q: 2 } } });
  const r = L.monthRecap(st, '2026-12', '2026-12-28');
  assert.deepEqual([r.tasks, r.habits, r.min, r.active, r.soFar, r.days.length, r.over], [5, 3, 270, 4, 28, 31, false]);
  assert.deepEqual(r.areas, [{ cat: 'study', min: 240 }, { cat: 'home', min: 30 }]);
  assert.deepEqual([r.routine.title, r.routine.kept, r.routine.best], ['Study', 4, 3]);
  assert.deepEqual([r.best.date, r.best.n], ['2026-12-01', 3]);
  assert.deepEqual(r.wins.map((w) => w.text), ['Finished arrays']); assert.equal(r.sleep, null);
  assert.equal(L.monthRecap(st, '2026-11', '2026-12-28').tasks, 1);
  assert.ok(L.monthRecap(st, '2026-12', '2026-12-31').over);
});
test('the recap is offered at the end of a month and the week after', () => {
  assert.deepEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-07', '2027-01-08', '2028-02-29'].map(L.recapDue), [null, '2026-12', '2026-12', '2026-12', null, '2028-02']);
  const st = mk(); let a = L.recapAlarm(st, new Date(2026, 11, 28, 9));
  assert.equal(+a.at, +new Date(2026, 11, 31, 21, 30)); assert.match(a.title, /December/);
  a = L.recapAlarm(st, new Date(2026, 11, 31, 22)); assert.equal(+a.at, +new Date(2027, 0, 31, 21, 30));
  st.settings.bed = '01:00'; assert.equal(+L.recapAlarm(st, new Date(2027, 0, 1, 0, 30)).at, +new Date(2027, 0, 31, 24, 0));
});
test('deleting a routine keeps what was done, and stops it from today', () => {
  const st = mk([{ title: 'Study', repeat: 'daily', date: '2026-12-01', dur: 60, done: { '2026-12-28#0': true, '2026-12-02#0': true } }, { title: 'New', repeat: 'daily', date: '2026-12-28' }]);
  for (const t of [...st.tasks]) L.removeTask(st, t.id, '2026-12-28');
  assert.deepEqual(st.tasks.map((t) => t.title), ['Study']); assert.deepEqual(L.occurrences(st, '2026-12-28'), []);
  assert.equal(L.monthRecap(st, '2026-12', '2026-12-28').tasks, 2);
});

test('year review adds up its months', () => {
  const st = mk([{ title: 'Study', cat: 'study', repeat: 'daily', date: '2026-01-01', dur: 60, done: Object.fromEntries(['2025-12-31', '2026-01-01', '2026-03-05', '2026-03-06', '2026-12-31'].map((d) => [`${d}#0`, true])) }]);
  const r = L.yearRecap(st, '2026', '2026-12-31');
  assert.deepEqual([r.tasks, r.active, r.days.length, r.over], [4, 4, 365, true]);
  assert.deepEqual(r.months.map((m) => m.n), [1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1]); assert.equal(r.top.month, '2026-03');
  assert.equal(L.yearRecap(st, '2028', '2028-06-01').days.length, 366);
});
test('improvement compares the same number of days, and knows less screen time is better', () => {
  const done = (...ds) => Object.fromEntries(ds.map((d) => [`${d}#0`, true]));
  const st = mk([{ title: 'Study', repeat: 'daily', date: '2026-11-01', dur: 60, done: done('2026-11-02', '2026-11-20', '2026-11-21', '2026-12-01', '2026-12-02') }]);
  for (const d of ['01', '02', '03']) { st.screen[`2026-11-${d}`] = 300; st.screen[`2026-12-${d}`] = 200; }
  const by = (x) => Object.fromEntries(x.items.map((i) => [i.id, [i.now, i.was, i.better]]));
  const early = L.improvement(st, '2026-12', '2026-12-10');
  assert.ok(early.partial); assert.deepEqual(by(early), { tasks: [2, 1, true], days: [2, 1, true], screen: [200, 300, true] });
  const full = L.improvement(st, '2026-12', '2026-12-31'); assert.ok(!full.partial); assert.deepEqual(by(full).tasks, [2, 3, false]);
  assert.equal(L.improvement(st, '2026-11', '2026-12-31'), null);
  assert.ok(L.improvement(mk([{ title: 'A', dur: 60, repeat: 'daily', date: '2026-02-01', done: done('2026-02-28', '2026-03-01') }]), '2026-03', '2026-03-30'));
});

test('a messy list splits into separate things', () => {
  assert.deepEqual(L.splitList('- assignment due Friday\n2) laundry\n\nLaundry\ncall mom, learn Python'), ['assignment due Friday', 'laundry', 'call mom', 'learn Python']);
  assert.deepEqual(L.splitList('I have to do my assignment and laundry and call mom'), ['assignment', 'laundry', 'call mom']);
  assert.deepEqual(L.splitList('research and write the report'), ['research and write the report']);
  assert.deepEqual(L.splitList('gym every mon, wed and fri 7am, pay rent, and I need to buy milk.'), ['gym every mon, wed and fri 7am', 'pay rent', 'buy milk']);
  assert.deepEqual(L.splitList(' , \n - '), []);
});
test('list items get a sensible deadline and length', () => {
  const it = (s) => { const x = L.listItem(s, S, NOW); return [x.title, x.due, x.dur, !!x.fixed]; };
  assert.deepEqual(it('assignment due monday'), ['Assignment', '2026-12-28', 60, false]);
  assert.deepEqual(it('call mom'), ['Call mom', null, 10, false]);
  assert.deepEqual(it('clean room this weekend'), ['Clean room', '2026-12-31', 30, false]);
  assert.deepEqual(it('learn python someday'), ['Learn python', null, 30, false]);
  assert.deepEqual(it('read for 45 min today'), ['Read', T, 45, false]);
  assert.deepEqual(it('dentist tomorrow 4pm'), ['Dentist', '2026-12-26', 30, true]);
});
test('the plan puts deadlines first, keeps to free time and never overlaps', () => {
  const st = mk([{ title: 'Work', cat: 'work', date: T, repeat: 'daily', times: ['11:00'], dur: 420 }]);
  const items = ['learn python', 'report due today for 1 hour', 'project due monday for 4 hours', 'call mom', 'dentist today 7pm', 'laundry this week'].map((x) => L.listItem(x, S, NOW));
  const p = L.planList(st, items, NOW), by = Object.fromEntries(p.rows.map((r) => [r.item.title, r]));
  assert.equal(p.free, 50 + 60 + 150); // 10:10-11, 18-19, 19:30-22
  assert.deepEqual(Object.fromEntries(p.rows.map((r) => [r.item.title, r.group])), { Dentist: 'set', Report: 'today', Project: 'today', Laundry: 'today', 'Call mom': 'today', 'Learn python': 'wait' });
  assert.equal(by.Report.slots[0].time, '18:00'); assert.ok(by.Report.first);
  assert.equal(by.Project.slots.length, 4); assert.ok(by.Project.slots.every((s) => s.time && s.date <= '2026-12-28')); assert.equal(new Set(by.Project.slots.map((s) => s.date)).size, 4);
  const out = L.planResult(p); assert.deepEqual(out.later.map((x) => x.title), ['Learn python']);
  const all = { ...st, tasks: [...st.tasks, ...out.tasks] };
  for (let d = T; d <= '2027-01-02'; d = L.addDays(d, 1)) assert.deepEqual(L.clashes(L.occurrences(all, d)), []);
  assert.ok(out.tasks.some((t) => t.title === 'Project (part 1 of 4)' && t.dur === 60)); assert.equal(out.tasks.filter((t) => t.star).length, 1);
});
test('a day that is too full says so, and moving an item is respected', () => {
  const st = mk([{ title: 'Work', cat: 'work', date: T, times: ['10:00'], dur: 690 }]);
  const a = L.listItem('essay due today', S, NOW), p = L.planList(st, [a], NOW);
  assert.ok(p.rows[0].tight); assert.deepEqual(p.rows[0].slots, [{ date: T, time: null, dur: 60 }]);
  const w = L.planList(st, [{ ...a, move: 'week' }], NOW).rows[0]; assert.equal(w.group, 'week'); assert.equal(w.slots[0].date, '2026-12-26');
  assert.equal(L.planList(st, [{ ...a, move: 'wait' }], NOW).rows[0].group, 'wait');
  const many = Array.from({ length: 6 }, (_, i) => ({ ...L.listItem(`task ${'abcdef'[i]} this week`, S, NOW) }));
  assert.equal(L.planList(mk(), many, NOW).rows.filter((r) => r.group === 'today').length, 3);
  const late = L.planList(mk(), [L.listItem('laundry this week', S, NOW)], new Date(2026, 11, 25, 22, 0)); assert.equal(late.free, 0); assert.equal(late.rows[0].group, 'week');
});
test('waiting items, goals and the story survive a save, and damaged ones are cleaned', () => {
  const n = L.normalize({ ...L.emptyState(), settings: { ...S }, later: [{ id: 'a', title: 'Learn', cat: 'nope', dur: 'x' }, { title: '' }, null] });
  assert.deepEqual(n.later, [{ id: 'a', title: 'Learn', cat: 'personal', dur: 30 }]);
  const m = L.normalize({ tasks: [], settings: { story: { day: 'Up at 7', off: 5 } }, aims: [{ id: 'g', title: 'Learn', cat: 'skill', start: T, target: 13 }, { title: 'no start' }] });
  assert.deepEqual([m.settings.story, m.aims, m.later], [{ day: 'Up at 7', off: '5', month: '' }, [{ id: 'g', title: 'Learn', cat: 'skill', start: T, target: 13, reached: null }], []]);
});

test('the 24 hours of a day add up', () => {
  const st = mk([{ title: 'Study', cat: 'study', date: T, times: ['07:00'], dur: 90, done: { [`${T}#0`]: true } }, { title: 'Missed', date: T, times: ['08:30'], dur: 30 }, { title: 'Later', date: T, times: ['15:00'], dur: 60 }]);
  const h = L.dayHours(st, T, NOW);
  assert.deepEqual([h.sleep, h.logged, h.areas, h.left, h.open], [480, false, [{ cat: 'study', min: 90 }], 60, 810]);
  assert.equal(h.sleep + h.doneMin + h.left + h.open, 1440);
  assert.equal(L.dayHours({ ...st, sleep: { [T]: { bed: '01:00', wake: '06:00', q: 1 } } }, T, NOW).sleep, 300);
});
test('the evening message uses the real day and stays kind', () => {
  const d = (n, t, x = {}) => ({ title: n, date: T, times: [t], dur: 30, done: { [`${T}#0`]: true }, ...x });
  const full = L.cheer(mk([d('Study', '07:00'), d('Call mom', '20:00')]), T);
  assert.equal(full.title, 'You did everything today!'); assert.match(full.body, /2 things today, from “Study” to “Call mom”/);
  assert.match(L.cheer(mk([d('Study', '07:00', { done: {} })]), T).body, /that is okay/);
  const hard = L.cheer(mk([d('Study', '07:00'), d('A', '08:00', { done: {} }), d('B', '09:00', { done: {} })]), T).body;
  assert.match(hard, /You finished “Study”/); assert.doesNotMatch(hard, /110|100|stronger|further/);
  const y = L.cheer(mk([d('Old', '07:00', { date: '2026-12-24', done: { '2026-12-24#0': true } }), d('A', '07:00'), d('B', '08:00'), d('C', '09:00', { done: {} })]), T); assert.equal(y.title, 'Better than yesterday!');
});
test('the evening message is set for tonight and tomorrow, but gives way to the recap', () => {
  const st = mk(), days = (now) => L.cheerAlarms(st, now).map((a) => [a.at.getDate(), a.at.getHours(), a.at.getMinutes()]);
  assert.deepEqual(days(NOW), [[25, 21, 30], [26, 21, 30]]);
  assert.deepEqual(days(new Date(2026, 11, 25, 22, 0)), [[26, 21, 30]]);
  assert.deepEqual(days(new Date(2026, 11, 30, 9)), [[30, 21, 30]]);
  st.settings.cheer = false; assert.deepEqual(L.cheerAlarms(st, NOW), []);
  const owl = mk([], { settings: { ...S, wake: '09:00', bed: '01:00' } }); assert.equal(+L.cheerAlarms(owl, NOW)[0].at, +new Date(2026, 11, 26, 0, 0));
});

test('finishing the last task of the day is celebrated once, by name', () => {
  const st = mk([{ title: 'Study', cat: 'study', date: T, times: ['07:00'], dur: 60 }, { title: 'Cook dinner', cat: 'food', date: T, times: ['19:00'], dur: 30 }, { title: 'Drink water', cat: 'health', date: T, times: ['08:00', '20:00'], dur: 5 }]);
  st.settings.name = 'Asha'; const [study, cook] = st.tasks, tick = (t) => { t.done[`${T}#0`] = true; return L.winNow(st, t, T); };
  assert.equal(tick(study), null);
  const w = tick(cook); assert.match(w.body, /^You finished “Cook dinner”, your last task today\. That makes 2 done, congrats, Asha! /);
  assert.equal(L.winNow(st, cook, T), null); // once a day
  assert.deepEqual(L.normalize(JSON.parse(JSON.stringify(st))).settings.win, { date: T, title: 'Cook dinner', cat: 'food' });
  assert.deepEqual(L.cheerAlarms(st, NOW).map((a) => a.at.getDate()), [26]); // no second message tonight
  delete cook.done[`${T}#0`]; assert.equal(L.cheerAlarms(st, NOW).length, 2);
  st.settings.win = null; st.settings.cheer = false; assert.equal(tick(cook), null);
});
test('happy messages change from day to day and work for areas people add', () => {
  const st = mk(), w = (cat, date) => L.winText(st, { date, title: 'X', cat }).title;
  for (const cat of [...Object.keys(L.CATS), 'aGarden']) for (let i = 0, d = '2026-12-25'; i < 14; i++, d = L.addDays(d, 1)) assert.notEqual(w(cat, d), w(cat, L.addDays(d, 1)));
  assert.equal(L.dayDone(st, T), false);
});

test('a newer version is noticed, anything else is not', () => {
  assert.equal(L.newerVersion('14', 'v1.0.15'), '1.0.15'); assert.equal(L.newerVersion('9', 'v1.0.14'), '1.0.14');
  for (const [b, t] of [['15', 'v1.0.15'], ['16', 'v1.0.15'], ['14', undefined], ['14', 'latest'], [undefined, 'v1.0.15'], ['0', 'v1.0.15']]) assert.equal(L.newerVersion(b, t), null);
});

test('someone can build any kind of day, and see its open time and overlaps', () => {
  const B = (title, times, dur, days = L.ALL_DAYS) => ({ id: null, title, cat: 'personal', times, dur, days });
  const owl = { ...S, wake: '14:00', bed: '02:00' };
  const v = L.dayRows([B('Work', ['16:00'], 480), B('Call', ['23:30'], 60), B('Read', [], 30), B('Gym', ['14:30'], 30, [6])], owl, L.ALL_DAYS);
  assert.deepEqual(v.rows.map((r) => (r.gap ? `open ${r.gap}` : r.block.title)), ['open 30', 'Gym', 'open 60', 'Work', 'Call', 'open 90']);
  assert.deepEqual([v.rows[3].hit, v.rows[4].hit, v.rows[1].hit], ['Call', 'Work', null]); assert.deepEqual(v.loose.map((b) => b.title), ['Read']);
  assert.deepEqual([v.filled, v.awake], [540, 720]);
  assert.deepEqual(L.dayRows([B('Class', ['09:00'], 60, [1, 2, 3, 4, 5]), B('Fun', ['09:00'], 60, [6, 0])], S, [6, 0]).rows.filter((r) => r.block).map((r) => [r.block.title, r.hit]), [['Fun', null]]);
});
test('saving a rebuilt day keeps the history and starts changes today', () => {
  const st = mk([{ title: 'Study', cat: 'study', date: '2026-12-01', repeat: 'daily', times: ['14:00'], dur: 60, done: { '2026-12-10#0': true, [`${T}#0`]: true } }, { title: 'Old', date: '2026-12-01', repeat: 'daily', times: ['10:00'], done: { '2026-12-10#0': true } }, { title: 'Walk', date: '2026-12-01', repeat: 'weekly', days: [1, 3], times: ['18:00'] }, { title: 'Once', date: T }]);
  const blocks = L.dayBlocks(st, T); assert.deepEqual(blocks.map((b) => b.title), ['Study', 'Old', 'Walk']); assert.deepEqual(blocks[2].days, [1, 3]);
  const before = L.occurrences(st, '2026-12-10').filter((o) => o.done).length;
  const next = [{ ...blocks[0], times: ['20:00'], days: [1, 2, 3, 4, 5] }, { ...blocks[2], title: 'Long walk' }, { id: null, title: 'Sing', cat: 'personal', times: [], dur: 20, days: L.ALL_DAYS }];
  assert.deepEqual(L.applyDay(st, next, T).map((t) => t.title), ['Study', 'Sing']);
  assert.equal(L.occurrences(st, '2026-12-10').filter((o) => o.done).length, before);
  assert.deepEqual(L.occurrences(st, T).map((o) => [o.task.title, o.time, o.done]), [['Study', '20:00', true], ['Once', null, false], ['Sing', null, false]]);
  assert.deepEqual(L.dayBlocks(st, T).map((b) => b.title), ['Long walk', 'Study', 'Sing']);
  assert.equal(L.applyDay(st, L.dayBlocks(st, T), T).length, 0); // saving without changes does nothing
});
test('an old groceries list is kept as something to plan, and old tasks move to Household', () => {
  const raw = { settings: {}, tasks: [{ title: 'Buy groceries', cat: 'grocery', date: T }], groceries: [{ id: 'a', name: 'Rice' }, { id: 'b', name: 'Milk', done: true }, { id: 'c', name: 'Tea' }] };
  const n = L.normalize(raw); assert.deepEqual([n.tasks[0].cat, n.later, n.groceries], ['home', [{ id: 'buy0', title: 'Buy Rice, Tea', cat: 'home', dur: 30 }], undefined]);
  assert.deepEqual(L.normalize(n).later, n.later);
  const many = L.normalize({ settings: {}, tasks: [], groceries: Array.from({ length: 30 }, (_, i) => ({ name: `Item number ${i}` })) }).later;
  assert.ok(many.length > 1 && many.every((x) => x.title.length <= 120)); assert.ok(many.map((x) => x.title).join().includes('Item number 29'));
});

test('weekdays and weekends stay separate while editing and join when they match', () => {
  const b = (days, x = {}) => ({ id: null, title: 'Study', cat: 'study', times: ['16:00'], dur: 60, days, ...x }), wk = [1, 2, 3, 4, 5], we = [6, 0];
  assert.deepEqual(L.joinBlocks([b(wk, { id: 'a' }), b(we)]), [b(L.ALL_DAYS, { id: 'a' })]);
  assert.equal(L.joinBlocks([b(wk), b(we, { times: ['10:00'] })]).length, 2);
  assert.deepEqual(L.dropDays([b(L.ALL_DAYS), b(we)], 0, we).map((x) => x.days), [wk, we]);
  assert.deepEqual(L.dropDays([b(wk), b(we)], 1, we).map((x) => x.days), [wk]);
});

test('a to-do can be ticked, put back, or given a day, and counts once done', () => {
  const st = mk([], { later: [{ id: 'a', title: 'Passport', cat: 'personal', dur: 30 }, { id: 'b', title: 'Shelf', cat: 'home', dur: 45 }] });
  const t = L.tickTodo(st, 'a', T); assert.deepEqual([st.later.length, L.doneOn(st, T).n, L.doneTodos(L.normalize(st), T).length, L.weekRecap(st, L.mondayOf(T), T).tasks], [1, 1, 1, 1]);
  assert.equal(L.doneTodos(st, L.addDays(T, 7)).length, 0);
  assert.deepEqual([L.doneOn(st, T).min, L.weekRecap(st, L.mondayOf(T), T).min], [0, 0]); // no time is claimed that nobody gave
  L.untickTodo(st, t.id); assert.deepEqual([st.tasks.length, st.later.map((x) => x.title)], [0, ['Shelf', 'Passport']]);
  L.planTodo(st, 'b', L.addDays(T, 1), '18:00'); assert.deepEqual([st.later.length, st.tasks[0].date, st.tasks[0].times, st.tasks[0].dur, st.tasks[0].todo], [1, L.addDays(T, 1), ['18:00'], 45, undefined]);
  assert.equal(L.tickTodo(st, 'gone', T), null);
});

test('important dates count down, run over several days and come back every year', () => {
  const D = (x) => ({ id: 'e', title: 'Exams', kind: 'exam', yearly: false, to: x.from, ...x });
  const ex = D({ from: '2027-01-05', to: '2027-01-15' }), txt = (d, x = ex) => { const n = L.nextDate(x, d); return n && L.dateText(n); };
  assert.deepEqual(['2026-12-28', '2027-01-04', '2027-01-05', '2027-01-15', '2027-01-16'].map((d) => txt(d)), ['8 days to go', 'Tomorrow', 'Day 1 of 11', 'Last day', null]);
  const st = mk([], { dates: [ex, D({ id: 'b', title: 'Mum', kind: 'birthday', from: '1970-01-06', yearly: true })] });
  assert.deepEqual(L.datesOn(st, '2027-01-06').map((x) => x.title), ['Exams', 'Mum']); assert.equal(L.datesOn(st, '2027-01-04').length, 0);
  const trip = D({ from: '2025-12-30', to: '2026-01-02', yearly: true }); assert.deepEqual([txt('2027-01-01', trip), txt('2027-01-03', trip)], ['Day 3 of 4', '361 days to go']);
  assert.equal(L.nextDate(D({ from: '2024-02-29', yearly: true }), '2027-01-01').from, '2027-02-28');
  const al = L.dateAlarms(st, new Date(2026, 11, 28, 9)); assert.deepEqual(al.map((a) => [a.title, a.at.getDate(), a.at.getHours()]), [['Exams: starts tomorrow', 4, 20], ['Mum: tomorrow', 5, 20]]);
  assert.equal(L.dateAlarms(st, new Date(2027, 0, 4, 21)).length, 1);
  assert.deepEqual(L.normalize(st).dates, st.dates); assert.deepEqual(L.normalize({ settings: {}, tasks: [], dates: [{ title: 'x', from: '2027-01-05', to: '2020-01-01', kind: 'constructor' }, { title: 'y' }] }).dates.map((x) => [x.to, x.kind]), [['2027-01-05', 'due']]);
  const ics = L.buildIcs(st, new Date(2026, 11, 28, 9)).text; assert.match(ics, /DTSTART;VALUE=DATE:20270105\r\nDTEND;VALUE=DATE:20270116/); assert.match(ics, /RRULE:FREQ=YEARLY/);
});

test('exams pause only what was chosen, keep streaks, and give study time that ends by itself', () => {
  const st = mk([{ title: 'College', date: '2026-12-01', repeat: 'daily', times: ['09:00'], dur: 300 }, { title: 'Gym', date: '2026-12-01', repeat: 'daily', times: ['18:00'], dur: 45 }, { title: 'Dentist', date: '2027-01-06', times: ['10:00'] }]);
  const [col, gym] = st.tasks, ex = { id: 'e', title: 'Exams', kind: 'exam', from: '2027-01-05', to: '2027-01-07', yearly: false, pause: [col.id] }; st.dates.push(ex);
  const on = (d) => L.occurrences(st, d).map((o) => o.task.title);
  assert.deepEqual([on('2027-01-04'), on('2027-01-06'), on('2027-01-08')], [['College', 'Gym'], ['Dentist', 'Gym'], ['College', 'Gym']]);
  for (const d of ['2027-01-03', '2027-01-04', '2027-01-08']) col.done[`${d}#0`] = true;
  assert.equal(L.routineStats(st, col, '2027-01-08').streak, 3); assert.equal(L.monthRecap(st, '2027-01', '2027-01-08').routine.best, 3);
  col.done['2027-01-06#0'] = true; assert.ok(on('2027-01-06').includes('College')); delete col.done['2027-01-06#0']; // went anyway
  assert.equal((L.buildIcs(st, new Date(2026, 11, 28, 9)).text.replace(/\r\n /g, '').match(/EXDATE/g) || []).length, 3);
  const T0 = '2026-12-28'; L.planStudy(st, ex, { time: '16:00', dur: 90 }, T0);
  assert.ok(on(T0).includes('Study for Exams') && on('2027-01-07').includes('Study for Exams') && !on('2027-01-08').includes('Study for Exams'));
  const id = ex.study; ex.to = '2027-01-09'; L.planStudy(st, ex, { time: '16:00', dur: 90 }, T0); assert.equal(ex.study, id); assert.ok(on('2027-01-09').includes('Study for Exams'));
  st.tasks.find((t) => t.id === id).done[`${T0}#0`] = true; L.planStudy(st, ex, { time: '', dur: 30 }, T0);
  assert.notEqual(ex.study, id); assert.equal(on(T0).filter((x) => x === 'Study for Exams').length, 1); assert.equal(on('2026-12-29').filter((x) => x === 'Study for Exams').length, 1);
  const bl = L.dayBlocks(st, T0).map((b) => (b.id === col.id ? { ...b, times: ['10:00'] } : b)); L.applyDay(st, bl, T0);
  assert.ok(!on('2027-01-06').includes('College') && on('2027-01-04').includes('College')); // still paused after its time changed
  assert.deepEqual(L.normalize(st).dates, st.dates);
  L.planStudy(st, ex, null, T0); assert.ok(!ex.study && !on('2026-12-29').includes('Study for Exams') && gym);
});

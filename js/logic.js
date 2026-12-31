// Planning rules. No DOM and no storage in here, so everything can be unit tested.

export const CATS = {
  home: 'Household',
  food: 'Food',
  work: 'Work',
  study: 'Study',
  skill: 'New skill',
  job: 'Job search',
  potd: 'POTD',
  health: 'Health',
  personal: 'Personal',
};
// Categories that use up focus. Meals and health habits do not count as load.
const LOAD_CATS = new Set(['home', 'work', 'study', 'skill', 'job', 'potd']);
export const TINTS = ['indigo', 'mint', 'red', 'brown', 'grocery', ...Object.keys(CATS)]; // colour names from the stylesheet
/** Every area of life: the ten that come with Bevy, as the person renamed them, then their own. */
export function areasOf(settings) {
  const saved = settings.areas || [], hidden = settings.hiddenAreas || [];
  const base = Object.keys(CATS).map((id) => ({ id, name: CATS[id], tint: id, focus: LOAD_CATS.has(id), ...saved.find((a) => a.id === id), own: false, hidden: hidden.includes(id) }));
  return [...base, ...saved.filter((a) => !CATS[a.id]).map((a) => ({ ...a, own: true, hidden: false }))];
}
export const areaName = (settings, id) => settings.areas?.find((a) => a.id === id)?.name || CATS[id] || CATS.personal;
const plain = (s) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
export const findArea = (settings, name) => areasOf(settings).find((a) => a.name.trim().toLowerCase() === name.trim().toLowerCase());
/** Add an area, or bring back the one that already has this name. Returns its id. */
export function addArea(settings, { name, tint, focus = false }) {
  const same = findArea(settings, name);
  if (same) { settings.hiddenAreas = settings.hiddenAreas.filter((x) => x !== same.id); return same.id; }
  const used = areasOf(settings).filter((a) => !a.hidden).map((a) => a.tint);
  const count = (t) => used.filter((x) => x === t).length;
  const a = { id: `a${uid()}`, name: name.trim(), tint: tint || [...TINTS].sort((x, y) => count(x) - count(y))[0], focus };
  settings.areas.push(a);
  return a.id;
}
/** Take an area away. Its tasks and goals stay, under Personal. */
export function removeArea(state, id) {
  const s = state.settings;
  if (CATS[id]) { if (id !== 'personal' && !s.hiddenAreas.includes(id)) s.hiddenAreas.push(id); return; }
  s.areas = s.areas.filter((a) => a.id !== id);
  for (const x of [...state.tasks, ...state.goals, ...(state.aims || []), ...(state.later || [])]) if (x.cat === id) x.cat = 'personal';
}
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const QUICK_MIN = 10; // tasks this short are habits: no clashes, no "missed" nagging

let idCounter = 0;
export const uid = () => Date.now().toString(36) + (idCounter++).toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- dates and times ---------- */
const p2 = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const fromIso = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const addDays = (s, n) => { const d = fromIso(s); d.setDate(d.getDate() + n); return iso(d); };
export const diffDays = (a, b) => Math.round((fromIso(b) - fromIso(a)) / 864e5);
export const dow = (s) => fromIso(s).getDay();
export const mondayOf = (s) => addDays(s, -((dow(s) + 6) % 7));
export const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const toTime = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${p2(Math.floor(x / 60))}:${p2(x % 60)}`; };
export function fmtTime(t) {
  const m = typeof t === 'number' ? ((t % 1440) + 1440) % 1440 : toMin(t);
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${p2(m % 60)} ${h < 12 ? 'AM' : 'PM'}`;
}
export function fmtDur(m) {
  m = Math.max(0, Math.round(m));
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}
export const fmtDate = (s, year) => { const d = fromIso(s); return `${d.getDate()} ${MONTHS[d.getMonth()]}${year ? ' ' + d.getFullYear() : ''}`; };
export function relDay(s, today) {
  const n = diffDays(today, s);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n > 1 && n < 7) return DAY_NAMES[dow(s)];
  return `${DAY_NAMES[dow(s)].slice(0, 3)}, ${fmtDate(s)}`;
}

/* ---------- the shape of a day ----------
   Someone who sleeps at 1 AM still thinks of 12:30 AM as "tonight". When bedtime
   is after midnight the day rolls over an hour after bedtime instead of at 0:00. */
export function dayShape(settings) {
  const wake = toMin(settings.wake);
  let bed = toMin(settings.bed);
  let roll = 0;
  if (bed <= wake) { roll = Math.min(bed + 60, wake); bed += 1440; }
  return { wake, bed, roll, awake: bed - wake };
}
export function clock(settings, now = new Date()) {
  const { roll } = dayShape(settings);
  const m = now.getHours() * 60 + now.getMinutes();
  const d = iso(now);
  return m < roll ? { date: addDays(d, -1), min: m + 1440 } : { date: d, min: m };
}
export const dayMin = (time, settings) => {
  const m = toMin(time);
  return m < dayShape(settings).roll ? m + 1440 : m;
};

/* ---------- tasks and occurrences ----------
   task: {id,title,cat,date,times[],dur,repeat:none|daily|weekly,days[],until,goalId,star,note,done{},skip{},moved{}}
   done and moved are keyed "YYYY-MM-DD#index" where index points into times. */
export const newTask = (x) => ({
  id: uid(), title: '', cat: 'personal', date: null, times: [], dur: 30, repeat: 'none', days: [],
  until: null, goalId: null, star: false, remind: true, note: '', done: {}, skip: {}, moved: {}, ...x,
});

/** On the way to work or back home. It has a time in the day, and nobody has to tick it off. */
export const isTrip = (t) => t.trip === 'to' || t.trip === 'home';
export function occursOn(t, date) {
  if (!t.date) return false;
  if (t.repeat === 'none') return t.date === date;
  if (date < t.date || (t.until && date > t.until) || t.skip[date]) return false;
  return t.repeat === 'daily' || t.days.includes(dow(date));
}

/** Routines someone chose to pause while an important date is running, like college during exams. */
const pausedIds = (state, date) => new Set((state.dates || []).filter((x) => x.pause?.length && nextDate(x, date)?.from <= date).flatMap((x) => x.pause));
const doneThat = (t, date) => Object.keys(t.done).some((k) => k.startsWith(date)); // done anyway still counts
const isDue = (state, t, date) => occursOn(t, date) && (t.repeat === 'none' || doneThat(t, date) || !pausedIds(state, date).has(t.id));

export function occurrences(state, date) {
  const paused = pausedIds(state, date), out = [], focus = new Set(areasOf(state.settings).filter((a) => a.focus).map((a) => a.id));
  for (const t of state.tasks) {
    if (!occursOn(t, date) || (t.repeat !== 'none' && paused.has(t.id) && !doneThat(t, date))) continue;
    const slots = t.times.length ? t.times : [null];
    slots.forEach((orig, i) => {
      const key = `${date}#${i}`;
      const time = t.moved[key] || orig;
      const start = time ? dayMin(time, state.settings) : null;
      out.push({
        task: t, id: t.id, key, date, i, n: slots.length, time, start,
        end: start === null ? null : start + t.dur, done: !!t.done[key], quick: t.dur <= QUICK_MIN,
        load: focus.has(t.cat) && t.dur > QUICK_MIN && !isTrip(t), trip: isTrip(t),
      });
    });
  }
  return out.sort((a, b) => (a.start ?? 1e9) - (b.start ?? 1e9) || b.task.star - a.task.star || a.task.title.localeCompare(b.task.title));
}

export const overdue = (state, today) => state.tasks
  .filter((t) => t.repeat === 'none' && t.date && t.date < today && !isTaskDone(t))
  .sort((a, b) => (a.date < b.date ? -1 : 1));
export const isTaskDone = (t) => {
  const n = Math.max(1, t.times.length);
  for (let i = 0; i < n; i++) if (!t.done[`${t.date}#${i}`]) return false;
  return true;
};

/** Move one occurrence to another date. Repeating tasks get a one-time copy. */
export function moveOccurrence(state, id, fromDate, i, toDate, time) {
  const t = state.tasks.find((x) => x.id === id);
  if (!t) return;
  if (t.repeat === 'none' && t.times.length <= 1) {
    const cur = time ?? t.moved[`${t.date}#0`] ?? t.times[0];
    t.date = toDate;
    t.times = cur ? [cur] : [];
    t.moved = {}; t.done = {};
    return;
  }
  const at = time ?? t.moved[`${fromDate}#${i}`] ?? t.times[i];
  const copy = newTask({ title: t.title, cat: t.cat, dur: t.dur, star: t.star, note: t.note, goalId: t.goalId, date: toDate, times: at ? [at] : [] });
  if (t.times.length <= 1) t.skip[fromDate] = true;
  else if (t.repeat === 'none') {
    // One of several times on a single day: take that slot out and re-index the rest.
    const done = {}, moved = {}; let n = 0;
    t.times.forEach((_, j) => {
      if (j === i) return;
      if (t.done[`${t.date}#${j}`]) done[`${t.date}#${n}`] = true;
      if (t.moved[`${t.date}#${j}`]) moved[`${t.date}#${n}`] = t.moved[`${t.date}#${j}`];
      n++;
    });
    t.times.splice(i, 1); t.done = done; t.moved = moved;
  } else return; // several times a day, repeating: tomorrow already has its own
  state.tasks.push(copy);
}

/** First stretch of `dur` free minutes on a date, at or after `from`. Null if the day is full. */
export function findSlot(state, date, dur, from, ignoreId) {
  const { wake, bed } = dayShape(state.settings);
  const limit = bed - 30;
  let at = Math.ceil(Math.max(from ?? 0, wake + 30) / 15) * 15;
  const busy = occurrences(state, date).filter((o) => o.start !== null && !o.quick && !o.done && o.id !== ignoreId);
  for (const o of busy) {
    if (at + dur <= o.start) break;
    if (o.end > at) at = Math.ceil(o.end / 15) * 15;
  }
  return at + dur <= limit ? toTime(at) : null;
}

export function clashes(occs) {
  const xs = occs.filter((o) => o.start !== null && !o.quick && !o.done);
  const out = [];
  for (let a = 0; a < xs.length; a++)
    for (let b = a + 1; b < xs.length; b++)
      if (xs[b].start < xs[a].end) out.push([xs[a], xs[b]]);
  return out;
}

/* ---------- quick add: turn a sentence into a task ---------- */
const KEYWORDS = [
  ['potd', /\b(potd|leetcode|gfg|codeforces|problem of the day|daily problem)\b/i],
  ['home', /\b(grocer(y|ies)|vegetables?|milk|supermarket|buy (food|fruits?|rice|bread|eggs))\b/i],
  ['job', /\b(job|jobs|resume|cv|interview|apply|application|linkedin|recruiter)\b/i],
  ['food', /\b(breakfast|lunch|dinner|snack|cook|meal|eat|tiffin)\b/i],
  ['health', /\b(water|walk|gym|exercise|workout|yoga|run|medicine|tablet|doctor|meditat\w*|sleep|stretch)\b/i],
  ['home', /\b(clean|laundry|dishes|sweep|mop|tidy|wash|iron|household|trash|bills?)\b/i],
  ['study', /\b(study|revise|revision|exam|homework|assignment|class|lecture|read|chapter|college)\b/i],
  ['skill', /\b(learn|practi[cs]e|course|tutorial|skill|guitar)\b/i],
  ['work', /\b(work|meeting|client|report|office|standup|email|presentation)\b/i],
];
export function guessCat(title, settings = {}) {
  // A name the person chose themselves says more than our word list.
  const own = (settings.areas || []).find((a) => a.name !== CATS[a.id] && new RegExp(`(?<![\\p{L}\\p{N}])${a.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(title));
  return own ? own.id : (KEYWORDS.find(([, re]) => re.test(title)) || ['personal'])[0];
}

const DAY_RE = 'sun(?:day)?|mon(?:day)?|tue(?:s(?:day)?)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?';
const FULL_DAY_RE = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday';
const MONTH_RE = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const dayIdx = (s) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(s.slice(0, 3).toLowerCase());
const monIdx = (s) => MONTHS.findIndex((m) => m.slice(0, 3).toLowerCase() === s.slice(0, 3).toLowerCase());

export function parseQuick(input, settings, now = new Date()) {
  let s = ` ${input.trim()} `;
  const { date: today, min: nowMin } = clock(settings, now);
  const t = { times: [], repeat: 'none', days: [], dur: null, date: null };
  const take = (re, fn) => {
    const m = s.match(re);
    if (!m || fn(m) === false) return false;
    s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
    return true;
  };

  if (/\s!+\s/.test(s)) { t.star = true; s = s.replace(/\s!+\s/, ' '); }

  // every 2 hours -> spread across the waking day
  take(/\bevery\s+(\d+|hour|other hour)\s*(hours?|hrs?|h|minutes?|mins?)?\b/i, (m) => {
    let step;
    if (/other/i.test(m[1])) step = 120;
    else if (/hour/i.test(m[1])) step = 60;
    else if (m[2]) step = Number(m[1]) * (/^m/i.test(m[2]) ? 1 : 60);
    else return false;
    if (step < 30) return false;
    const { wake, bed } = dayShape(settings);
    for (let x = wake; x <= bed - 60; x += step) t.times.push(toTime(x));
    t.repeat = 'daily';
  });

  take(/\b(every\s?day|daily|each day)\b/i, () => { t.repeat = 'daily'; });
  take(/\b((every|on)\s+)?(weekdays?)\b/i, () => { t.repeat = 'weekly'; t.days = [1, 2, 3, 4, 5]; });
  take(/\b(every|on)\s+weekends?\b/i, () => { t.repeat = 'weekly'; t.days = [6, 0]; });
  take(new RegExp(`\\bevery\\s+((?:${DAY_RE})(?:\\s*(?:,|and|&)?\\s*(?:${DAY_RE}))*)\\b`, 'i'), (m) => {
    t.repeat = 'weekly';
    t.days = [...new Set(m[1].match(new RegExp(DAY_RE, 'gi')).map(dayIdx))];
  });

  // duration, only with "for", or a bare "45 min"
  const durOf = (n, u) => Math.round(Number(n) * (/^h/i.test(u) ? 60 : 1));
  take(/\b(?:for\s+)?(\d+)\s*(?:h|hours?|hrs?)\s*(\d+)\s*(?:m|mins?|minutes?)\b/i, (m) => { t.dur = +m[1] * 60 + +m[2]; })
    || take(/\bfor\s+(?:an?|one)\s+hour\b/i, () => { t.dur = 60; })
    || take(/\b(?:for\s+)?(\d+(?:\.\d+)?)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/i, (m) => { t.dur = durOf(m[1], m[2]); });
  if (t.dur !== null) t.dur = Math.min(720, Math.max(5, t.dur));

  // dates
  take(/\bday after tomorrow\b/i, () => { t.date = addDays(today, 2); })
    || take(/\b(tomorrow|tmrw|tmr)\b/i, () => { t.date = addDays(today, 1); })
    || take(/\b(today|tonight)\b/i, () => { t.date = today; });
  const setMD = (d, mo) => {
    const y = fromIso(today).getFullYear();
    const mk = (yy) => { const x = new Date(yy, mo, d, 12); return x.getMonth() === mo ? iso(x) : null; };
    let r = mk(y);
    if (!r && !(r = mk(y + 1))) return false;
    if (r < today) r = mk(y + 1) || r;
    t.date = r;
  };
  if (!t.date) {
    take(new RegExp(`\\b(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_RE})\\b`, 'i'), (m) => setMD(+m[1], monIdx(m[2])))
      || take(new RegExp(`\\b(?:on\\s+)?(${MONTH_RE})\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!\\s*(?::|am|pm))`, 'i'), (m) => setMD(+m[2], monIdx(m[1])))
      || take(new RegExp(`\\b(?:(?:on|next|this|by)\\s+(${DAY_RE})|(${FULL_DAY_RE}))\\b`, 'i'), (m) => {
        const want = dayIdx(m[1] || m[2]);
        t.date = addDays(today, ((want - dow(today) + 7) % 7) || 7);
      });
  }

  // clock times, as many as are written
  const addT = (h, m, ap) => {
    h = +h; m = +(m || 0);
    if (m > 59) return false;
    if (ap) { if (h < 1 || h > 12) return false; h = (h % 12) + (/^p/i.test(ap) ? 12 : 0); }
    if (h > 23) return false;
    const v = `${p2(h)}:${p2(m)}`;
    if (!t.times.includes(v)) t.times.push(v);
  };
  const lead = '(?:\\b(?:at|and|by|@)\\s*|[,&@]\\s*)?';
  while (take(new RegExp(`${lead}\\b(\\d{1,2})(?:[:.](\\d{2}))?\\s*([ap])\\.?m\\b\\.?`, 'i'), (m) => addT(m[1], m[2], m[3])));
  while (take(new RegExp(`${lead}\\b(\\d{1,2}):(\\d{2})\\b`, 'i'), (m) => addT(m[1], m[2])));
  take(/\b(?:at\s+)?noon\b/i, () => addT(12, 0));
  // "at 5" with no am or pm: 1-6 is taken as afternoon, 7-12 as written
  take(/(?:\bat|@)\s*(\d{1,2})\b/i, (m) => (+m[1] >= 1 && +m[1] <= 6 ? addT(+m[1] + 12, 0) : addT(m[1], 0)));
  t.times.sort((a, b) => dayMin(a, settings) - dayMin(b, settings));

  let title = s.replace(/\s+/g, ' ').replace(/^[\s,.-]+|[\s,.-]+$/g, '').replace(/\s+(at|on|for|by|and)$/i, '').trim();
  const catM = title.match(/#([\p{L}\p{M}\p{N}_-]+)/u);
  let cat = null;
  if (catM) {
    const w = plain(catM[1]);
    cat = areasOf(settings).find((a) => a.id === w || plain(a.name) === w)?.id || null;
    if (cat) title = title.replace(catM[0], '').replace(/\s+/g, ' ').trim();
  }
  title = title || input.trim();
  t.title = title[0] ? title[0].toUpperCase() + title.slice(1) : '';
  t.cat = cat || guessCat(title, settings);
  if (t.dur === null) t.dur = /\bwater\b/i.test(title) ? 5 : 30;
  t.dateGiven = !!t.date;
  if (!t.date) {
    t.date = today;
    // A one-time task whose time has already gone by means tomorrow.
    if (t.repeat === 'none' && t.times.length && t.times.every((x) => dayMin(x, settings) < nowMin)) t.date = addDays(today, 1);
  }
  return t;
}

export function describeWhen(t, today) {
  const sorted = [...t.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  const when = t.repeat === 'daily' ? 'Every day'
    : t.repeat === 'weekly' ? (sorted.join() === '1,2,3,4,5' ? 'Weekdays' : `Every ${sorted.map((d) => DAY_NAMES[d].slice(0, 3)).join(', ')}`)
      : relDay(t.date, today);
  const at = !t.times.length ? 'any time'
    : t.times.length > 3 ? `${t.times.length} times, ${fmtTime(t.times[0])} to ${fmtTime(t.times.at(-1))}`
      : t.times.map(fmtTime).join(', ');
  return `${when}, ${at}`;
}

/* ---------- reminders ---------- */
/** Clock times from `from` to `to`, `step` minutes apart. `to` may be after midnight. At most 24. */
export function spread(from, to, step) {
  const a = toMin(from); let b = toMin(to);
  if (b < a) b += 1440;
  const out = [];
  for (let m = a; m <= b && out.length < 24; m += Math.max(15, step)) out.push(toTime(m));
  return out;
}
/** Give a task new times. Ticks already made today stay with their time; earlier days are left alone. */
export function setTimes(t, times, today) {
  const old = t.times, done = {};
  for (const [k, v] of Object.entries(t.done)) {
    const [d, i] = k.split('#');
    if (d !== today) { done[k] = v; continue; }
    const n = times.indexOf(t.moved[k] || old[i]);
    if (n >= 0) done[`${d}#${n}`] = v;
  }
  t.times = times; t.done = done; t.moved = {};
}
export const remindText = (o) => (o.trip ? `Time to go. You are ${o.task.trip === 'home' ? 'home' : 'there'} by ${fmtTime(o.end)}.` : o.quick ? `It is ${fmtTime(o.start)}.` : `${fmtTime(o.start)} to ${fmtTime(o.end)}`);
/** The next reminders to hand to the phone, soonest first. Phones cap how many alarms an app may hold. */
export function upcoming(state, now = new Date(), days = 14, max = 300) {
  const start = clock(state.settings, now), out = [];
  for (let k = 0; k < days; k++) {
    const date = addDays(start.date, k);
    for (const o of occurrences(state, date)) {
      if (o.start === null || o.done || !o.task.remind) continue;
      const at = fromIso(date); at.setHours(0, o.start, 0, 0);
      if (at <= now) continue;
      out.push({ id: o.id, key: o.key, at, title: o.task.title, body: remindText(o), ...(o.trip ? { trip: true } : {}) });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, max);
}
/** Occurrences that have just come due between two clock readings. Nothing older than 10 minutes. */
export function dueBetween(state, a, b) {
  return occurrences(state, b.date).filter((o) => o.start !== null && !o.done && o.task.remind
    && o.start > (a.date === b.date ? a.min : -1) && o.start <= b.min && o.start > b.min - 10);
}

/* ---------- streaks ---------- */
export function routineStats(state, t, today) {
  const n = Math.max(1, t.times.length);
  // A day counts once at least 60% of its times are ticked, so 5 of 8 glasses is a good day.
  const hit = (d) => { let c = 0; for (let i = 0; i < n; i++) if (t.done[`${d}#${i}`]) c++; return c >= Math.ceil(n * 0.6); };
  const days = [];
  let streak = 0, alive = true;
  for (let k = 0; k < 400; k++) {
    const d = addDays(today, -k);
    if (d < t.date) break;
    const due = isDue(state, t, d);
    const ok = due && hit(d);
    if (k < 14) days.unshift({ date: d, due, ok });
    if (alive && due) { if (ok) streak++; else if (k > 0) alive = false; }
    if (!alive && k >= 14) break;
  }
  while (days.length < 14) days.unshift({ date: addDays(today, -days.length), due: false, ok: false });
  return { streak, days };
}

/* ---------- the month in review ---------- */
export const monthOf = (date) => date.slice(0, 7);
export const addMonths = (month, n) => { const [y, m] = month.split('-').map(Number); return iso(new Date(y, m - 1 + n, 1, 12)).slice(0, 7); };
export const monthEnd = (month) => addDays(`${addMonths(month, 1)}-01`, -1);
/** Whose recap to offer today: this month's on its last day, last month's for a week after. */
export const recapDue = (today) => (today === monthEnd(monthOf(today)) ? monthOf(today) : +today.slice(8) <= 7 ? addMonths(monthOf(today), -1) : null);

/** Everything ticked off between two dates. Short habits are counted apart, so eight glasses of water do not look like eight chores. */
function recapOf(state, from, end, today) {
  const to = end < today ? end : today;
  const within = (d) => d >= from && d <= to;
  const perDay = {}, areas = {}, routines = [], plan = new Map(); let travel = 0;
  const need1 = (t, n, k) => { const id = t.title.toLowerCase(), x = plan.get(id) || { id: t.id, title: t.title, cat: t.cat, small: t.dur <= QUICK_MIN, due: 0, done: 0 }; x.due += n; x.done += k; if (n) x.id = t.id; plan.set(id, x); };
  let tasks = 0, habits = 0, min = 0;
  for (const t of state.tasks) {
    const dates = Object.keys(t.done).map((k) => k.slice(0, 10)).filter(within);
    // What was planned, next to what happened. Today only counts what is already ticked: the day is not over.
    if (t.repeat !== 'none' && t.date <= to) {
      const n = Math.max(1, t.times.length); let due = 0;
      for (let d = t.date > from ? t.date : from; d <= to; d = addDays(d, 1)) if (d !== today && isDue(state, t, d)) due++;
      if (isTrip(t)) { travel += due * t.dur; continue; }
      const now = dates.filter((d) => d === today).length; if (due || dates.length) need1(t, due * n + now, dates.length);
    } else if (!t.todo && within(t.date) && (dates.length || t.date < today)) need1(t, Math.max(dates.length, 1), dates.length);
    if (!dates.length) continue;
    if (t.dur <= QUICK_MIN) habits += dates.length; else { tasks += dates.length; if (t.todo) { /* nobody said how long it took */ } else { min += dates.length * t.dur; areas[t.cat] = (areas[t.cat] || 0) + dates.length * t.dur; } }
    for (const d of dates) perDay[d] = (perDay[d] || 0) + 1;
    if (t.repeat === 'none') continue;
    // The same rule as the streaks: a day counts once 60% of its times are ticked
    const need = Math.ceil(Math.max(1, t.times.length) * 0.6), got = {};
    for (const d of dates) got[d] = (got[d] || 0) + 1;
    let kept = 0, run = 0, best = 0;
    for (let d = t.date > from ? t.date : from; d <= to; d = addDays(d, 1)) {
      if (got[d] >= need) { kept++; run++; best = Math.max(best, run); }
      else if (d !== today && isDue(state, t, d)) run = 0;
    }
    if (kept) routines.push({ title: t.title, cat: t.cat, kept, best });
  }
  const days = []; for (let d = from; d <= end; d = addDays(d, 1)) days.push({ date: d, n: perDay[d] || 0, future: d > to });
  const active = days.filter((d) => d.n), avg = (xs) => (xs.length >= 3 ? xs.reduce((a, x) => a + x, 0) / xs.length : null); // two nights are not an average
  const goals = state.goals.filter((g) => within(g.week));
  return {
    plan: [...plan.values()].map((x) => ({ ...x, due: Math.max(x.due, x.done) })), travel, over: end <= today, tasks, habits, min, days, active: active.length, soFar: diffDays(from, to) + 1,
    areas: Object.entries(areas).map(([cat, m]) => ({ cat, min: m })).sort((a, b) => b.min - a.min),
    routine: routines.sort((a, b) => b.kept - a.kept || b.best - a.best)[0] || null,
    best: active.reduce((a, d) => (!a || d.n > a.n ? d : a), null),
    goals: goals.length, reached: goals.filter((g) => { const p = goalProgress(state, g, today); return p.done >= p.target; }).length,
    sleep: avg(Object.entries(state.sleep).filter(([d]) => within(d)).map(([, n]) => sleepMinutes(n))),
    screen: avg(Object.entries(state.screen).filter(([d]) => within(d) && d !== today).map(([, m]) => m)),
    wins: Object.entries(state.reviews).filter(([d, r]) => within(d) && r.win).sort().map(([date, r]) => ({ date, text: r.win })),
  };
}
export const weekRecap = (state, monday, today) => ({ week: monday, ...recapOf(state, monday, addDays(monday, 6), today) });
export const monthRecap = (state, month, today) => ({ month, ...recapOf(state, `${month}-01`, monthEnd(month), today) });
export function yearRecap(state, year, today) {
  const r = recapOf(state, `${year}-01-01`, `${year}-12-31`, today);
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${p2(i + 1)}`, days = r.days.filter((d) => monthOf(d.date) === month);
    return { month, days, n: days.reduce((a, d) => a + d.n, 0), active: days.filter((d) => d.n).length };
  });
  return { year, ...r, months, top: months.reduce((a, m) => (m.n && (!a || m.n > a.n) ? m : a), null) };
}
/** This month beside the one before. While a month is still running, only the same number of days is compared.
    Each item: {id, now, was, better: true | false | null when about the same}. Null without an earlier month. */
export function improvement(state, month, today) {
  const now = monthRecap(state, month, today), prev = addMonths(month, -1), end = monthEnd(prev);
  const same = `${prev}-${p2(now.soFar)}`, cut = !now.over && same < end ? same : end;
  const was = recapOf(state, `${prev}-01`, cut, cut);
  if (!was.tasks && !was.habits) return null;
  const item = (id, a, b, slack, up = a > b) => ({ id, now: a, was: b, better: Math.abs(a - b) <= slack ? null : up });
  const out = [item('tasks', now.tasks, was.tasks, 0), item('habits', now.habits, was.habits, 0), item('days', now.active, was.active, 0)];
  const goal = sleepTarget(state.settings), off = (x) => Math.abs(x - goal);
  if (now.sleep !== null && was.sleep !== null) out.push(item('sleep', now.sleep, was.sleep, 10, off(now.sleep) < off(was.sleep)));
  if (now.screen !== null && was.screen !== null) out.push(item('screen', now.screen, was.screen, 10, now.screen < was.screen));
  return { prev, partial: cut !== end, days: now.soFar, items: out.filter((x) => x.now || x.was) };
}
/** Where the 24 hours of a day went, in planned minutes. Tasks whose time passed undone count as open time. */
export function dayHours(state, date, now = new Date()) {
  const c = clock(state.settings, now), night = state.sleep[date], done = {}; let left = 0, way = 0;
  for (const o of occurrences(state, date)) {
    if (o.trip) { way += o.task.dur; continue; }
    if (o.done) done[o.task.cat] = (done[o.task.cat] || 0) + o.task.dur;
    else if (date > c.date || (date === c.date && (o.start === null || o.end > c.min))) left += o.task.dur;
  }
  const sleep = night ? sleepMinutes(night) : sleepTarget(state.settings), areas = Object.entries(done).map(([cat, min]) => ({ cat, min })).sort((a, b) => b.min - a.min);
  const doneMin = areas.reduce((a, x) => a + x.min, 0);
  return { sleep, logged: !!night, areas, doneMin, left, way, open: Math.max(0, 1440 - sleep - doneMin - left - way) };
}
/** A warm line for the end of the day, made from what was really done. Never scolds. */
export function cheer(state, date) {
  const occs = occurrences(state, date).filter((o) => !o.trip), done = occs.filter((o) => o.done), n = done.length, turn = fromIso(date).getDate();
  const pick = (xs) => xs[turn % xs.length];
  if (!n) return { n, title: 'Tomorrow is a fresh start', body: 'Some days do not go to plan, and that is okay. Rest well. One small thing tomorrow is enough.' };
  const names = [...new Set((done.some((o) => !o.quick) ? done.filter((o) => !o.quick) : done).map((o) => o.task.title))];
  const before = occurrences(state, addDays(date, -1)).filter((o) => o.done).length;
  const what = n === 1 ? `You finished “${names[0]}”.` : names.length === 1 ? `You finished ${n} things today, “${names[0]}” among them.` : `You finished ${n} things today, from “${names[0]}” to “${names.at(-1)}”.`;
  const hard = n < occs.length / 2 || capacity(state, date).why.length;
  return { n,
    title: n === occs.length && n > 1 ? 'You did everything today!' : before && n > before ? 'Better than yesterday!' : pick(['Look what you did today', 'You showed up today', 'Be proud of today']),
    body: `${what} ${hard ? pick(['It was not an easy day, and you still moved forward. Rest well.', 'Every bit counts. Sleep well, tomorrow is yours.']) : pick(['You gave 100%. Tomorrow, let’s go for 110%!', 'Sleep well. Tomorrow we go one step further.', 'Rest now. Tomorrow you start even stronger.'])}` };
}
/* What BEVY says when the last task of the day is ticked: [title, last line], by the area of that task. */
const WINS = {
  study: [['Books closed. Boss mode on 📚', 'Even your syllabus is a little scared of you now.'], ['Your notes miss you already 😌', 'Tell them you will be back tomorrow. Now go and relax.'], ['Brain: full. Heart: full 🧠', 'Somewhere, a teacher is smiling and does not know why.']],
  work: [['Laptop closed. Legend status: open 💼', 'If anyone calls it urgent now, it can meet you tomorrow.'], ['Work is done. You are not at work 🎉', 'Say it slowly. Enjoy it. You earned it.'], ['That is a wrap, boss 😎', 'Your to-do list just asked for a day off.']],
  home: [['The house just whispered “thank you” 🏠', 'Quick, enjoy it before someone uses a plate.'], ['Home sweet sorted home 🧹', 'The sofa has been waiting for you. Go.'], ['Household hero spotted ✨', 'No cape needed. Maybe a cup of tea.']],
  food: [['Chef, you may leave the kitchen 👩‍🍳', 'Good food, good day, great you.'], ['Plate empty. List empty 🍽️', 'This is what a full day tastes like.'], ['Dinner is done and so is your list 😋', 'Dessert is not on the plan, but we will not tell anyone.']],
  health: [['Your body sent a thank-you note 💪', 'It says: same time tomorrow?'], ['Healthy you: 1. Excuses: 0 🏃', 'What a match. What a player.'], ['Look at you, taking care of you 💚', 'That was the most important person on the list.']],
  skill: [['New skill loading… 🚀', 'Yesterday you could not. Today you can, a little. That is how it starts.'], ['Level up! 🎮', 'Future you is taking notes and clapping.']],
  job: [['One step closer to “You are hired” 📩', 'Their inbox has no idea how lucky it is.'], ['Somebody is about to get a great teammate 🤝', 'Spoiler: it is you they get.']],
  potd: [['Problem of the day? What problem 😏', 'It saw you coming and solved itself. Almost.'], ['Bug: 0. You: 1 💻', 'All test cases passed, including today.']],
  personal: [['List: empty. You: unstoppable 🌟', 'You promised yourself, and you kept it.'], ['Mic drop. Day done 🎤', 'Nothing left to do but be proud.'], ['Who runs this day? You do 👑', 'And the day agrees.']],
};
/** Has everything on this day been done? Small habits do not hold it back once the real tasks are finished. */
export function dayDone(state, date) {
  const occs = occurrences(state, date).filter((o) => !o.trip), real = occs.filter((o) => !o.quick), need = real.length ? real : occs;
  return need.length > 0 && need.every((o) => o.done);
}
/** The message for finishing the last task. `last` is {date, title, cat}. */
export function winText(state, last) {
  const xs = WINS[last.cat] || WINS.personal, day = diffDays('2026-01-01', last.date), [title, line] = xs[((day % xs.length) + xs.length) % xs.length];
  const occs = occurrences(state, last.date).filter((o) => !o.trip), n = occs.filter((o) => o.done).length, name = state.settings.name ? `, ${state.settings.name}` : '';
  return { title, body: `You finished “${last.title}”${n > 1 ? `, your last task today. ${n === occs.length ? `All ${n} done` : `That makes ${n} done`}, congrats${name}!` : `. Congrats${name}, that is your whole list!`} ${line}` };
}
/** Call after ticking `task`. Returns the message once a day, when nothing is left. */
export function winNow(state, task, date) {
  const s = state.settings;
  if (s.cheer === false || s.win?.date === date || !dayDone(state, date)) return null;
  s.win = { date, title: task.title, cat: task.cat };
  return winText(state, s.win);
}
export const cheerMin = (settings) => dayShape(settings).bed - 60;
/** Tonight's message, and one for tomorrow in case the app stays closed until then. */
export function cheerAlarms(state, now = new Date()) {
  if (state.settings.cheer === false) return [];
  const { date } = clock(state.settings, now), out = [];
  for (const d of [date, addDays(date, 1)]) {
    if (d === monthEnd(monthOf(d))) continue; // that evening belongs to the monthly recap
    if (state.settings.win?.date === d && dayDone(state, d)) continue; // already congratulated today
    const at = fromIso(d); at.setHours(0, cheerMin(state.settings), 0, 0);
    if (at > now) out.push({ id: 'cheer', key: '', at, ...(d === date ? cheer(state, d) : { title: 'How did your day go?', body: 'Come and see what you did with your 24 hours.' }) });
  }
  return out;
}
/** The one reminder that the recap is ready: an hour before bed on the last day of the month. */
export function recapAlarm(state, now = new Date()) {
  const { date } = clock(state.settings, now), { bed } = dayShape(state.settings);
  for (const month of [monthOf(date), addMonths(monthOf(date), 1)]) {
    const at = fromIso(monthEnd(month)); at.setHours(0, bed - 60, 0, 0);
    if (at > now) return { id: 'recap', key: '', at, title: `Your ${MONTHS[+month.slice(5) - 1]} recap is ready`, body: 'Look at everything you did this month.' };
  }
  return null;
}
/** Take a task away. A routine only ends, so what was already done still counts in the month. */
export function removeTask(state, id, today) {
  const t = state.tasks.find((x) => x.id === id);
  if (t && t.repeat !== 'none' && Object.keys(t.done).length) t.until = addDays(today, -1);
  else state.tasks = state.tasks.filter((x) => x.id !== id);
}

/* ---------- goals ---------- */
export function goalProgress(state, goal, today) {
  const sessions = [];
  for (const t of state.tasks) {
    if (t.goalId !== goal.id) continue;
    for (let k = 0; k < 7; k++) {
      const d = addDays(goal.week, k);
      if (occursOn(t, d)) occurrences({ ...state, tasks: [t] }, d).forEach((o) => sessions.push(o));
    }
  }
  sessions.sort((a, b) => (a.date === b.date ? (a.start ?? 0) - (b.start ?? 0) : a.date < b.date ? -1 : 1));
  const done = sessions.filter((o) => o.done).length;
  const target = Math.max(goal.target || 0, 1);
  const upcoming = sessions.filter((o) => !o.done && o.date >= today).length;
  return { sessions, done, target, upcoming, short: Math.max(0, target - done - upcoming) };
}

/* ---------- the visual map ----------
   Everything planned on the given dates, grouped by area of life. Sessions of one
   goal and repeats of one task are a single item with a done/total count. */
export function lifeMap(state, dates) {
  const all = areasOf(state.settings), areas = Object.fromEntries(all.map((a) => [a.id, new Map()]));
  for (const date of dates) {
    for (const o of occurrences(state, date)) {
      if (o.trip) continue;
      const goal = o.task.goalId && state.goals.find((g) => g.id === o.task.goalId);
      const cat = goal ? goal.cat : o.task.cat;
      const k = goal ? `g:${goal.id}` : `t:${o.id}`;
      const it = areas[cat].get(k) || { id: goal ? goal.id : o.id, goal: !!goal, title: goal ? goal.title : o.task.title, star: false, done: 0, total: 0, min: 0, first: o };
      it.total++; it.done += o.done; it.min += o.task.dur; it.star ||= o.task.star;
      areas[cat].set(k, it);
    }
  }
  const sum = (xs, f) => xs.reduce((a, x) => a + x[f], 0);
  const branches = [], empty = [];
  for (const { id: cat, hidden } of all) {
    const items = [...areas[cat].values()];
    if (items.length) branches.push({ cat, items, done: sum(items, 'done'), total: sum(items, 'total'), min: sum(items, 'min') });
    else if (!hidden) empty.push(cat);
  }
  return { branches, empty, done: sum(branches, 'done'), total: sum(branches, 'total'), min: sum(branches, 'min') };
}

/* ---------- sleep ---------- */
export const sleepMinutes = (n) => (toMin(n.wake) - toMin(n.bed) + 1440) % 1440;
export const sleepTarget = (settings) => 1440 - dayShape(settings).awake;
export function sleepSummary(state, today) {
  const nights = [];
  for (let k = 6; k >= 0; k--) {
    const date = addDays(today, -k);
    const n = state.sleep[date];
    nights.push({ date, min: n ? sleepMinutes(n) : null, ...(n || {}) });
  }
  const logged = nights.filter((n) => n.min !== null);
  const avg = logged.length ? logged.reduce((a, n) => a + n.min, 0) / logged.length : null;
  return { nights, avg, logged: logged.length, target: sleepTarget(state.settings) };
}

/* ---------- screen time ---------- */
export function screenSummary(state, today) {
  const days = [];
  for (let k = 6; k >= 0; k--) { const date = addDays(today, -k); days.push({ date, min: state.screen[date] ?? null }); }
  const past = days.slice(0, 6).filter((d) => d.min !== null); // today is not over yet
  const avg = past.length ? past.reduce((a, d) => a + d.min, 0) / past.length : null;
  const min = state.screen[today] ?? null, limit = state.settings.screenLimit;
  return { days, avg, limit, min, over: min === null ? 0 : Math.max(0, min - limit) };
}
/** Take in what the phone measured. Phones forget old days, so an earlier day never shrinks. True if anything changed. */
export function mergeScreen(state, days, today) {
  let changed = false;
  for (const { date, minutes } of days) {
    const old = state.screen[date], m = Math.min(1440, Math.max(0, Math.round(minutes)));
    const next = date < today && old !== undefined ? Math.max(old, m) : m;
    if (next !== old) { state.screen[date] = next; changed = true; }
  }
  return changed;
}

/* ---------- menstrual cycle ---------- */
export function cycleInfo(state, date) {
  const { settings } = state;
  const starts = [...new Set(state.periods)].filter((d) => d <= date).sort();
  if (!settings.cycleOn || !starts.length) return null;
  const all = [...new Set(state.periods)].sort();
  const gaps = all.slice(1).map((d, i) => diffDays(all[i], d));
  const usable = gaps.filter((g) => g >= 15 && g <= 60).slice(-6);
  const len = usable.length ? Math.round(usable.reduce((a, b) => a + b, 0) / usable.length) : settings.cycleLen;
  const last = starts.at(-1);
  const day = diffDays(last, date) + 1;
  const next = addDays(last, len);
  const late = Math.max(0, day - 1 - len); // day len+1 is the expected start itself
  const ovulation = Math.max(settings.periodLen + 2, len - 14);
  const phase = late ? 'late' : day <= settings.periodLen ? 'period' : day < ovulation - 1 ? 'follicular' : day <= ovulation + 1 ? 'ovulation' : 'luteal';
  const recent = gaps.slice(-3);
  const unusual = recent.filter((g) => g < 21 || g > 35).length >= 2;
  return { day, len, last, next, late, phase, inDays: diffDays(date, next), fromHistory: usable.length, unusual };
}
/** 'logged', 'expected' or null, for shading the calendar. */
export function periodOn(state, date) {
  const { settings } = state;
  if (!settings.cycleOn || !state.periods.length) return null;
  if (state.periods.some((p) => { const n = diffDays(p, date); return n >= 0 && n < settings.periodLen; })) return 'logged';
  const all = [...state.periods].sort();
  const info = cycleInfo(state, all.at(-1));
  if (!info) return null;
  const n = diffDays(all.at(-1), date);
  if (n < info.len || n >= info.len * 4) return null;
  return n % info.len < settings.periodLen ? 'expected' : null;
}

/* ---------- workload and the mentor ---------- */
export function capacity(state, date) {
  let min = state.settings.focusHours * 60;
  const why = [];
  const s = state.sleep[date];
  if (s && sleepMinutes(s) < Math.min(360, sleepTarget(state.settings) - 60)) { min *= 0.75; why.push('you slept less than usual'); }
  const c = cycleInfo(state, date);
  if (c && c.day <= 2) { min *= 0.75; why.push('your period just started'); }
  return { min: Math.round(min), why };
}
export const isLoad = (o) => o.load;
export const loadOf = (occs) => occs.filter(isLoad).reduce((a, o) => a + o.task.dur, 0);

export function dayStatus(state, now = new Date()) {
  const { date, min } = clock(state.settings, now);
  const occs = occurrences(state, date);
  const timed = occs.filter((o) => o.start !== null && !o.done);
  const current = timed.filter((o) => o.start <= min && min < o.end).at(-1) || null;
  const next = timed.find((o) => o.start > min) || null;
  const missed = timed.filter((o) => o.end <= min && !o.quick && !o.trip);
  const anytime = occs.filter((o) => o.start === null && !o.done);
  return { date, min, occs, current, next, missed, anytime, done: occs.filter((o) => o.done).length, total: occs.filter((o) => !o.trip).length };
}

/** What the mentor has to say, most useful first. Each item: {id, tone, text, actions:[{label,act,...}]} */
export function mentor(state, now = new Date()) {
  const st = dayStatus(state, now);
  const { date, min, occs } = st;
  const { wake, bed } = dayShape(state.settings);
  const tomorrow = addDays(date, 1);
  const msgs = [];
  const evening = min >= bed - 90;
  const night = min >= bed || min < wake - 60;

  if (night) {
    msgs.push({ id: 'night', tone: 'calm', text: 'It is past your bedtime. Whatever is left can wait until morning; sleep will do more for tomorrow than another hour now.', actions: [] });
    return msgs;
  }

  const late = overdue(state, date);
  if (late.length) {
    const names = late.slice(0, 2).map((t) => t.title).join(', ');
    msgs.push({
      id: 'overdue', tone: 'alert',
      text: late.length === 1 ? `“${late[0].title}” is left over from ${relDay(late[0].date, date).toLowerCase() === 'yesterday' ? 'yesterday' : fmtDate(late[0].date)}. Give it a new day or let it go.`
        : `${late.length} tasks are left over from earlier days: ${names}${late.length > 2 ? ' and more' : ''}. Decide once and clear your head.`,
      actions: [{ label: 'Sort them out', act: 'open-overdue' }],
    });
  }

  if (min < wake + 300 && !state.sleep[date]) {
    msgs.push({ id: 'sleep', tone: 'calm', text: 'How did you sleep? Log it and I will adjust how much to expect from you today.', actions: [{ label: 'Slept as planned', act: 'sleep-usual' }, { label: 'Different times', act: 'log-sleep' }] });
  }

  // Too much planned
  const load = loadOf(occs), cap = capacity(state, date);
  if (load > cap.min && !evening) {
    const movable = occs.filter((o) => isLoad(o) && !o.done && !o.task.star && o.end !== null && o.end > min && !(o.start <= min))
      .concat(occs.filter((o) => isLoad(o) && !o.done && !o.task.star && o.start === null))
      .filter((o) => o.task.cat !== 'work' && o.n === 1)
      // Moving a daily task to tomorrow would double it up; skip those.
      .filter((o) => !occursOn(o.task, tomorrow))
      .sort((a, b) => b.task.dur - a.task.dur);
    let over = load - cap.min; const pick = [];
    for (const o of movable) { if (over <= 0) break; pick.push(o); over -= o.task.dur; }
    const reason = cap.why.length ? ` and ${cap.why.join(' and ')}` : '';
    msgs.push({
      id: 'overload', tone: 'alert',
      text: `You planned ${fmtDur(load)} of focused work${reason}. About ${fmtDur(cap.min)} is realistic today. ${pick.length ? `Moving ${pick.map((o) => `“${o.task.title}”`).join(' and ')} would help.` : 'Shorten one block, or skip one without guilt.'}`,
      actions: pick.length ? [{ label: 'Move to tomorrow', act: 'move-many', ids: pick.map((o) => `${o.id}|${o.i}`).join(',') }] : [],
    });
  }

  // Two things at once
  const clash = clashes(occs).find(([, b]) => b.end > min);
  if (clash) {
    const [a, b] = clash;
    const loose = a.task.star || !b.task.star ? b : a;
    const slot = findSlot(state, date, loose.task.dur, Math.max(min, (loose === b ? a : b).end), loose.id);
    msgs.push({
      id: 'clash', tone: 'alert',
      text: `“${a.task.title}” and “${b.task.title}” overlap at ${fmtTime(b.start)}.`,
      actions: slot ? [{ label: `Move “${loose.task.title}” to ${fmtTime(slot)}`, act: 'retime', id: loose.id, key: loose.key, time: slot }] : [],
    });
  }

  const scr = screenSummary(state, date);
  if (scr.over >= 5) {
    msgs.push({
      id: 'screen', tone: 'calm',
      text: `${fmtDur(scr.min)} of screen time today, ${fmtDur(scr.over)} over your limit. ${st.next && st.next.start - min >= 15 ? `Try leaving the phone in another room until ${fmtTime(st.next.start)}.` : 'Try leaving the phone in another room for your next task.'}`,
      actions: [],
    });
  }

  // Goals that cannot be reached with what is scheduled
  const week = mondayOf(date);
  for (const g of state.goals.filter((x) => x.week === week)) {
    const p = goalProgress(state, g, date);
    if (!p.short) continue;
    const dur = p.sessions[0]?.task.dur || 45;
    let day = date, slot = findSlot(state, day, dur, min + 15);
    while (!slot && day < addDays(week, 6)) { day = addDays(day, 1); slot = findSlot(state, day, dur, wake + 60); }
    if (!slot) continue;
    msgs.push({
      id: 'goal', tone: 'calm',
      text: `“${g.title}” is at ${p.done} of ${p.target} this week and needs ${p.short} more session${p.short > 1 ? 's' : ''} on the calendar.`,
      actions: [{ label: `Add one ${relDay(day, date).toLowerCase() === 'today' ? 'today' : relDay(day, date)}, ${fmtTime(slot)}`, act: 'goal-session', id: g.id, date: day, time: slot, dur }],
    });
    break;
  }

  // Cycle
  const c = cycleInfo(state, date);
  if (c && !c.late && c.inDays > 0 && c.inDays <= 3) {
    const have = state.tasks.some((t) => /pads?|period|tampon/i.test(t.title) && t.date >= addDays(date, -7) && t.repeat === 'none');
    msgs.push({
      id: 'cycle', tone: 'calm', text: `Your period may start in about ${c.inDays} day${c.inDays > 1 ? 's' : ''}. Keep the next few days a little lighter and check your supplies.`,
      actions: have ? [] : [{ label: 'Remind me to buy some', act: 'add-supplies' }],
    });
  }

  if (evening) {
    if (!state.reviews[date]) msgs.unshift({ id: 'review', tone: 'calm', text: `You finished ${st.done} of ${st.total} today. Take one minute to close the day, then rest.`, actions: [{ label: 'Review my day', act: 'open-review' }] });
  } else if (st.total && st.done === st.total) {
    msgs.unshift({ id: 'alldone', tone: 'good', text: 'Everything on today’s map is done. Rest is part of the plan too.', actions: [] });
  } else if (!occs.length) {
    msgs.unshift({ id: 'empty', tone: 'calm', text: 'Nothing is planned today. Pick the one thing you would be glad to have finished by tonight and add it above.', actions: [] });
  }

  if (!msgs.length) {
    const star = occs.find((o) => o.task.star && !o.done);
    const text = star ? `If you only do one thing today, make it “${star.task.title}”${star.time ? ` at ${fmtTime(star.start)}` : ''}.`
      : st.missed.length ? `${st.missed.length === 1 ? `“${st.missed[0].task.title}” slipped` : `${st.missed.length} things slipped`} earlier. Pick up from now; you do not need to catch up on everything.`
        : 'Your day fits the time you have. Follow the map one block at a time.';
    msgs.push({ id: 'steady', tone: 'good', text, actions: [] });
  }
  return msgs.slice(0, 3);
}

/* ---------- sort my list ----------
   Everything on someone's mind goes in; a day that fits comes out. Deadlines decide the order,
   free time decides how much, and whatever has no date may wait. */
const LEAD_RE = /^(?:(?:and|then|also|so|plus)\s+)*(?:i\s+)?(?:(?:have|need|want|got|must|should)\s+(?:to\s+)?)?(?:do\s+(?:(?:the|my|some)\s+)?)?/i;
/** Split typed or dictated text into separate things to do. */
export function splitList(text) {
  const notDay = `(?!\\s*(?:and\\s+)?(?:(?:${DAY_RE})\\b|\\d{1,2}(?::\\d\\d)?\\s*[ap]m))`;
  let xs = text.split(new RegExp(`[\\n;]+|[.!?](?=\\s|$)|,${notDay}(?!\\d)`, 'i')).filter((x) => x.trim());
  if (xs.length === 1 || !/[\n,;]/.test(text)) xs = xs.flatMap((x) => ((x.match(/\sand\s/gi) || []).length > 1 || /\band (?:then|also|i)\b/i.test(x) ? x.split(new RegExp(`\\sand\\s${notDay}`, 'i')) : [x]));
  const seen = new Set(), out = [];
  for (const x of xs) {
    const bare = x.trim().replace(/^(?:[-*•–]|\d+\)|\[.?\])\s*/, ''), s = (bare.replace(LEAD_RE, '') || bare).trim().slice(0, 160), k = s.toLowerCase();
    if (/[\p{L}\p{N}]/u.test(s) && !seen.has(k) && out.length < 30) { seen.add(k); out.push(s); }
  }
  return out;
}
const SHORT_RE = /\b(call|text|message|email|mail|reply|pay|book|send|recharge|renew)\b/i, LONG_RE = /\b(assignment|project|report|exams?|revis(?:e|ion)|prepare|presentation|thesis|essay|interview|resume)\b/i;
/** One line of the list, with a first guess at its deadline and length. `fixed` means it came with its own time. */
export function listItem(line, settings, now = new Date()) {
  const { date: today } = clock(settings, now);
  let s = line, due = null;
  const cut = (re, date) => { if (re.test(s)) { const rest = s.replace(re, ' '); if (/[\p{L}]/u.test(rest)) { s = rest; due = date; } } };
  cut(/\b(?:some\s?day|eventually|no rush|whenever|one day|next (?:week|month|year))\b/i, null);
  cut(/\b(?:by |in )?(?:this|the) week(?:end)?\b/i, addDays(today, 6));
  cut(/\b(?:urgent(?:ly)?|asap|right now)\b/i, today);
  const p = parseQuick(s, settings, now), gave = /\d\s*(?:h|hours?|hrs?|m|mins?|minutes?)\b|\b(?:an?|one) hour\b/i.test(s);
  if (p.dateGiven) due = p.date;
  let title = p.title, was;
  do { was = title; title = title.replace(/[\s,:-]+(?:is|are|was|it's|due|before|until|till|by|on|the|for|in)$/i, ''); } while (title !== was);
  const fixed = p.repeat !== 'none' || p.times.length ? { date: p.date, times: p.times, repeat: p.repeat, days: p.repeat === 'none' ? [] : p.days } : null;
  return { id: uid(), title, cat: p.cat, due, dur: gave ? p.dur : SHORT_RE.test(title) ? 10 : LONG_RE.test(title) ? 60 : 30, fixed, move: null };
}
/** Minutes with nothing planned between `from` and half an hour before bed. */
export function freeMin(state, date, from) {
  const { wake, bed } = dayShape(state.settings), end = bed - 30, occs = occurrences(state, date).filter((o) => !o.done && !o.quick);
  let at = Math.max(from ?? 0, wake + 30), sum = 0;
  for (const o of occs) if (o.start !== null) { sum += Math.max(0, Math.min(o.start, end) - at); at = Math.max(at, o.end); }
  return Math.max(0, sum + Math.max(0, end - at) - occs.filter((o) => o.start === null).reduce((a, o) => a + o.task.dur, 0));
}
export const BIG_MIN = 120; // longer than this is done in one-hour parts
/** Give every item a day and a time. Rows: {item, group: set|today|week|wait, slots:[{date,time,dur}], tight, first} */
export function planList(state, items, now = new Date()) {
  const { date: today, min } = clock(state.settings, now), { wake, bed } = dayShape(state.settings);
  const focus = new Set(areasOf(state.settings).filter((a) => a.focus).map((a) => a.id)), soon = addDays(today, 6);
  const st = { settings: state.settings, tasks: [...state.tasks] }, over = min >= bed - 45, from = min + 10;
  const rows = [], used = {}, big = {}, base = {};
  for (const item of items.filter((x) => x.fixed)) {
    rows.push({ item, group: 'set', slots: [] });
    st.tasks.push(newTask({ title: item.title, dur: item.dur, ...item.fixed }));
  }
  const free = over ? 0 : freeMin(st, today, from);
  const room = (d) => (base[d] ??= d === today ? free : freeMin(st, d)) * (d === today ? 0.75 : 0.5);
  const place = (item, d, dur, capped) => {
    if (d === today && over) return null;
    if (capped && ((used[d] || 0) + dur > room(d) || (big[d] || 0) >= 3)) return null;
    const pause = dur >= 45 ? 15 : 0; // a short break before the next new thing
    for (const f of d === today ? [from] : [focus.has(item.cat) ? wake + 120 : wake + 630, undefined]) {
      const time = findSlot(st, d, dur, f);
      if (time) {
        st.tasks.push(newTask({ title: item.title, date: d, times: [time], dur: dur + pause }));
        used[d] = (used[d] || 0) + dur; big[d] = (big[d] || 0) + 1;
        return { date: d, time, dur };
      }
    }
    return null;
  };
  const todo = items.filter((x) => !x.fixed).map((item) => {
    const week = item.move === 'week';
    return { item, week, wait: item.move === 'wait' || (!item.move && !item.due && item.dur > QUICK_MIN),
      due: item.move === 'today' ? today : week ? (item.due > soon ? item.due : soon) : item.due };
  }).sort((a, b) => (a.due || '9').localeCompare(b.due || '9') || focus.has(b.item.cat) - focus.has(a.item.cat) || a.item.dur - b.item.dur);
  let small = 0;
  for (const { item, week, wait, due } of todo) {
    const row = { item, group: 'wait', slots: [], tight: false };
    rows.push(row);
    if (wait) continue;
    const start = week || (over && due !== today) ? addDays(today, 1) : today;
    if (item.dur <= QUICK_MIN) { // needs no slot of its own
      if (!due && small >= 3) continue;
      small++; row.slots.push({ date: start, time: null, dur: item.dur });
    } else {
      const n = item.dur >= BIG_MIN ? Math.ceil(item.dur / 60) : 1, each = n > 1 ? 60 : item.dur;
      let day = start;
      for (let i = 0; i < n; i++) {
        let got = null;
        for (const capped of [true, false]) for (let d = day; d <= due && !got; d = addDays(d, 1)) got = place(item, d, each, capped);
        if (!got) row.tight = true;
        got ||= { date: due, time: null, dur: each };
        row.slots.push(got);
        // One part a day while there are enough days left.
        if (diffDays(got.date, due) >= n - i - 1 && got.date < due) day = addDays(got.date, 1); else if (got.date > day) day = got.date;
      }
      row.slots.sort((a, b) => (a.date + (a.time || '99')).localeCompare(b.date + (b.time || '99')));
    }
    row.group = row.slots[0].date === today ? 'today' : 'week';
  }
  const starred = occurrences(state, today).some((o) => o.task.star && !o.done), first = rows.find((r) => r.group === 'today' && r.slots[0].time);
  if (first && !starred) first.first = true;
  return { rows, free, need: items.reduce((a, x) => a + x.dur, 0), over };
}
/** What to save once someone is happy with the plan. */
export function planResult(plan) {
  const tasks = [], later = [];
  for (const { item: { title, cat, dur, fixed }, group, slots, first } of plan.rows) {
    if (group === 'wait') later.push({ id: uid(), title, cat, dur });
    else if (group === 'set') tasks.push(newTask({ title, cat, dur, ...fixed }));
    else slots.forEach((s, i) => tasks.push(newTask({ title: slots.length > 1 ? `${title} (part ${i + 1} of ${slots.length})` : title, cat, dur: s.dur, date: s.date, times: s.time ? [s.time] : [], star: !!first && i === 0 })));
  }
  return { tasks, later };
}

/* ---------- my own day ----------
   People build their day themselves, from waking up to sleeping. A block is one thing they do:
   {id, title, cat, times, dur, days}. No times means any time that day. */
export const ROUTINES = { same: 'The same every day', split: 'Weekends are different', change: 'My days keep changing' };
export const ALL_DAYS = [1, 2, 3, 4, 5, 6, 0];
const routinesNow = (state, today) => state.tasks.filter((t) => t.repeat !== 'none' && (!t.until || t.until >= today));
const daysOf = (t) => (t.repeat === 'daily' ? [...ALL_DAYS] : ALL_DAYS.filter((d) => t.days.includes(d)));
export const toBlock = (t) => ({ id: t.id, title: t.title, cat: t.cat, times: [...t.times], dur: t.dur, days: daysOf(t), ...(t.trip ? { trip: t.trip } : {}) });
export const dayBlocks = (state, today) => routinesNow(state, today).map(toBlock);
/** One day view from wake up to bedtime: blocks in order, with the open time between them and what overlaps. */
export function dayRows(blocks, settings, days) {
  const { wake, bed } = dayShape(settings), mine = blocks.filter((b) => b.days.some((d) => days.includes(d)));
  const timed = mine.filter((b) => b.times.length === 1).map((b) => { const start = dayMin(b.times[0], settings); return { block: b, start, end: start + b.dur }; }).sort((a, b) => a.start - b.start || b.end - a.end);
  const rows = []; let at = wake, filled = 0;
  for (const r of timed) {
    if (r.start - at >= 15) rows.push({ gap: r.start - at, start: at, end: r.start });
    const hit = timed.find((o) => o !== r && o.start < r.end && o.end > r.start && o.block.days.some((d) => r.block.days.includes(d)));
    rows.push({ ...r, hit: hit?.block.title || null });
    filled += Math.max(0, r.end - Math.max(at, r.start)); at = Math.max(at, r.end);
  }
  if (bed - at >= 15) rows.push({ gap: bed - at, start: at, end: bed });
  return { rows, loose: mine.filter((b) => b.times.length !== 1), filled, awake: bed - wake };
}
/* ---------- important dates ----------
   Exams, holidays, birthdays: {id, title, kind, from, to, yearly}. They last whole days and are never ticked. */
export const DATE_KINDS = { exam: ['Exams', 'red'], due: ['Important date', 'indigo'], holiday: ['Holiday or trip', 'mint'], birthday: ['Birthday', 'food'] };
/** The time this date happens that is running or next on `day`. Null when it is over for good. */
export function nextDate(x, day) {
  const len = diffDays(x.from, x.to); let from = x.from;
  if (x.yearly) for (let y = Math.max(+x.from.slice(0, 4), +day.slice(0, 4) - 1); ; y++) {
    const m = +x.from.slice(5, 7) - 1; let d = new Date(y, m, +x.from.slice(8), 12);
    if (d.getMonth() !== m) d = new Date(y, m + 1, 0, 12); // 29 February, in a year without one
    from = iso(d); if (addDays(from, len) >= day) break;
  }
  const to = addDays(from, len);
  return to < day ? null : { ...x, from, to, total: len + 1, inDays: diffDays(day, from), day: diffDays(from, day) + 1 };
}
export const datesOn = (state, day) => state.dates.map((x) => nextDate(x, day)).filter((x) => x && x.from <= day).sort((a, b) => (a.from < b.from ? -1 : 1));
export const comingDates = (state, today, days = 400) => state.dates.map((x) => nextDate(x, today)).filter((x) => x && x.inDays <= days).sort((a, b) => (a.from === b.from ? 0 : a.from < b.from ? -1 : 1));
export function dateText(x) {
  if (x.inDays > 1) return `${x.inDays} days to go`;
  if (x.inDays === 1) return 'Tomorrow';
  return x.total === 1 ? 'Today' : x.day === x.total ? 'Last day' : `Day ${x.day} of ${x.total}`;
}
/** Study time that runs from today until the last day, and ends by itself. `want` is {time, dur} or null. */
export function planStudy(state, x, want, today) {
  const old = state.tasks.find((t) => t.id === x.study), next = nextDate(x, today), title = `Study for ${x.title}`.slice(0, 120);
  const times = want?.time ? [want.time] : [];
  if (old && want && next && old.dur === want.dur && old.times.join() === times.join()) { old.until = next.to; old.title = title; return; }
  const did = old && doneThat(old, today);
  if (old) { removeTask(state, old.id, today); if (did) old.until = today; }
  delete x.study;
  const from = did ? addDays(today, 1) : today;
  if (!want || !next || from > next.to) return;
  const t = newTask({ title, cat: 'study', date: from, repeat: 'daily', times, dur: want.dur, until: next.to });
  state.tasks.push(t); x.study = t.id;
  state.settings.hiddenAreas = state.settings.hiddenAreas.filter((c) => c !== 'study');
}
export const dateMin = (settings) => dayShape(settings).bed - 120;
/** A nudge two hours before bed on the evening before. */
export const dateNews = (x) => ({ title: `${x.title}: ${x.total > 1 ? 'starts ' : ''}tomorrow`, body: x.kind === 'exam' ? 'Pack what you need and sleep well. You have got this.' : x.kind === 'birthday' ? 'Think of something nice tonight.' : 'Just so it does not surprise you.' });
export function dateAlarms(state, now = new Date()) {
  const { date } = clock(state.settings, now);
  return state.dates.map((x) => nextDate(x, addDays(date, 1))).filter((x) => x && x.inDays >= 0 && x.inDays < 60).map((x) => {
    const at = fromIso(addDays(x.from, -1)); at.setHours(0, dateMin(state.settings), 0, 0);
    return { id: 'date', key: '', at, ...dateNews(x) };
  }).filter((a) => a.at > now);
}

/* ---------- to-do ----------
   Things with no day yet live in state.later. Ticked, one becomes a finished task of that day, so it counts everywhere. */
export function tickTodo(state, id, today) {
  const x = state.later.find((y) => y.id === id); if (!x) return null;
  state.later = state.later.filter((y) => y !== x);
  const t = newTask({ title: x.title, cat: x.cat, dur: x.dur, date: today, todo: true, done: { [`${today}#0`]: true } });
  state.tasks.push(t); return t;
}
export function untickTodo(state, id) {
  const t = state.tasks.find((y) => y.id === id && y.todo); if (!t) return;
  state.tasks = state.tasks.filter((y) => y !== t);
  state.later.push({ id: uid(), title: t.title, cat: t.cat, dur: t.dur });
}
/** Give a to-do a day, and a time if there is one. */
export function planTodo(state, id, date, time) {
  const x = state.later.find((y) => y.id === id); if (!x) return;
  state.later = state.later.filter((y) => y !== x);
  state.tasks.push(newTask({ title: x.title, cat: x.cat, dur: x.dur, date, times: time ? [time] : [] }));
}
export const doneTodos = (state, today) => state.tasks.filter((t) => t.todo && t.done[`${t.date}#0`] && t.date > addDays(today, -7)).reverse();
/** What was ticked on one day: each thing once, with how often, and the planned minutes behind it. */
export function doneOn(state, date) {
  const items = new Map(); let n = 0, min = 0;
  for (const o of occurrences(state, date)) {
    if (!o.done) continue;
    const x = items.get(o.task) || { title: o.task.title, cat: o.task.cat, n: 0 };
    x.n++; n++; items.set(o.task, x); if (o.task.dur > QUICK_MIN && !o.task.todo) min += o.task.dur;
  }
  return { items: [...items.values()], n, min };
}
/** The same block on weekdays and weekends is one routine, not two. */
export function joinBlocks(blocks) {
  const out = [];
  for (const b of blocks) {
    const same = out.find((x) => x.title.toLowerCase() === b.title.toLowerCase() && x.cat === b.cat && x.dur === b.dur && x.times.join() === b.times.join() && !(x.id && b.id));
    if (same) { same.days = ALL_DAYS.filter((d) => same.days.includes(d) || b.days.includes(d)); same.id ||= b.id; } else out.push({ ...b, days: [...b.days] });
  }
  return out;
}
/** Take a block off some days. It disappears once no day is left. */
export const dropDays = (blocks, i, days) => blocks.flatMap((b, j) => { const left = j === i ? b.days.filter((d) => !days.includes(d)) : b.days; return left.length ? [j === i ? { ...b, days: left } : b] : []; });
/** Save the day someone built. What they did before stays in their history. Returns the new tasks. */
export function applyDay(state, blocks, today) {
  const fresh = [], same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const add = (b, x = {}) => { const t = newTask({ title: b.title, cat: b.cat, dur: b.dur, times: b.times, date: today, repeat: b.days.length === 7 ? 'daily' : 'weekly', days: b.days.length === 7 ? [] : b.days, goalId: b.aim || null, ...(b.trip ? { trip: b.trip } : {}), ...x }); fresh.push(t); return t; };
  const old = new Map(routinesNow(state, today).map((t) => [t.id, t]));
  for (const b of blocks) {
    const t = old.get(b.id);
    if (!t) { add(b); continue; }
    old.delete(b.id);
    if (same(t.times, b.times) && t.dur === b.dur && same(daysOf(t), b.days)) { t.title = b.title; t.cat = b.cat; if (b.trip) t.trip = b.trip; continue; }
    // A changed time starts fresh from today, so earlier days keep the shape they really had.
    const was = t.id;
    const done = Object.fromEntries(Object.entries(t.done).filter(([k]) => k.startsWith(today) && +k.slice(11) < Math.max(1, b.times.length)));
    add(b, { done, star: t.star, note: t.note, remind: t.remind, goalId: b.aim || t.goalId, until: t.until });
    for (const x of state.dates) { if (x.pause) x.pause = x.pause.map((id) => (id === was ? fresh.at(-1).id : id)); if (x.study === was) x.study = fresh.at(-1).id; }
    for (const k of Object.keys(t.done)) if (k.startsWith(today)) delete t.done[k];
    removeTask(state, t.id, today);
  }
  for (const id of old.keys()) removeTask(state, id, today);
  state.tasks.push(...fresh);
  return fresh;
}

/* ---------- one-tap tasks ---------- */
const CHORES = {
  home: ['Wash the dishes', 'Do the laundry', 'Take out the trash', 'Pay the bills', 'Buy vegetables'], food: ['Cook dinner'],
  work: ['Reply to emails'], study: ['Revise my notes'], job: ['Apply to one job'], health: ['Go for a walk'], personal: ['Call family'],
};
/** Short tasks to add with one tap: what this person adds most often, then common chores from their areas. */
export function quickPicks(state, date, max = 6) {
  const busy = new Set(state.tasks.filter((t) => occursOn(t, date) || (t.repeat === 'none' && t.date > date)).map((t) => t.title.toLowerCase()));
  const seen = new Map();
  for (const t of state.tasks) {
    if (t.repeat !== 'none' || t.goalId) continue;
    const k = t.title.toLowerCase(), x = seen.get(k) || { n: 0 };
    seen.set(k, { title: t.title, cat: t.cat, dur: t.dur, n: x.n + 1 });
  }
  const mine = [...seen.values()].filter((x) => x.n > 1).sort((a, b) => b.n - a.n);
  const lists = areasOf(state.settings).filter((a) => !a.hidden && CHORES[a.id]).map((a) => CHORES[a.id].map((title) => ({ title, cat: a.id, dur: 20 })));
  const common = [0, 1, 2, 3].flatMap((i) => lists.map((l) => l[i]).filter(Boolean));
  const out = [];
  for (const x of [...mine, ...common]) {
    const k = x.title.toLowerCase();
    if (out.length < max && !busy.has(k)) { busy.add(k); out.push({ title: x.title, cat: x.cat, dur: x.dur }); }
  }
  return out;
}

/** The newer version's number, or null. `build` is this app's own number, `tag` the latest release, like v1.0.14. */
export function newerVersion(build, tag) {
  const m = /^v(\d+\.\d+\.(\d+))$/.exec(tag || '');
  return m && +build > 0 && +m[2] > +build ? m[1] : null;
}

/* ---------- calendar file (.ics) so the phone can ring ---------- */
const icsEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
function fold(line) {
  const enc = new TextEncoder(); let out = '', cur = '', size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 73) { out += cur + '\r\n '; cur = ''; size = 0; }
    cur += ch; size += n;
  }
  return out + cur;
}
export function buildIcs(state, now = new Date()) {
  const { roll } = dayShape(state.settings);
  const today = clock(state.settings, now).date;
  const stamp = now.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const shift = (time) => (toMin(time) < roll ? 1 : 0); // after-midnight times fall on the next calendar date
  const dt = (date, time) => `${addDays(date, shift(time)).replace(/-/g, '')}T${time.replace(':', '')}00`;
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Bevy//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Bevy'];
  const event = (id, t, date, time, extra = []) => L.push('BEGIN:VEVENT', `UID:${id}@bevy`, `DTSTAMP:${stamp}`,
    `DTSTART:${dt(date, time)}`, `DURATION:PT${t.dur}M`, `SUMMARY:${icsEsc(t.title)}`, `CATEGORIES:${icsEsc(areaName(state.settings, t.cat))}`,
    ...(t.note ? [`DESCRIPTION:${icsEsc(t.note)}`] : []), ...extra,
    ...(t.remind ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsEsc(t.title)}`, 'TRIGGER:PT0M', 'END:VALARM'] : []), 'END:VEVENT');
  let count = 0;
  for (const t of state.tasks) {
    t.times.forEach((time, i) => {
      if (t.repeat === 'none') {
        const key = `${t.date}#${i}`;
        if (t.date < today || t.done[key]) return;
        event(`${t.id}-${i}`, t, t.date, t.moved[key] || time); count++;
        return;
      }
      let start = t.date > today ? t.date : today;
      for (let k = 0; k < 8 && !(t.repeat === 'daily' || t.days.includes(dow(start))); k++) start = addDays(start, 1);
      if ((t.until && start > t.until) || (t.repeat === 'weekly' && !t.days.length)) return;
      const until = t.until ? `;UNTIL=${dt(t.until, time)}` : '';
      const rule = t.repeat === 'daily' ? `RRULE:FREQ=DAILY${until}`
        : `RRULE:FREQ=WEEKLY${until};BYDAY=${t.days.map((d) => DAYS[(d + shift(time)) % 7]).join(',')}`;
      const moved = Object.entries(t.moved).filter(([k]) => k.endsWith(`#${i}`) && k.slice(0, 10) >= start && !t.skip[k.slice(0, 10)]);
      const off = [];
      for (const x of state.dates) if (x.pause?.includes(t.id)) { const n = nextDate(x, start); if (n) for (let d = n.from; d <= n.to; d = addDays(d, 1)) if (d >= start && occursOn(t, d)) off.push(d); }
      const ex = [...new Set([...Object.keys(t.skip).filter((d) => d >= start), ...off])].concat(moved.map(([k]) => k.slice(0, 10)));
      event(`${t.id}-${i}`, t, start, time, [rule, ...ex.map((d) => `EXDATE:${dt(d, time)}`)]); count++;
      moved.forEach(([k, v]) => { event(`${t.id}-${i}-${k.slice(0, 10)}`, t, k.slice(0, 10), v); count++; });
    });
  }
  for (const d of state.dates) { // whole days; the end is the day after, as calendars expect
    if (!d.yearly && d.to < today) continue;
    L.push('BEGIN:VEVENT', `UID:${d.id}-day@bevy`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${d.from.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${addDays(d.to, 1).replace(/-/g, '')}`, `SUMMARY:${icsEsc(d.title)}`, ...(d.yearly ? ['RRULE:FREQ=YEARLY'] : []), 'TRANSP:TRANSPARENT', 'END:VEVENT'); count++;
  }
  L.push('END:VCALENDAR');
  return { text: L.map(fold).join('\r\n') + '\r\n', count };
}

/* ---------- saved data ---------- */
/** Colour sets a person can choose. The colours themselves are in the stylesheet. */
export const LOOKS = { sunrise: 'Sunrise', sunny: 'Sunny', ocean: 'Ocean', berry: 'Berry', fresh: 'Fresh' };
export const DEFAULT_SETTINGS = { name: '', wake: '06:30', bed: '22:30', focusHours: 8, cycleOn: false, cycleLen: 28, periodLen: 5, theme: 'auto', look: 'sunrise', notify: false, notifyAsked: false, ready: false, lastBackup: null, areas: [], hiddenAreas: [], screenLimit: 180, recapSeen: null, cheer: true, howSeen: false, win: null, routine: '' };
export const emptyState = () => ({ v: 1, settings: { ...DEFAULT_SETTINGS, story: { day: '', off: '', month: '' }, areas: [], hiddenAreas: [] }, tasks: [], later: [], goals: [], aims: [], dates: [], sleep: {}, screen: {}, periods: [], reviews: {} });

/** Accept only well-formed data, so a damaged backup cannot break the app. Throws if it is not a backup at all. */
export function normalize(raw) {
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tasks) || !raw.settings) throw new Error('This file is not a Bevy backup.');
  const isT = (x) => typeof x === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x);
  const isD = (x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && iso(fromIso(x)) === x;
  const num = (x, lo, hi, d) => (Number.isFinite(+x) && x !== null && x !== '' ? Math.min(hi, Math.max(lo, Math.round(+x))) : d);
  const str = (x, n) => String(x ?? '').slice(0, n);
  const idOk = (x) => (typeof x === 'string' && /^[\w-]{1,40}$/.test(x) ? x : uid());
  const keep = (o, kOk, vOk) => Object.fromEntries(Object.entries(obj(o)).filter(([k, v]) => kOk(k) && vOk(v)));
  const occKey = (k) => isD(k.slice(0, 10)) && /^#\d+$/.test(k.slice(10));
  const s = obj(raw.settings), D = DEFAULT_SETTINGS;
  const list = (x) => (Array.isArray(x) ? x.filter((y) => y && typeof y === 'object') : []);
  const areas = [];
  for (const a of list(s.areas)) {
    const id = idOk(a.id), name = str(a.name, 30).trim();
    if (name && !areas.some((x) => x.id === id)) areas.push({ id, name, tint: TINTS.includes(a.tint) ? a.tint : 'personal', focus: !!a.focus });
  }
  const known = new Set([...Object.keys(CATS), ...areas.map((a) => a.id)]), catOk = (c) => (known.has(c) ? c : c === 'grocery' ? 'home' : 'personal');
  // BEVY once had a groceries page. What was still on that list now waits under "Sort my list".
  const buy = []; let line = '';
  for (const g of list(raw.groceries)) if (g.name && !g.done) { const n = str(g.name, 80); if (line && line.length + n.length > 110) { buy.push(line); line = ''; } line += (line ? ', ' : 'Buy ') + n; }
  if (line) buy.push(line);
  const wake = isT(s.wake) ? s.wake : D.wake, bed = isT(s.bed) && s.bed !== wake ? s.bed : D.bed;
  return {
    v: 1,
    settings: {
      name: str(s.name, 40), wake, bed,
      focusHours: num(s.focusHours, 1, 16, 8), screenLimit: num(s.screenLimit, 30, 960, 180), cycleOn: !!s.cycleOn, cycleLen: num(s.cycleLen, 15, 60, 28), periodLen: num(s.periodLen, 1, 12, 5),
      theme: ['auto', 'light', 'dark'].includes(s.theme) ? s.theme : 'auto', look: Object.hasOwn(LOOKS, s.look) ? s.look : 'sunrise', notify: !!s.notify, notifyAsked: !!s.notifyAsked, ready: !!s.ready, lastBackup: isD(s.lastBackup) ? s.lastBackup : null,
      story: { day: str(obj(s.story).day, 3000), off: str(obj(s.story).off, 3000), month: str(obj(s.story).month, 3000) },
      routine: Object.hasOwn(ROUTINES, s.routine) ? s.routine : '',
      howSeen: !!s.howSeen, cheer: s.cheer !== false, win: isD(obj(s.win).date) && s.win.title ? { date: s.win.date, title: str(s.win.title, 120), cat: catOk(s.win.cat) } : null,
      recapSeen: /^\d{4}-(0[1-9]|1[0-2])$/.test(s.recapSeen) ? s.recapSeen : null,
      areas, hiddenAreas: Object.keys(CATS).filter((c) => c !== 'personal' && Array.isArray(s.hiddenAreas) && s.hiddenAreas.includes(c)),
    },
    tasks: list(raw.tasks).filter((t) => isD(t.date) && t.title).map((t) => {
      const days = (Array.isArray(t.days) ? t.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d < 7);
      return {
        id: idOk(t.id), title: str(t.title, 120), cat: catOk(t.cat), date: t.date,
        times: (Array.isArray(t.times) ? t.times : []).filter(isT).slice(0, 24), dur: num(t.dur, 1, 720, 30),
        repeat: t.repeat === 'daily' || (t.repeat === 'weekly' && days.length) ? t.repeat : 'none', days,
        until: isD(t.until) ? t.until : null, goalId: t.goalId ? idOk(t.goalId) : null, star: !!t.star, ...(t.todo ? { todo: true } : {}), ...(['to', 'home', 'none'].includes(t.trip) ? { trip: t.trip } : {}), remind: t.remind !== false, note: str(t.note, 1000),
        done: keep(t.done, occKey, Boolean), skip: keep(t.skip, isD, Boolean), moved: keep(t.moved, occKey, isT),
      };
    }),
    later: [...buy.map((title, i) => ({ id: `buy${i}`, title, cat: 'home', dur: 30 })), ...list(raw.later).filter((x) => x.title)].map((x) => ({ id: idOk(x.id), title: str(x.title, 120), cat: catOk(x.cat), dur: num(x.dur, 1, 720, 30) })),
    goals: list(raw.goals).filter((g) => isD(g.week) && g.title).map((g) => ({ id: idOk(g.id), title: str(g.title, 120), cat: catOk(g.cat), week: g.week, target: num(g.target, 1, 50, 1) })),
    aims: list(raw.aims).filter((a) => isD(a.start) && a.title).map((a) => ({ id: idOk(a.id), title: str(a.title, 120), cat: catOk(a.cat), start: a.start, target: num(a.target, 1, 400, 12), reached: isD(a.reached) ? a.reached : null })),
    dates: list(raw.dates).filter((x) => isD(x.from) && x.title).map((x) => ({ id: idOk(x.id), title: str(x.title, 80), kind: Object.hasOwn(DATE_KINDS, x.kind) ? x.kind : 'due', from: x.from, to: isD(x.to) && x.to >= x.from && diffDays(x.from, x.to) < 366 ? x.to : x.from, yearly: !!x.yearly, ...(Array.isArray(x.pause) && x.pause.length ? { pause: x.pause.map(idOk) } : {}), ...(x.study ? { study: idOk(x.study) } : {}) })),
    sleep: Object.fromEntries(Object.entries(obj(raw.sleep)).filter(([k, v]) => isD(k) && v && isT(v.bed) && isT(v.wake)).map(([k, v]) => [k, { bed: v.bed, wake: v.wake, q: num(v.q, 1, 3, 2) }])),
    screen: Object.fromEntries(Object.entries(obj(raw.screen)).filter(([k, v]) => isD(k) && Number.isFinite(v)).map(([k, v]) => [k, num(v, 0, 1440, 0)])),
    periods: [...new Set((Array.isArray(raw.periods) ? raw.periods : []).filter(isD))].sort(),
    reviews: Object.fromEntries(Object.entries(obj(raw.reviews)).filter(([k, v]) => isD(k) && v).map(([k, v]) => [k, { mood: num(v.mood, 1, 4, 3), win: str(v.win, 300) }])),
  };
}

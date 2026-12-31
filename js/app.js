import * as L from './logic.js';
import * as F from './life.js';

const KEY = 'bevy.v1';
const OLD_KEY = 'daymap.v1'; // the app's first name
// Inside the Android app these are the phone's own features. Null on the website.
const native = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins : null;
const APK = 'https://github.com/SrushtiSriDatta/BEVY/releases/latest/download/BEVY.apk';
const LATEST = 'https://api.github.com/repos/SrushtiSriDatta/BEVY/releases/latest';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- state ---------- */
let damaged = false; // the saved days could not be read
function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY);
    if (raw) return L.normalize(JSON.parse(raw));
  } catch (e) {
    console.error(e);
    damaged = !!raw;
    try { if (raw) localStorage.setItem(`${KEY}.damaged`, raw); } catch { /* storage is off */ }
  }
  return L.emptyState();
}
let state = load();
const ui = { view: 'today', calMonth: null, calDay: null, goalWeek: null, showEarlier: false, mapSpan: 'day', mapFold: new Set(), screenApps: [], screenAllowed: false, whole: false, moreTips: false, setup: null, recap: null, recapSpan: 'month', recapWeek: null, allWins: false, sort: null, version: null, update: null };

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); queueAlarms(); return true; } catch (e) {
    console.error(e);
    toast('Could not save. Your browser is blocking storage or it is full.');
    return false;
  }
}
/** Change state, save, redraw. With a message, offers Undo. */
function commit(fn, msg, undo = true) {
  const before = JSON.stringify(state);
  fn();
  const ok = save();
  render();
  if (msg && ok) toast(msg, undo ? () => { state = L.normalize(JSON.parse(before)); save(); render(); } : null);
}
const today = () => L.clock(state.settings).date;
const findTask = (id) => state.tasks.find((t) => t.id === id);

/* ---------- small pieces ---------- */
const PATHS = {
  today: '<path d="M6 21V14h12V7H9V3"/><circle cx="6" cy="21" r="1.6"/><circle cx="9" cy="3.4" r="1.6"/>',
  map: '<circle cx="12" cy="12" r="3"/><circle cx="4.5" cy="5" r="1.8"/><circle cx="19.5" cy="5" r="1.8"/><circle cx="4.5" cy="19" r="1.8"/><circle cx="19.5" cy="19" r="1.8"/><path d="M9.8 9.8L6 6.4M14.2 9.8L18 6.4M9.8 14.2L6 17.6M14.2 14.2l3.8 3.4"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 2.8V7M16 2.8V7"/>',
  goals: '<path d="M5 21V4M5 4.5h12.5l-3 4 3 4H5"/>',
  wellbeing: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
  recap: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z"/>',
  todo: '<path d="M4 6.5l1.8 1.8L9 5M4 16.5l1.8 1.8L9 15M13 7h7M13 17h7"/>',
  sort: '<path d="M4 6h16M4 12h10M4 18h5"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21.5h4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  more: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  alert: '<path d="M12 4l9 16H3zM12 10v4M12 17v.1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const icon = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;
/** A length of time or a count with the numbers large: the one hero on a screen. */
const big = (s) => `<p class="big">${esc(s).replace(/\d+/g, '<b>$&</b>')}</p>`;
const area = (id) => esc(L.areaName(state.settings, id));
const catField = (sel) => `<div class="area-pick"><label>Area <select name="cat">${L.areasOf(state.settings).filter((a) => !a.hidden || a.id === sel).map((a) => `<option value="${a.id}"${a.id === sel ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}<option value="+new">Create a new area…</option></select></label>
  <label class="new-area" hidden>Name of the new area <input name="newArea" maxlength="30" placeholder="Garden, Music, Prayer"></label></div>`;
/** The chosen area's id, creating it first if the person typed a new one. Call inside commit. */
const pickCat = (fd) => (fd.get('cat') === '+new' ? L.addArea(state.settings, { name: fd.get('newArea') }) : fd.get('cat'));
const dayToggles = (name, sel = []) => `<div class="days">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label><input type="checkbox" name="${name}" value="${d}"${sel.includes(d) ? ' checked' : ''}><span>${L.DAY_NAMES[d].slice(0, 3)}</span></label>`).join('')}</div>`;

let toastTimer;
function toast(msg, undo, label = 'Undo', ms = undo ? 7000 : 4000) {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button type="button">${label}</button>` : ''}`;
  // A modal dialog covers the page, so the message has to live inside it to be seen.
  (($('#dlg').open && $('#dlg')) || document.body).append(el);
  el.classList.add('show');
  if (undo) $('button', el).onclick = () => { el.classList.remove('show'); undo(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

/* ---------- timeline ---------- */
function rowHtml(o, live) {
  const t = o.task;
  const isNow = live?.current === o;
  const late = live && live.missed.includes(o);
  if (o.trip) return `<li class="row trip${isNow ? ' now' : ''}"><span class="row-time">${L.fmtTime(o.start)}</span><i class="way"></i><button type="button" class="row-main" data-act="edit" data-id="${t.id}" data-date="${o.date}"><span class="row-title">${esc(t.title)}</span><span class="row-meta">${L.fmtDur(t.dur)}, there by ${L.fmtTime(o.end)}</span></button></li>`;
  const time = o.start !== null ? L.fmtTime(o.start) : '';
  const meta = [area(t.cat), o.start !== null && !o.quick ? L.fmtDur(t.dur) : '', late ? 'not done yet' : ''].filter(Boolean).join(', ');
  return `<li class="row cat-${t.cat}${o.done ? ' done' : ''}${o.quick ? ' quick' : ''}${isNow ? ' now' : ''}">
    <span class="row-time">${time}</span>
    <button type="button" class="stop" data-act="toggle" data-id="${t.id}" data-key="${o.key}" aria-pressed="${o.done}" aria-label="${esc(t.title)}${time ? ` at ${time}` : ''}, done">${icon('check')}</button>
    <button type="button" class="row-main" data-act="edit" data-id="${t.id}" data-date="${o.date}">
      <span class="row-title">${esc(t.title)}${t.star ? '<em class="star">Most important</em>' : ''}</span><span class="row-meta">${meta}</span>
    </button>
    ${live && !o.done && !o.quick ? `<button type="button" class="btn small did" data-act="did" data-id="${t.id}" data-key="${o.key}" aria-label="${esc(t.title)}, done">${icon('check')}Done</button>` : ''}
  </li>`;
}

function timeline(date) {
  const live = date === today() ? L.dayStatus(state) : null;
  const occs = live ? live.occs : L.occurrences(state, date);
  const { wake, bed } = L.dayShape(state.settings);
  const timed = occs.filter((o) => o.start !== null);
  const loose = occs.filter((o) => o.start === null);
  const rows = [];
  const post = (min, label) => `<li class="row post"><span class="row-time">${L.fmtTime(min)}</span><i class="end"></i><span class="row-main">${label}</span></li>`;
  let free = wake, placedNow = !live, bedDone = false, waiting = null;
  const gap = (to) => {
    waiting = null;
    if (live && !placedNow && live.min > free) { waiting = to; return; } // belongs after the "now" marker
    const from = Math.ceil(Math.max(free, live ? live.min : 0) / 5) * 5;
    if (date >= today() && to - from >= 45) rows.push(`<li class="row gap"><span class="row-time"></span><i></i><button type="button" class="row-main" data-act="add-at" data-date="${date}" data-time="${L.toTime(from)}">${L.fmtDur(to - from)} free. Add something</button></li>`);
  };
  const pushNow = () => {
    placedNow = true;
    rows.push(`<li class="nowline"><span class="row-time">${L.fmtTime(live.min)}</span><i></i><span>Now</span></li>`);
    if (waiting) gap(waiting);
  };
  const early = timed.filter((o) => o.start < wake);
  const rest = timed.filter((o) => o.start >= wake);
  let folded = 0; // leading rows that are already behind us
  const past = (o) => { if (live && live.current !== o && (o.done ? o.start : o.end) <= live.min && folded === rows.length - 1) folded++; };
  for (const o of early) { if (!placedNow && live.min < o.start) pushNow(); rows.push(rowHtml(o, live)); past(o); }
  if (!placedNow && live.min < wake) pushNow();
  rows.push(post(wake, 'Wake up'));
  if (live && live.min >= wake && folded === rows.length - 1) folded++;
  const blocks = rest.filter((o) => !o.quick && o.start < bed);
  const nextBlock = (from) => blocks.find((o) => o.start >= from)?.start ?? bed;
  gap(nextBlock(wake));
  for (const o of rest) {
    if (!bedDone && o.start >= bed) { if (!placedNow && live.min < bed) pushNow(); rows.push(post(bed, 'Bedtime')); bedDone = true; }
    if (!placedNow && live.min < o.start) pushNow();
    rows.push(rowHtml(o, live)); past(o);
    if (!o.quick && !bedDone) { free = Math.max(free, o.end); gap(blocks[blocks.indexOf(o) + 1]?.start ?? bed); }
  }
  if (!bedDone) {
    if (!placedNow && live.min < bed) pushNow();
    rows.push(post(bed, 'Bedtime'));
  }
  if (!placedNow) pushNow();
  if (folded > 3) {
    const open = live.missed.length;
    const done = timed.filter((o) => o.done && o.start <= live.min).length;
    const label = ui.showEarlier ? 'Hide earlier today' : `Earlier today: ${done} done${open ? `, ${open} not done` : ''}. Show`;
    if (!ui.showEarlier) rows.splice(0, folded);
    rows.unshift(`<li class="row fold"><span class="row-time"></span><i></i><button type="button" class="row-main" data-act="earlier" aria-expanded="${ui.showEarlier}">${label}</button></li>`);
  }
  return `<ol class="line">${rows.join('')}</ol>${loose.length ? `<h3>Any time</h3><ul class="line loose">${loose.map((o) => rowHtml(o, live)).join('')}</ul>` : ''}`;
}

function ribbon(st) {
  const { wake, bed, awake } = L.dayShape(state.settings);
  const pos = (m) => Math.min(100, Math.max(0, ((m - wake) / awake) * 100));
  const blocks = st.occs.filter((o) => o.start !== null && o.end > wake && o.start < bed).map((o) => {
    const l = pos(o.start), w = pos(o.end) - l;
    return `<i class="cat-${o.task.cat}${o.done ? ' done' : ''}${o.quick ? ' quick' : ''}" style="left:${l.toFixed(2)}%;width:${w.toFixed(2)}%"></i>`;
  }).join('');
  const ticks = [];
  for (let h = Math.ceil((wake + 30) / 180) * 180; h <= bed - 30; h += 180) ticks.push(`<span style="left:${pos(h).toFixed(2)}%">${L.fmtTime(h).replace(':00', '')}</span>`);
  const inDay = st.min >= wake && st.min <= bed;
  return `<div class="ribbon" aria-hidden="true"><div class="track">${blocks}${inDay ? `<b style="left:${pos(st.min).toFixed(2)}%"></b>` : ''}</div><div class="ticks">${ticks.join('')}</div></div>`;
}

const quickForm = (date) => `<form class="quick-add" data-form="quick" data-date="${date || ''}" autocomplete="off">
  <label for="qa">${date ? `Add a task for ${esc(L.relDay(date, today()).replace(/^T/, 't').replace(/^Y/, 'y').replace(/^t(uesday|hursday|ue|hu)/, 'T$1'))}` : 'Add a task in your own words'}</label>
  <div><input id="qa" name="q" maxlength="160" placeholder="${date ? 'Dentist 4pm for 1 hour' : 'Buy vegetables tomorrow 6pm'}" enterkeyhint="done"><button class="btn primary">Add</button></div>
  <p class="preview" id="qa-preview" aria-live="polite"></p></form>`;

function nowCard(st) {
  const { bed } = L.dayShape(state.settings);
  const o = st.current;
  if (o?.trip) return `<section class="now-card" aria-label="Right now"><p class="now-when">Now, until ${L.fmtTime(o.end)}</p><h2>${esc(o.task.title)}</h2>${big(`${L.fmtDur(o.end - st.min)} left`)}
    <p>${st.next ? `Next: ${esc(st.next.task.title)} at ${L.fmtTime(st.next.start)}` : ''}</p><p>Nothing to tick here. This time is yours: music, a podcast, or just the window.</p></section>`;
  if (o) {
    const pct = Math.round(((st.min - o.start) / o.task.dur) * 100);
    return `<section class="now-card" aria-label="Right now">
      <p class="now-when">Now, until ${L.fmtTime(o.end)}</p><h2>${esc(o.task.title)}</h2>${big(`${L.fmtDur(o.end - st.min)} left`)}
      <div class="bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
      ${st.next ? `<p>Next: ${esc(st.next.task.title)} at ${L.fmtTime(st.next.start)}</p>` : ''}
      <div class="btns"><button type="button" class="btn sun" data-act="toggle" data-id="${o.id}" data-key="${o.key}">${icon('check')}I finished this</button>
      ${o.quick ? '' : `<button type="button" class="btn ghost" data-act="later" data-id="${o.id}" data-key="${o.key}">Do it later</button>`}</div></section>`;
  }
  const n = st.next;
  const until = n ? n.start : bed;
  const filler = st.missed.filter((x) => x.task.dur <= until - st.min).at(-1) || st.anytime.find((x) => x.task.dur <= until - st.min);
  const free = st.min < bed && until > st.min ? L.fmtDur(until - st.min) : '', head = st.min >= bed ? 'Time to sleep' : free ? 'Free time' : 'Free now';
  return `<section class="now-card" aria-label="Right now">
    <p class="now-when">Now, ${L.fmtTime(st.min)}</p><h2>${head}</h2>${free ? big(free) : ''}
    <p>${n ? `Next: ${esc(n.task.title)} at ${L.fmtTime(n.start)}` : 'Nothing else has a set time today.'}</p>
    ${filler && st.min < bed ? `<p>Good moment for “${esc(filler.task.title)}”.</p><div class="btns"><button type="button" class="btn sun" data-act="start-now" data-id="${filler.id}" data-key="${filler.key}">Start it now</button></div>` : ''}</section>`;
}

/** Until the first tick: how a day with BEVY works. */
function howHtml(st) {
  if (state.settings.howSeen || !st.total || state.tasks.some((t) => Object.keys(t.done).length)) return '';
  return `<section class="how"><h2>Marking work done</h2><ol><li>Do the thing, the way you always do.</li><li>Tap <span class="did-pic">${icon('check')}Done</span> next to it. The circle fills with colour.</li><li>Forgot? When its time is over, I ask “Did you do this?” and one tap settles it.</li></ol><p>Everything you tick is counted for you in <a href="#recap">Review</a>.</p><button type="button" class="btn small" data-act="how-ok">Got it</button></section>`;
}
function mentorHtml(st) {
  const attrs = (a) => Object.entries(a).filter(([k]) => k !== 'label').map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
  // Things that slipped have their own card with buttons, so do not say it twice.
  const all = L.mentor(state).filter((m) => (m.id !== 'steady' || !st.missed.length) && (!['review', 'alldone'].includes(m.id) || !cheerCard(st)));
  if (!all.length) return '';
  return `<section class="mentor"><h2>Mentor tip</h2>${(ui.moreTips ? all : all.slice(0, 1)).map((m) => `<div class="msg ${m.tone}"><p>${esc(m.text)}</p>${m.actions.length ? `<div class="btns">${m.actions.map((a) => `<button type="button" class="btn small" ${attrs(a)}>${esc(a.label)}</button>`).join('')}</div>` : ''}</div>`).join('')}
    ${all.length > 1 ? `<button type="button" class="link" data-act="more-tips" aria-expanded="${ui.moreTips}">${ui.moreTips ? 'Show less' : `${all.length - 1} more`}</button>` : ''}</section>`;
}

/** Tasks whose time has passed, settled together in one tap. */
const slipped = (st) => st.missed.filter((o) => o.n === 1 || o.task.repeat === 'none');
function missedHtml(st) {
  const xs = slipped(st); if (!xs.length) return '';
  const names = xs.slice(0, 3).map((o) => esc(o.task.title)).join(', ');
  return `<section class="msg missed"><p><strong>Did you do ${xs.length === 1 ? 'this' : 'these'}?</strong> ${names}${xs.length > 3 ? ` and ${xs.length - 3} more` : ''}</p>
    <div class="btns"><button type="button" class="btn small primary" data-act="missed-done">${xs.length === 1 ? 'Yes, done' : 'Yes, all done'}</button><button type="button" class="btn small" data-act="missed-drop">Not today</button>${xs.length > 1 ? '<button type="button" class="link" data-act="whole">Pick one by one</button>' : ''}</div></section>`;
}
/** Android only: the app comes from GitHub, not a store, so BEVY itself says when a new version is out. */
const UPDATE_KEY = 'bevy.update'; // {at: last check, tag, quiet: until when}
const updateNote = () => { try { return JSON.parse(localStorage.getItem(UPDATE_KEY)) || {}; } catch { return {}; } };
async function checkUpdate() {
  if (!native?.App?.getInfo) return;
  const me = await native.App.getInfo(), note = updateNote(), now = Date.now();
  ui.version = me.version;
  if (!(now - note.at < 12 * 36e5 && now >= note.at)) {
    const res = await fetch(LATEST, { credentials: 'omit' }).catch(() => null); // offline is fine, try again later
    if (res?.ok) { Object.assign(note, { at: now, tag: (await res.json()).tag_name }); localStorage.setItem(UPDATE_KEY, JSON.stringify(note)); }
  }
  const next = L.newerVersion(me.build, note.tag), was = ui.update;
  ui.update = next;
  if (next !== was && state.settings.ready && ui.view === 'today' && !dlg.open && !ui.setup && !document.activeElement?.matches?.('#main input')) render();
}
function updateCard() {
  if (!ui.update || Date.now() < updateNote().quiet) return '';
  return `<section class="update"><p><strong>A new BEVY is ready.</strong> Tap Update, open the downloaded file and install it. Your tasks stay. Do not uninstall the old one first.</p><div class="btns"><a class="btn small primary" href="${APK}">Update</a><button type="button" class="link" data-act="update-later">Later</button></div></section>`;
}
/* ---------- important dates ---------- */
const dateTint = (x) => `style="--c:var(--${L.DATE_KINDS[x.kind][1]})"`;
const dateSpan = (x) => (x.total === 1 ? `${L.DAY_NAMES[L.dow(x.from)]}, ${L.fmtDate(x.from)}` : `${L.fmtDate(x.from)} to ${L.fmtDate(x.to)}, ${x.total} days`);
const pausedText = (x) => { const names = [...new Set((x.pause || []).map(findTask).filter(Boolean).map((t) => t.title))]; return names.length ? `<em>${x.inDays <= 0 ? 'Paused' : 'Will pause'}: ${esc(names.join(', '))}</em>` : ''; };
const dateRow = (x, when = L.dateText(x)) => `<li ${dateTint(x)}><button type="button" class="date-row" data-act="date-edit" data-id="${x.id}"><i></i><span><strong>${esc(x.title)}</strong>${dateSpan(x)}${pausedText(x)}</span><b>${when}</b></button></li>`;
/** What is close enough to matter today. The calendar has the rest. */
function soonHtml(t) {
  const near = L.comingDates(state, t, 30); if (!near.length) return '';
  return `<section class="soon" aria-label="Important dates"><ul class="dates">${near.slice(0, 3).map((x) => dateRow(x)).join('')}</ul>${near.length > 3 ? `<a href="#calendar">${near.length - 3} more in your calendar</a>` : ''}</section>`;
}
function dateDialog(x, day) {
  const isNew = !x, d = x || { id: '', title: '', kind: 'exam', from: day, to: '', yearly: false };
  const study = findTask(d.study), t = today(), routines = state.tasks.filter((r) => r.repeat !== 'none' && (!r.until || r.until >= t) && r.id !== d.study);
  openDialog(isNew ? 'New date' : 'Edit date', `<form data-form="date" data-id="${d.id}" class="fields">
    <fieldset class="seg"><legend>What is it?</legend>${Object.entries(L.DATE_KINDS).map(([k, [n]]) => `<label><input type="radio" name="kind" value="${k}"${k === d.kind ? ' checked' : ''}><span>${n}</span></label>`).join('')}</fieldset>
    <label>Name <input name="title" maxlength="80" value="${esc(d.title)}" placeholder="Semester exams" required></label>
    <div class="pair"><label>From <input type="date" name="from" value="${d.from}" required></label><label>To <input type="date" name="to" value="${d.to === d.from ? '' : d.to}"></label></div>
    <p class="hint">Only one day? Leave “To” empty.</p>
    <label class="check"><input type="checkbox" name="yearly"${d.yearly ? ' checked' : ''}> Every year</label>
    <div class="study-on"><label class="check"><input type="checkbox" name="study"${study ? ' checked' : ''}> Give me study time every day, from today until it is over</label>
      <div class="pair"><label>Start at <input type="time" name="time" value="${study?.times[0] || ''}"></label><label>Minutes each day <input type="number" name="dur" min="5" max="720" value="${study?.dur || 60}" required></label></div></div>
    ${routines.length ? `<details class="pause"${d.pause?.length ? ' open' : ''}><summary>Pause parts of my routine on these days</summary><p class="hint">They come back by themselves afterwards.</p>${routines.map((r) => `<label class="check"><input type="checkbox" name="pause" value="${r.id}"${d.pause?.includes(r.id) ? ' checked' : ''}> ${esc(r.title)}</label>`).join('')}</details>` : ''}
    <div class="btns"><button class="btn primary">${isNew ? 'Add to calendar' : 'Save'}</button>${isNew ? '' : `<button type="button" class="btn danger" data-act="date-del" data-id="${d.id}">Delete</button>`}</div></form>`);
  syncDate();
}
/** Study time only makes sense for exams and deadlines. */
function syncDate() {
  const f = $('form[data-form=date]', dlg); if (!f) return;
  const fits = ['exam', 'due'].includes(f.elements.kind.value);
  $('.study-on', f).hidden = !fits; $('.study-on .pair', f).hidden = !f.elements.study.checked; f.elements.dur.disabled = !fits || !f.elements.study.checked;
}
/** Bigger goals that run for 30 days and grow with every tick. */
function aimsHtml(t) {
  const cards = [...state.aims].reverse().map((a) => {
    const p = F.aimProgress(state, a, t);
    const next = p.next ? `Next: ${p.next.date === t ? 'today' : L.relDay(p.next.date, t)}${p.next.time ? ` at ${L.fmtTime(p.next.time)}` : ''}` : '';
    const line = a.reached ? `You did it on ${L.fmtDate(a.reached)}. That one is yours forever.` : p.over ? `Your ${F.AIM_DAYS} days are over. You showed up ${plural(p.done, 'time')}.` : next || 'Nothing is planned for this yet. Give it some time in your week.';
    return `<article class="goal cat-${a.cat}${a.reached ? ' reached' : ''}"><header><div><h2>${esc(a.title)}</h2><p>${area(a.cat)}${a.reached || p.over ? '' : `, ${plural(p.left, 'day')} left`}</p></div><p class="count"><strong>${p.done}</strong> of ${p.target}</p></header>
      <div class="bar" aria-hidden="true"><i style="width:${Math.min(100, (p.done / p.target) * 100)}%"></i></div>${p.min ? `<p>${L.fmtDur(p.min)} put in so far</p>` : ''}<p class="hint">${line}</p>
      <div class="btns">${a.reached ? '' : `<button type="button" class="btn small" data-act="aim-done" data-id="${a.id}">I reached it</button>${p.over ? `<button type="button" class="btn small" data-act="aim-again" data-id="${a.id}">${F.AIM_DAYS} more days</button>` : p.next ? '' : `<button type="button" class="btn small" data-act="aim-time" data-id="${a.id}">Give it time</button>`}`}<button type="button" class="link" data-act="aim-del" data-id="${a.id}">Delete</button></div></article>`;
  }).join('');
  const live = state.aims.filter((a) => !a.reached).map((a) => F.aimProgress(state, a, t)), steps = live.reduce((n, p) => n + p.done, 0), left = Math.max(0, ...live.map((p) => p.left));
  return `<header class="head"><div><p>Next ${F.AIM_DAYS} days</p><h1>My goals</h1></div><div class="btns"><button type="button" class="btn primary" data-act="aim-new">New goal</button></div></header>${steps || left > 0 ? `<div class="goal-sum">${big(steps ? plural(steps, 'step') : plural(left, 'day'))}<p>${steps ? 'done towards your goals' : 'to get better, one step at a time'}</p></div>` : ''}
    ${cards ? `<div class="goals">${cards}</div><p class="hint">Every task you tick with the goal's name in it counts, too.</p>` : `<div class="blank">${icon('goals')}<h2>No goals yet</h2><p>What do you want to be better at in ${F.AIM_DAYS} days? Learn Python, build a project, post every week. Tell BEVY and it finds time for it in your week.</p></div>`}`;
}
/** Proof of the day: what was done, in one place, growing with every tick. */
function proofHtml(st) {
  const did = L.doneOn(state, st.date); if (!did.items.length) return '';
  return `<section class="proof"><h2>Done today</h2><ul>${did.items.map((x) => `<li class="cat-${x.cat}">${icon('check')}<span>${esc(x.title)}${x.n > 1 ? `, ${x.n} times` : ''}</span></li>`).join('')}</ul>${did.min ? `<p>That is <strong>${L.fmtDur(did.min)}</strong> put into your own life.</p>` : ''}<button type="button" class="btn small" data-act="share" data-n="day">Make a picture to share</button></section>`;
}
/* ---------- a picture to share ----------
   Drawn on this device. Nothing leaves it until the person picks an app to send it to. */
function shareFacts(span) {
  const t = today(), y = (ui.recap || t).slice(0, 4), fmt = (m) => (m < 90 ? L.fmtDur(m) : `${Math.round(m / 60)} hours`);
  const priv = (cat) => ['health', 'personal'].includes(cat); // left out until the person says otherwise
  if (span === 'day') {
    const d = L.doneOn(state, t);
    return { over: `${L.DAY_NAMES[L.dow(t)]}, ${L.fmtDate(t)}`, big: String(d.n), label: d.n === 1 ? 'thing done today' : 'things done today', sub: d.min ? `${L.fmtDur(d.min)} put into my own life` : '', rows: d.items.map((x) => ({ text: x.title, cat: x.cat, on: !priv(x.cat) })) };
  }
  const w = ui.recapWeek || L.mondayOf(t), r = span === 'week' ? L.weekRecap(state, w, t) : span === 'year' ? L.yearRecap(state, y, t) : L.monthRecap(state, ui.recap || L.monthOf(t), t);
  const from = r.days[0].date, to = r.days.at(-1).date, won = state.aims.filter((a) => a.reached && a.reached >= from && a.reached <= to);
  return { over: span === 'week' ? `${L.fmtDate(from)} to ${L.fmtDate(to)}` : span === 'year' ? y : `${L.MONTHS[+from.slice(5, 7) - 1]} ${from.slice(0, 4)}`, big: String(r.tasks + r.habits), label: r.tasks + r.habits === 1 ? 'thing done' : 'things done',
    sub: `I showed up on ${plural(r.active, 'day')}`, days: r.days,
    rows: [...won.map((a) => ({ text: `Reached: ${a.title}`, cat: a.cat, on: !priv(a.cat) })), ...r.areas.slice(0, 6).map((a) => ({ text: `${L.areaName(state.settings, a.cat)}, ${fmt(a.min)}`, cat: a.cat, on: !priv(a.cat) }))] };
}
async function drawShare(cv, x, rows, name) {
  const c = cv.getContext('2d'), W = 1080, H = 1350, P = 84, font = (w, s) => `${w} ${s}px ${getComputedStyle(document.body).fontFamily}`;
  const fit = (s, max) => { if (c.measureText(s).width <= max) return s; while (s.length > 1 && c.measureText(`${s}…`).width > max) s = [...s].slice(0, -1).join(''); return `${s.trimEnd()}…`; };
  cv.width = W; cv.height = H;
  const css = getComputedStyle(document.documentElement), tone = (n) => css.getPropertyValue(n).trim(), INK = tone('--on-accent');
  const blend = c.createLinearGradient(0, 0, W, H); tone('--stops').split(',').forEach((x, i, xs) => blend.addColorStop(i / (xs.length - 1), x.trim()));
  c.fillStyle = blend; c.fillRect(0, 0, W, H); c.fillStyle = INK; c.textBaseline = 'alphabetic';
  c.font = font(600, 42); c.fillText(fit(name ? `${name}, ${x.over}` : x.over, W - 2 * P), P, 130);
  c.font = font(800, 330); const big = Math.min(330, 330 * (W - 2 * P) / Math.max(1, c.measureText(x.big).width)); c.font = font(800, big); c.fillText(x.big, P - 12, 440);
  c.font = font(700, 62); c.fillText(x.label, P, 530); c.font = font(500, 42); c.fillText(fit(x.sub, W - 2 * P), P, 594);
  let y = 660;
  if (x.days) { // one square for each day, stronger when more was done
    const n = x.days.length, cols = n > 31 ? 53 : n > 7 ? 16 : 7, gap = n > 31 ? 4 : 10, sz = Math.min(96, (W - 2 * P - gap * (cols - 1)) / cols), most = Math.max(1, ...x.days.map((d) => d.n));
    x.days.forEach((d, i) => { c.globalAlpha = d.n ? .35 + .65 * d.n / most : .12; c.beginPath(); c.roundRect(P + (i % cols) * (sz + gap), y + Math.floor(i / cols) * (sz + gap), sz, sz, sz / 5); c.fill(); });
    c.globalAlpha = 1; y += Math.ceil(n / cols) * (sz + gap) + 30;
  }
  const room = Math.floor((1185 - y) / 74), show = rows.length > room ? rows.slice(0, room - 1) : rows;
  c.font = font(600, 46);
  show.forEach((r) => { c.lineWidth = 9; c.lineCap = c.lineJoin = 'round'; c.strokeStyle = INK; c.beginPath(); c.moveTo(P + 4, y + 30); c.lineTo(P + 16, y + 43); c.lineTo(P + 40, y + 15); c.stroke(); c.fillText(fit(r.text, W - 2 * P - 72), P + 72, y + 46); y += 74; });
  if (show.length < rows.length) c.fillText(`and ${rows.length - show.length} more`, P + 72, y + 46);
  c.fillRect(0, H - 150, W, 150); c.fillStyle = tone('--accent'); c.font = font(800, 58); c.fillText('BEVY', P, H - 55);
  c.fillStyle = '#fff'; c.font = font(500, 36); c.textAlign = 'right'; c.fillText('Be a better version of yourself', W - P, H - 60); c.textAlign = 'left';
}
let shareNow = null;
function shareDialog(span) {
  const x = shareFacts(span);
  openDialog('Your picture', `<form data-form="share" class="fields"><canvas class="share-pic" role="img" aria-label="${esc(`${x.over}: ${x.big} ${x.label}`)}"></canvas>
    <fieldset class="share-pick"><legend>What should people see?</legend>${state.settings.name ? '<label class="check"><input type="checkbox" name="who" checked> My name</label>' : ''}${x.rows.map((r, i) => `<label class="check"><input type="checkbox" name="row" value="${i}"${r.on ? ' checked' : ''}> ${esc(r.text)}</label>`).join('')}</fieldset>
    ${x.rows.some((r) => !r.on) ? '<p class="hint">Health and personal things are left out unless you tick them.</p>' : ''}
    <div class="btns"><button class="btn primary">${native || navigator.canShare ? 'Share' : 'Save picture'}</button></div></form>`);
  shareNow = () => { const f = $('form[data-form=share]', dlg); if (f) return drawShare($('canvas', f), x, x.rows.filter((_, i) => $(`input[value="${i}"]`, f)?.checked), $('input[name=who]', f)?.checked ? state.settings.name : ''); };
  shareNow().catch(console.error);
}
const aimDialog = () => openDialog('New goal', `<form data-form="aim" class="fields"><label>What do you want to get better at? <input name="title" maxlength="120" placeholder="Learn Python" required></label>
    ${catField('skill')}<div><span class="lab">Work on it on these days</span>${dayToggles('days', [1, 3, 5])}</div>
    <div class="pair"><label>Start at <input type="time" name="time"></label><label>Minutes each time <input type="number" name="dur" min="5" max="720" value="45" required></label></div><p class="hint">Leave the time empty to do it whenever it suits you that day.</p>
    <div class="btns"><button class="btn primary">Add goal</button></div></form>`);
/** The last step of setup: a day from waking up to sleeping, filled by the person. */
const VIEW_DAYS = { week: [1, 2, 3, 4, 5], weekend: [6, 0] };
const setupDays = (u) => (u.kind === 'split' ? VIEW_DAYS[u.view] : L.ALL_DAYS);
const dayNames = (days) => (days.length === 7 ? 'Every day' : days.join() === '1,2,3,4,5' ? 'Weekdays' : days.join() === '6,0' ? 'Weekends' : days.map((d) => L.DAY_NAMES[d].slice(0, 3)).join(', '));
const blockCat = (cat) => (cat.startsWith('own:') ? 'personal' : cat);
function dayBuilder(u) {
  const set = setupSettings(u), days = setupDays(u), v = L.dayRows(u.blocks, set, days), sleep = 1440 - v.awake;
  const note = (b) => (days.every((d) => b.days.includes(d)) && (u.kind !== 'split' || b.days.length === days.length) ? '' : `, ${dayNames(b.days)}`);
  const row = (b, time, meta, hit) => { const i = u.blocks.indexOf(b); return `<li class="d-block cat-${blockCat(b.cat)}${L.isTrip(b) ? ' trip' : ''}"><span class="row-time">${time}</span><button type="button" class="d-main" data-act="block" data-n="${i}"><strong>${esc(b.title)}</strong><span>${meta}${note(b)}</span>${b.guess ? '<span class="guess">My guess, tap to change</span>' : ''}${hit ? `<span class="tight">Same time as ${esc(hit)}</span>` : ''}</button><button type="button" class="btn icon plain" data-act="block-del" data-n="${i}" aria-label="Remove ${esc(b.title)}">${icon('x')}</button></li>`; };
  const tab = (k, l) => `<button type="button" class="btn" data-act="day-view" data-n="${k}" aria-pressed="${u.view === k}">${l}</button>`;
  const ask = F.travelAsk(u.blocks, days), sum = (f) => v.rows.filter((r) => r.block && f(r.block)).reduce((n, r) => n + r.block.dur, 0), way = sum(L.isTrip), big = v.rows.filter((r) => r.block && !L.isTrip(r.block)).sort((a, b) => b.block.dur - a.block.dur)[0]?.block;
  const told = u.heard && !u.direct && u.blocks.length, guessed = u.blocks.some((b) => b.guess), open = v.awake - v.filled;
  const end = (k, l, x = '') => `<li class="d-end"><label for="d-${k}">${l}</label><input id="d-${k}" type="time" name="${k}" value="${u[k]}" required>${x}</li>`;
  return `<h1>Your day</h1>
    <p>${told ? `I built it only from what you told me.${v.filled && open >= 60 ? ` You still have ${L.fmtDur(open)} open for yourself.` : ''}${guessed ? ' Where you gave no time, I guessed one, so please check those.' : ''}${u.askEnds ? ` You did not say when you ${u.askEnds}, so set that below.` : ''}` : 'Fill it the way you live it, from waking up to sleeping. Leave open whatever you like.'}</p>
    ${u.unsure.length ? `<section class="unsure"><h2>Please check</h2><p>Tap one to add it, or leave it.</p><div class="picks">${u.unsure.map((x, i) => `<button type="button" data-act="unsure" data-n="${i}">${icon('plus')}${esc(x)}</button>`).join('')}</div></section>` : ''}
    ${u.kind === 'split' ? `<div class="btns span">${tab('week', 'Weekdays')}${tab('weekend', 'Weekends')}${u.view === 'weekend' && !v.rows.some((r) => r.block) && u.blocks.length ? '<button type="button" class="link" data-act="day-copy">Copy my weekdays</button>' : ''}</div>` : '<button type="button" class="link" data-act="day-split">My weekends are different</button>'}
    ${ask ? `<section class="far"><h2>Travel time</h2><p>How long does it take to get to ${esc(ask.title.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase()))}? I will keep that time free, on the way there and on the way home.</p><div class="picks">${[15, 30, 45, 60, 90, 120].map((m) => `<button type="button" data-act="far" data-n="${u.blocks.indexOf(ask)}" data-min="${m}">${L.fmtDur(m)}</button>`).join('')}<button type="button" data-act="far" data-n="${u.blocks.indexOf(ask)}" data-min="0">No travel</button></div></section>` : ''}
    ${big && u.kind !== 'change' ? `<p class="d-sum">${[[big.title, big.dur], ['Travel', way], ['Sleep', sleep], ['Open', open]].filter(([, m]) => m > 0).map(([k, m]) => `<span>${esc(k)} <strong>${L.fmtDur(m)}</strong></span>`).join('')}</p>` : ''}
    <ol class="d-day">${end('wake', 'Wake up')}
      ${v.rows.map((r) => (r.gap ? `<li class="d-gap"><span class="row-time"></span><button type="button" data-act="block" data-time="${L.toTime(r.start)}">${L.fmtDur(r.gap)} open. Tap to add</button></li>` : row(r.block, L.fmtTime(r.start), `until ${L.fmtTime(r.end)}, ${L.fmtDur(r.block.dur)}`, r.hit))).join('')}
      ${end('bed', 'Sleep', `<span>${L.fmtDur(sleep)}</span>`)}</ol>
    ${v.loose.length ? `<section><h2>Any time</h2><ul class="d-day">${v.loose.map((b) => row(b, '', b.times.length ? `${b.times.length} times a day` : L.fmtDur(b.dur))).join('')}</ul></section>` : ''}
    <button type="button" class="btn" data-act="block">${icon('plus')} Add something</button>
    ${u.aims.length ? `<section class="s-aims"><h2>Your goals</h2><ul>${u.aims.map((a, i) => `<li class="cat-${blockCat(a.cat)}"><i></i><span><strong>${esc(a.title)}</strong>${a.linked ? 'Already part of your day' : a.per === 7 ? 'Every day' : `${a.per === 1 ? 'Once' : a.per === 2 ? 'Twice' : `${a.per} times`} a week, placed where you are free`}</span><button type="button" class="btn icon plain" data-act="aim-drop" data-n="${i}" aria-label="Remove ${esc(a.title)}">${icon('x')}</button></li>`).join('')}</ul></section>` : ''}
    <div>${state.settings.notify ? '' : `<label class="check"><input type="checkbox" name="remind"${u.remind ? ' checked' : ''}> Remind me when it is time</label>`}
    <label class="check"><input type="checkbox" name="cycleOn"${u.cycleOn ? ' checked' : ''}> Track my menstrual cycle</label></div>
    ${u.again && !u.direct && u.heard ? '<p class="hint">Saving replaces your current routine. Everything you did before stays in Review.</p>' : ''}
    ${u.again ? '' : `<p class="hint">Next, you live it. When something is finished, tap Done beside it on your Today page.</p>`}
    <div class="btns stick"><button class="btn primary big">${u.again ? 'Save my day' : u.blocks.length ? 'Start my day' : 'Start with an open day'}</button>${u.direct ? '' : '<button type="button" class="link" data-act="setup-back">Back</button>'}</div>`;
}
/** Add or change one block of the day. `b` may come from an idea and have no place in the list yet. */
function blockDialog(b, n) {
  const u = ui.setup, set = setupSettings(u), any = !b.times.length, many = b.times.length > 1, start = b.times[0] || L.toTime(L.toMin(u.wake) + 30);
  const areas = [...L.areasOf(state.settings).map((a) => [a.id, a.name])];
  const cat = areas.some(([k]) => k === b.cat) ? b.cat : 'personal';
  const lens = [5, 10, 15, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480]; if (!lens.includes(b.dur)) lens.push(b.dur);
  openDialog(n === null ? 'Add to day' : 'Edit', `<form data-form="block" data-n="${n ?? ''}" class="fields">
    <label>What do you do? <input name="title" maxlength="120" value="${esc(b.title)}" placeholder="Prayer, gym, night shift, time with kids" required></label>
    ${many ? `<p>${b.times.length} times a day, from ${L.fmtTime(b.times[0])} to ${L.fmtTime(b.times.at(-1))}. You can change the times later in Settings, under Water times or by tapping the task.</p>` : `<fieldset class="seg"><legend>When?</legend>${[['set', 'At a set time'], ['any', 'Any time that day']].map(([k, l]) => `<label><input type="radio" name="when" value="${k}"${(k === 'any') === any ? ' checked' : ''}><span>${l}</span></label>`).join('')}</fieldset>
    <div class="pair b-set"><label>From <input type="time" name="from" value="${start}" required></label><label>Until <input type="time" name="to" value="${L.toTime(L.dayMin(start, set) + b.dur)}" required></label></div>
    <label class="b-any">For how long? <select name="dur">${lens.sort((x, y) => x - y).map((m) => `<option value="${m}"${m === b.dur ? ' selected' : ''}>${L.fmtDur(m)}</option>`).join('')}</select></label>`}
    <div><p class="lbl">On which days?</p>${dayToggles('days', b.days)}</div>
    <label>Area <select name="cat">${areas.map(([k, l]) => `<option value="${esc(k)}"${k === cat ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
    <div class="btns"><button class="btn primary">${n === null ? 'Add to my day' : 'Save'}</button>${n === null ? '' : `<button type="button" class="btn danger" data-act="block-del" data-n="${n}">Remove</button>`}</div></form>`);
  $('form', dlg).dataset.times = JSON.stringify(b.times);
  syncBlock();
}
function syncBlock() {
  const f = $('form[data-form=block]', dlg); if (!f?.elements.when) return;
  const any = f.elements.when.value === 'any';
  $('.b-set', f).hidden = any; $('.b-any', f).hidden = !any;
}
/** In the last hour before bed: what today held, said kindly. */
/** Emojis are for the phone's notifications. On screen BEVY keeps to words and its own icons. */
const plain = (s) => s.replace(/\s*\p{Extended_Pictographic}\uFE0F?/gu, '');
function cheerCard(st) {
  const w = state.settings.win;
  if (state.settings.cheer !== false && w?.date === st.date && L.dayDone(state, st.date)) {
    const m = L.winText(state, w);
    return `<section class="cheer"><h2>${esc(plain(m.title))}</h2><p>${esc(plain(m.body))}</p><div class="btns">${state.reviews[st.date] ? '' : '<button type="button" class="btn small" data-act="open-review">Close my day</button>'}<a class="link" href="#map">See my 24 hours</a></div></section>`;
  }
  if (state.settings.cheer === false || st.min < L.cheerMin(state.settings) || state.reviews[st.date] || !st.occs.length) return '';
  const c = L.cheer(state, st.date);
  return `<section class="cheer"><h2>${esc(plain(c.title))}</h2><p>${esc(plain(c.body))}</p><div class="btns"><button type="button" class="btn small" data-act="open-review">Close my day</button><a class="link" href="#map">See my 24 hours</a></div></section>`;
}
/** One line for the whole day: sleep, what got done, what is still planned and open time. */
function hoursHtml() {
  const t = today(), h = L.dayHours(state, t), total = Math.max(1440, h.sleep + h.doneMin + h.left + h.way);
  const parts = [{ k: 'sleep', name: h.logged ? 'Sleep' : 'Sleep (planned)', min: h.sleep }, ...h.areas.map((a) => ({ k: `cat-${a.cat}`, name: L.areaName(state.settings, a.cat), min: a.min })),
    { k: 'way', name: 'On the way', min: h.way }, { k: 'left', name: 'Still planned', min: h.left }, { k: 'open', name: 'Open time', min: h.open }].filter((p) => p.min > 0);
  return `<section class="hours"><h2>Your 24 hours</h2>${h.doneMin ? `${big(L.fmtDur(h.doneMin))}<p>put into things that matter to you today.</p>` : `${h.open ? big(`${L.fmtDur(h.open)} open`) : ''}<p>Tick something off and it shows up here.</p>`}
    <div class="h-line" aria-hidden="true">${parts.map((p) => `<i class="${p.k}" style="width:${((p.min / total) * 100).toFixed(2)}%"></i>`).join('')}</div>
    <ul>${parts.map((p) => `<li><i class="${p.k}"></i>${esc(p.name)} <strong>${L.fmtDur(p.min)}</strong></li>`).join('')}</ul></section>`;
}
function comingUp(st) {
  const next = st.occs.filter((o) => o.start !== null && !o.done && o.start > st.min).filter((o, i, xs) => xs.findIndex((x) => x.id === o.id) === i).slice(0, 4), any = st.anytime.slice(0, 8);
  return `${next.length ? `<ol class="line">${next.map((o) => rowHtml(o, st)).join('')}</ol>` : '<p class="hint">Nothing else has a set time today.</p>'}
    ${any.length ? `<h3>Any time</h3><ul class="line loose">${any.map((o) => rowHtml(o, st)).join('')}</ul>` : ''}`;
}

/* ---------- first-time setup ----------
   What someone wants comes first, then their hours, then a ready-made plan they can change. */
const STEPS = 5, DAY_STEP = 5;
function newSetup(again) {
  const s = state.settings;
  return { step: 1, again, direct: false, name: s.name, wake: s.wake, bed: s.bed, cycleOn: s.cycleOn, remind: true, story: { ...s.story }, heard: null, kind: s.routine || 'same', view: 'week', blocks: again ? L.dayBlocks(state, today()) : [], aims: [], unsure: [], open: '' };
}
const setupSettings = (u) => ({ ...state.settings, routine: u.kind, name: u.name.trim(), wake: u.wake, bed: u.bed, cycleOn: u.cycleOn, story: u.story });
/** Keep what has been filled in, because every step redraws the page. */
function readSetup() {
  const f = $('form.welcome'), u = ui.setup; if (!f || !u) return;
  const e = f.elements;
  if (e.name) u.name = e.name.value;
  for (const k of ['day', 'off', 'month']) if (e[k]) u.story[k] = e[k].value;
  if (e.cycleOn) Object.assign(u, { remind: e.remind ? e.remind.checked : false, cycleOn: e.cycleOn.checked });
  if (e.wake?.value && e.bed?.value && e.wake.value !== e.bed.value) Object.assign(u, { wake: e.wake.value, bed: e.bed.value });
}
/** Turn the story into a day. Only when the words changed, so nothing arranged by hand is lost by going back and forth. */
function hearStory(u) {
  const key = JSON.stringify(u.story); if (u.heard === key) return;
  if (!Object.values(u.story).some((x) => x.trim())) { u.heard = key; return; }
  const r = F.readLife(u.story, state.settings), old = u.again ? L.dayBlocks(state, today()) : [];
  const mine = (b) => { const i = old.findIndex((o) => o.title.toLowerCase() === b.title.toLowerCase()); return i < 0 ? b : { ...b, id: old.splice(i, 1)[0].id }; };
  Object.assign(u, { heard: key, kind: r.kind, view: 'week', blocks: r.blocks.map(mine), aims: r.aims, unsure: r.unsure, open: '' });
  if (r.knowsWake) u.wake = r.wake; if (r.knowsBed) u.bed = r.bed;
  u.askEnds = u.again ? '' : [!r.knowsWake && 'wake up', !r.knowsBed && 'go to sleep'].filter(Boolean).join(' or ');
}
/** Real kinds of lives, to show how freely this can be written. They are only read, never filled in. */
const TOLD = {
  day: [['A college student', 'I wake up at 6:30 and go to college from 9 to 4. After that I do my assignments and learn Python. Dinner at 8, sleep at 11.'], ['Someone working', 'Up at 7. Bus to the office, work from 9 to 6. I cook dinner and I am in bed by 11:30.'], ['Studying abroad', 'Classes 10 am to 1 pm. Part-time job on Monday, Wednesday and Friday from 5 to 10 pm. I call my parents at 9.']],
  off: [['A college student', 'I help with washing and cooking, and spend time with family.'], ['Someone working', 'Movies, one project, and editing videos for my page.'], ['Studying abroad', 'Laundry and groceries on Saturday. Sunday is for rest.']],
  month: [['A college student', 'Learn DSA and build one project.'], ['Someone working', 'Finish my portfolio, 2 hours on Saturday.'], ['Studying abroad', 'Apply for internships twice a week and improve my English.']],
};
/** Sentence starts to tap. Each one goes away once it has been said. */
const STARTS = {
  day: [['I wake up at', /\b(wake|woke|up at|get up)/i], ['I leave home at', /\b(leave|start from|set off|travel|bus|train|metro|commut|from home)/i], ['I am at work or college from', /\b(work|college|office|class|school|shift|job|universit)/i], ['I am back home at', /\b(home|hostel|back)\b(?! at$)/i], ['In the evening I', /\b(evening|dinner|cook|after (work|college|that|com))/i], ['I go to sleep at', /\b(sleep|bed)\b/i]],
  off: [['On Saturday I', /saturday/i], ['On Sunday I', /sunday/i], ['In the evening I', /evening/i]],
  month: [['I want to learn', /\blearn/i], ['I want to finish', /\bfinish|complete/i], ['Every day I want to', /every ?day|daily/i], ['Twice a week I want to', /a week/i]],
};
/** What BEVY has understood so far, shown while someone is still writing. */
function heardHtml(u) {
  const key = { 2: 'day', 3: 'off', 4: 'month' }[u.step], text = key && u.story[key].trim(); if (!key) return '';
  const left = STARTS[key].filter(([, re]) => !re.test(text)), starts = left.length ? `<div class="picks starts" role="group" aria-label="Tap to start a sentence">${left.map(([s]) => `<button type="button" data-act="start" data-n="${s}">${s}…</button>`).join('')}</div>` : '';
  if (!text || text.length < 8) return starts;
  let rows = [];
  if (key === 'month') rows = F.readAims(text).map((a) => ['', a.title]);
  else {
    const r = F.readLife({ day: key === 'day' ? text : u.story.day, off: key === 'off' ? text : '', month: '' }, state.settings), day = key === 'day' ? 1 : 6;
    const mine = r.blocks.filter((b) => (key === 'day' ? b.days.some((d) => d >= 1 && d < 6) : b.days.some((d) => d === 6 || d === 0)));
    rows = [...(key === 'day' && r.knowsWake ? [[L.fmtTime(L.toMin(r.wake)), 'Wake up']] : []), ...mine.map((b) => [b.guess || !b.times.length ? '' : L.fmtTime(L.toMin(b.times[0])), `${b.title}${b.guess || b.dur < 60 ? '' : `, ${L.fmtDur(b.dur)}`}`]), ...(key === 'day' && r.knowsBed ? [[L.fmtTime(L.toMin(r.bed)), 'Sleep']] : [])];
  }
  return `${starts}${rows.length ? `<div class="heard"><h2>Understood so far</h2><ul>${rows.slice(0, 14).map(([t, x]) => `<li><span>${t || 'I pick a time'}</span>${esc(x)}</li>`).join('')}</ul>${rows.some(([t]) => !t) && key !== 'month' ? '<p class="hint">You can change everything on the last step.</p>' : ''}</div>` : ''}`;
}
let hearTimer;
function hearLive() { clearTimeout(hearTimer); hearTimer = setTimeout(() => { const box = $('#heard'); if (box && ui.setup) box.innerHTML = heardHtml(ui.setup); }, 350); }
const STEP_NAMES = ['You', 'Your day', 'Days off', 'This month', 'Check it'];
function setupHtml() {
  const u = (ui.setup ||= newSetup(false)), hi = u.name.trim() ? esc(u.name.trim()) : '';
  const back = '<button type="button" class="link" data-act="setup-back">Back</button>';
  const tell = (key, title, text, hint, next, extra = '') => `<h1>${title}</h1><p>${text}</p>
      <label class="tell"><span class="vh">${title}</span><textarea name="${key}" rows="7" maxlength="3000" placeholder="${hint}">${esc(u.story[key])}</textarea></label>
      <p class="hint">Write it like you would tell a friend, or tap the microphone on your keyboard and just talk.</p>
      <div id="heard" class="heard-box" aria-live="polite">${heardHtml(u)}</div>
      <details class="told"><summary>See how others told it</summary>${TOLD[key].map(([w, t]) => `<p><strong>${w}</strong> ${t}</p>`).join('')}</details>
      <div class="btns stick"><button class="btn primary big">${next}</button>${extra}${back}</div>`;
  const body = {
    1: () => `<h1>Your name</h1>
      <p>Hi, I'm BEVY. What should I call you? Tell me about your life in your own words. I'll turn it into a day that is yours, and keep a record of everything you get done.</p>
      <div class="fields"><label>Your name <input name="name" maxlength="40" value="${esc(u.name)}" autocomplete="given-name"></label></div>
      <p class="hint">What you tell me stays ${native ? 'on this phone' : 'in this browser'}. There is no account, and nobody else can read it.</p>
      <div class="btns stick"><button class="btn primary big">Let's begin</button></div>`,
    2: () => tell('day', 'Your normal day', `${hi ? `${hi}, what` : 'What'} does a normal day look like for you? From waking up to going to sleep. Say when you leave home and when you are back, and I work out your travel time.`, 'I wake up at 6. I leave for work at 7:30, work 9 to 6, and I am home at 7…', 'Next'),
    3: () => tell('off', 'Your days off', 'What do weekends or days off look like? Chores, family, rest, your own projects. Whatever they really look like.', 'On Saturday I…', 'Next', '<button type="button" class="btn" data-act="off-same">Same as every day</button>'),
    4: () => tell('month', 'This month', "What do you want to get better at? Say it as big or small as you like. I'll find time for it in your week.", 'I want to learn…', 'Show me my day'),
    5: () => dayBuilder(u),
  }[u.step]();
  return `<form class="welcome" data-form="welcome">${u.again ? '<button type="button" class="link" data-act="setup-close">Close without changes</button>'
    : u.step === 1 ? `<div class="hero"><img src="icons/bevy-wordmark.svg" alt="BEVY"><p>Be a better version of yourself</p></div>${damaged ? `<div class="blank wrong" role="alert">${icon('alert')}<h2>Backup needed</h2><p>Your saved days could not be read. A copy is kept on this device. If you have a backup file, bring it back now.</p><div class="btns"><button type="button" class="btn primary" data-act="restore">Restore a backup</button></div><input type="file" id="restore-file" accept=".json,application/json" hidden></div>` : ''}${!native && /Android/.test(navigator.userAgent) ? `<a class="btn" href="${APK}">Get the Android app</a>` : ''}` : ''}
    ${u.direct ? '' : `<div class="steps-at"><p>Step ${u.step} of ${STEPS}: <strong>${STEP_NAMES[u.step - 1]}</strong></p><div aria-hidden="true">${STEP_NAMES.map((_, i) => `<i${i < u.step ? ' class="on"' : ''}></i>`).join('')}</div></div>`}${body}</form>`;
}
const goSetup = (step) => { ui.setup.step = step; render(); scrollTo(0, 0); $('#main').focus({ preventScroll: true }); };

/* ---------- sort my list ----------
   Write everything down, check two guesses for each thing, then see a day that fits. */
const newSort = () => ({ step: 1, text: '', items: [], later: new Set(), plan: null });
const LENGTHS = [[10, '10 min'], [30, '30 min'], [60, '1 hour'], [120, '2 hours'], [240, 'Longer']];
function readSort() {
  const f = $('form.sorting'), u = ui.sort; if (!f || !u) return;
  if (u.step === 1) { u.text = f.elements.text.value; u.later = new Set($$('input[name=later]:checked', f).map((x) => x.value)); }
  if (u.step === 2) for (const x of u.items) {
    x.title = f.elements[`t-${x.id}`].value.trim().slice(0, 120) || x.title;
    if (!x.fixed) { x.due = f.elements[`d-${x.id}`].value || null; x.dur = +f.elements[`l-${x.id}`].value; }
  }
}
function sortHtml() {
  const u = (ui.sort ||= newSort()), t = today();
  const seg = (name, label, opts, val) => `<label>${label} <select name="${name}">${opts.map(([v, l]) => `<option value="${v}"${String(val ?? '') === String(v) ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
  const near = [t, L.addDays(t, 1), L.addDays(t, 6)];
  const body = {
    1: () => `<h1>On your mind</h1><p>Write everything, in any order. BEVY will help you decide what comes first.</p>
      <label class="own" for="sort-text">One thing on each line <textarea id="sort-text" name="text" rows="7" maxlength="4000" placeholder="Assignment due Friday&#10;Laundry&#10;Call mom&#10;Learn Python someday">${esc(u.text)}</textarea></label>
      <p class="hint">Rather talk? Tap the microphone on your keyboard and say “and” between things.</p>
      ${state.later.length ? `<fieldset class="waiting"><legend>Waiting from before. Tick what you want to plan now.</legend>${state.later.map((x) => `<div><label class="check"><input type="checkbox" name="later" value="${x.id}"${u.later.has(x.id) ? ' checked' : ''}> ${esc(x.title)}</label><button type="button" class="btn icon plain" data-act="later-del" data-id="${x.id}" aria-label="Let go of ${esc(x.title)}">${icon('x')}</button></div>`).join('')}</fieldset>` : ''}
      <div class="btns stick"><button class="btn primary big">Next</button><a class="link" href="#today">Not now</a></div>`,
    2: () => `<h1>Two quick checks</h1><p>BEVY has guessed the answers. Change only what is wrong.</p>
      <ul class="sort-items">${u.items.map((x) => `<li class="cat-${x.cat}"><div class="s-name"><input name="t-${x.id}" value="${esc(x.title)}" maxlength="120" aria-label="Name"><button type="button" class="btn icon plain" data-act="sort-del" data-id="${x.id}" aria-label="Remove ${esc(x.title)}">${icon('x')}</button></div>
        ${x.fixed ? `<p class="hint">${esc(L.describeWhen({ ...x, ...x.fixed }, t))}</p>` : `<div class="s-ask">${seg(`d-${x.id}`, 'Finish by', [[near[0], 'Today'], [near[1], 'Tomorrow'], ...(x.due && !near.includes(x.due) ? [[x.due, `${L.DAY_NAMES[L.dow(x.due)].slice(0, 3)} ${L.fmtDate(x.due).replace(/(\d+ \p{L}{3}).*/u, '$1')}`]] : []), [near[2], 'This week'], ['', 'No date']], x.due)}
        ${seg(`l-${x.id}`, 'Takes about', LENGTHS.some(([v]) => v === x.dur) ? LENGTHS : [...LENGTHS, [x.dur, L.fmtDur(x.dur)]].sort((a, b) => a[0] - b[0]), x.dur)}</div>`}</li>`).join('')}</ul>
      <div class="btns stick"><button class="btn primary big">Sort it for me</button><button type="button" class="link" data-act="sort-back">Back</button></div>`,
    3: () => planHtml(u.plan, t),
  }[u.step]();
  return `<form class="welcome sorting" data-form="sort" autocomplete="off"><p class="steps-at">Sort my list, step ${u.step} of 3</p>${body}</form>`;
}
function planHtml(p, t) {
  const of = (g) => p.rows.filter((r) => r.group === g), day = (d) => (d === t ? 'Today' : d === L.addDays(t, 1) ? 'Tomorrow' : L.DAY_NAMES[L.dow(d)]);
  const when = (r) => {
    if (r.group === 'set') return L.describeWhen({ ...r.item, ...r.item.fixed }, t);
    if (r.group === 'wait') return 'Kept safe. Nothing to do now.';
    return r.slots.map((s) => `${day(s.date)}${s.time ? ` at ${L.fmtTime(s.time)}` : ', any time'}`).join('; ') + (r.slots.length > 1 ? `. ${r.slots.length} parts of ${L.fmtDur(r.slots[0].dur)}` : `, ${L.fmtDur(r.slots[0].dur)}`);
  };
  const row = (r) => `<li class="cat-${r.item.cat}"><div><strong>${esc(r.item.title)}</strong>${r.first ? '<em class="star">Most important</em>' : ''}<p>${esc(when(r))}</p>${r.tight ? '<p class="tight">There is no free time for all of this before it is due. Can you shorten it, move something else, or ask for more time?</p>' : ''}</div>
    ${r.group === 'set' ? '' : `<select data-move="${r.item.id}" id="mv-${r.item.id}" aria-label="Move ${esc(r.item.title)}">${[['today', 'Today'], ['week', 'This week'], ['wait', 'Can wait']].map(([k, v]) => `<option value="${k}"${r.group === k ? ' selected' : ''}>${v}</option>`).join('')}</select>`}</li>`;
  const block = (g, title, note) => { const xs = of(g).sort((a, b) => `${a.slots[0]?.date}${a.slots[0]?.time || '99'}`.localeCompare(`${b.slots[0]?.date}${b.slots[0]?.time || '99'}`)); return xs.length ? `<section class="s-group g-${g}"><h2>${title}</h2>${note ? `<p class="hint">${note}</p>` : ''}<ul>${xs.map(row).join('')}</ul></section>` : ''; };
  const honest = p.over ? 'It is late, so today is for resting. Everything starts from tomorrow.'
    : p.free < 30 ? `You wrote down <strong>${L.fmtDur(p.need)}</strong> of things, and today is already full. So most of it gets a better day.`
    : p.need > p.free * 1.25 ? `You wrote down <strong>${L.fmtDur(p.need)}</strong> of things. Today has <strong>${L.fmtDur(p.free)}</strong> free. You are not slow; it was never going to fit in one day.` : `You wrote down <strong>${L.fmtDur(p.need)}</strong> of things, and today has <strong>${L.fmtDur(p.free)}</strong> free. ${p.need > p.free ? 'It is close, so a little can move to another day.' : 'You have time for this.'}`;
  return `<h1>What fits today</h1><p class="honest">${honest}</p>
    ${block('today', 'Do today')}${block('set', 'At its own time')}${block('week', 'Later this week', 'Placed where you have free time.')}${block('wait', 'Can wait', 'You can stop thinking about these. Find them again under Sort my list.')}
    <div class="btns stick"><button class="btn primary big">Add to my plan</button><button type="button" class="link" data-act="sort-back">Back</button></div>`;
}
const goSort = (step) => { ui.sort.step = step; render(); scrollTo(0, 0); $('#main').focus({ preventScroll: true }); };

/* ---------- the visual map ----------
   Positions are worked out here from fixed row heights, so labels can never land on
   each other. x is in percent and y in pixels, which lets it stretch without redrawing. */
function mapHtml(m, name) {
  const wide = wideMq.matches;
  const ROW = 50, GAP = 26, MIN = 62;
  const height = (b) => Math.max(MIN, ui.mapFold.has(b.cat) ? 0 : b.items.length * ROW);
  const sides = [{ dir: 1, list: [], h: 0 }, { dir: -1, list: [], h: 0 }];
  if (wide) {
    // Biggest areas first, each to the emptier side, then back to the usual order.
    [...m.branches].sort((a, b) => height(b) - height(a)).forEach((b) => { const s = sides[0].h <= sides[1].h ? sides[0] : sides[1]; s.list.push(b); s.h += height(b) + GAP; });
    sides.forEach((s) => s.list.sort((a, b) => m.branches.indexOf(a) - m.branches.indexOf(b)));
  } else { sides[0].list = m.branches; sides[0].h = m.branches.reduce((a, b) => a + height(b) + GAP, 0); }
  const top = wide ? 0 : 96;
  const H = Math.max(wide ? 240 : 0, sides[0].h, sides[1].h) + top;
  const rootY = wide ? H / 2 : 40;
  const x = wide ? { root: 50, cat: 19, catEdge: 26.5, leaf: 31 } : { root: 6, cat: 12, catEdge: 42, leaf: 50 };
  const lines = [], nodes = [];
  let trunkEnd = 0;
  const curve = (x1, y1, x2, y2, cls, w) => lines.push(`<path class="${cls}" style="stroke-width:${w}px" d="M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}"/>`);
  for (const s of sides) {
    let y = top + (H - top - s.h) / 2 + GAP / 2;
    for (const b of s.list) {
      const h = height(b), cy = y + h / 2, fold = ui.mapFold.has(b.cat), c = `cat-${b.cat}`;
      const at = (p) => (wide ? 50 + s.dir * p : p);
      const w = Math.min(12, 3 + b.min / 60 / (ui.mapSpan === 'day' ? 0.5 : 3.5)).toFixed(1);
      if (wide) curve(50, rootY, at(x.cat), cy, c, w);
      else lines.push(`<path class="${c}" style="stroke-width:${w}px" d="M${x.root} ${cy - 20}Q${x.root} ${cy} ${x.cat} ${cy}"/>`);
      trunkEnd = cy - 20;
      const mid = wide ? `left:${at(x.cat)}%;` : `left:${x.cat}%;width:${x.catEdge - x.cat}%;`;
      nodes.push(`<button type="button" class="m-cat ${c}" style="${mid}top:${cy}px" data-act="map-fold" data-id="${b.cat}" aria-expanded="${!fold}"><strong>${area(b.cat)}</strong><span>${b.done} of ${b.total}, ${L.fmtDur(b.min)}</span></button>`);
      if (!fold) b.items.forEach((it, i) => {
        const ly = cy + (i - (b.items.length - 1) / 2) * ROW, all = it.done === it.total, o = it.first;
        curve(at(wide ? x.catEdge - 4 : x.catEdge - 2), cy, at(x.leaf), ly, `${c}${all ? ' done' : ''}`, 2);
        const one = it.total === 1;
        const stop = one ? `<button type="button" class="stop" data-act="toggle" data-id="${o.id}" data-key="${o.key}" aria-pressed="${o.done}" aria-label="${esc(it.title)}, done">${icon('check')}</button>`
          : `<span class="ring" style="--p:${Math.round((it.done / it.total) * 100)}%" aria-hidden="true"></span>`;
        const meta = one ? [ui.mapSpan === 'week' ? L.DAY_NAMES[L.dow(o.date)].slice(0, 3) : '', o.start !== null ? L.fmtTime(o.start) : 'Any time'].filter(Boolean).join(' ') : `${it.done} of ${it.total}`;
        const body = `<span class="row-title" title="${esc(it.title)}">${esc(it.title)}</span><span class="row-meta">${it.goal ? 'Goal, ' : ''}${meta}${it.star ? ', most important' : ''}</span>`;
        nodes.push(`<div class="m-leaf ${c}${all ? ' done' : ''}${wide && s.dir < 0 ? ' west' : ''}" style="${wide && s.dir < 0 ? 'right' : 'left'}:${wide ? 50 + x.leaf : x.leaf}%;top:${ly}px">${stop}${it.goal ? `<a class="row-main" href="#goals">${body}</a>` : `<button type="button" class="row-main" data-act="edit" data-id="${o.id}" data-date="${o.date}">${body}</button>`}</div>`);
      });
      y += h + GAP;
    }
  }
  if (!wide) lines.unshift(`<path class="trunk" d="M${x.root} ${rootY}V${trunkEnd}"/>`);
  const pct = m.total ? Math.round((m.done / m.total) * 100) : 0;
  return `<div class="mind" style="height:${H}px"><svg viewBox="0 0 100 ${H}" preserveAspectRatio="none" aria-hidden="true">${lines.join('')}</svg>
    <div class="m-root" style="top:${rootY}px;--p:${pct}%"><div><strong>${esc(name)}</strong><span>${pct}% done</span></div></div>${nodes.join('')}</div>`;
}

/* ---------- views ---------- */
const views = {
  today() {
    const st = L.dayStatus(state);
    const h = new Date().getHours();
    const hi = `${h >= 4 && h < 12 ? 'Good morning' : h >= 12 && h < 17 ? 'Good afternoon' : 'Good evening'}${state.settings.name ? `, ${esc(state.settings.name)}` : ''}`;
    const whole = ui.whole, habits = whole ? st.occs.filter((o) => o.n > 1) : [];
    const tally = [...new Set(habits.map((o) => o.task))].map((t) => {
      const mine = habits.filter((o) => o.task === t);
      const next = mine.find((o) => !o.done && o.start >= st.min - 15);
      return `<li class="cat-${t.cat}"><div><strong>${esc(t.title)}</strong><span>${mine.filter((o) => o.done).length} of ${mine.length}${next ? `, next at ${L.fmtTime(next.start)}` : ''}</span></div>
      <div class="pips">${mine.map((o) => `<button type="button" data-act="toggle" data-id="${t.id}" data-key="${o.key}" aria-pressed="${o.done}" aria-label="${esc(t.title)} at ${L.fmtTime(o.start)}"></button>`).join('')}</div><button type="button" class="link" data-act="times" data-id="${t.id}">Choose my times</button></li>`;
    }).join('');
    const { bed } = L.dayShape(state.settings), picks = st.min < bed - 30 ? L.quickPicks(state, st.date) : [];
    return `<header class="head"><div><p>${hi}</p><h1>${L.DAY_NAMES[L.dow(st.date)]}, ${L.fmtDate(st.date)}</h1></div>
      ${st.total ? `<p class="count"><strong>${st.done}</strong> of ${st.total} done</p>` : ''}</header>
      ${updateCard()}${recapCard(st.date)}${soonHtml(st.date)}<div class="today"><div class="t-now">${cheerCard(st)}${nowCard(st)}${missedHtml(st)}${howHtml(st)}</div>
      <section class="plan t-main">${quickForm()}
        <button type="button" class="sort-open" data-act="sort-open">${icon('sort')}<span><strong>${ui.sort ? 'Go back to sorting my list' : 'Sort my list'}</strong>${state.later.length ? `${plural(state.later.length, 'thing')} can wait: ${esc(state.later.slice(0, 2).map((x) => x.title).join(', '))}${state.later.length > 2 ? '…' : ''}` : 'Too much to do? Write it all down and see what comes first.'}</span></button>
        ${picks.length ? `<div class="picks" role="group" aria-label="Add with one tap">${picks.map((p) => `<button type="button" class="cat-${p.cat}" data-act="pick" data-title="${esc(p.title)}">${icon('plus')}${esc(p.title)}</button>`).join('')}</div>` : ''}
        <div class="sub"><h2>${whole ? 'Whole day' : 'Coming up'}</h2><button type="button" class="link" data-act="whole" aria-expanded="${whole}">${whole ? 'Show less' : 'See my whole day'}</button></div>
        ${whole ? `${ribbon(st)}${timeline(st.date)}` : comingUp(st)}
        <button type="button" class="link" data-act="setup-day">Change my day</button></section>
      <div class="t-tips">${proofHtml(st)}${mentorHtml(st)}
        ${tally ? `<section class="habits"><h2>Daily habits</h2><ul>${tally}</ul></section>` : ''}
        ${!state.settings.notify && !state.settings.notifyAsked ? `<section class="ask">${icon('bell')}<p><strong>Want a nudge when it is time?</strong></p><div class="btns"><button type="button" class="btn primary small" data-act="notify">Turn on reminders</button><button type="button" class="link" data-act="notify-no">Not now</button></div></section>` : ''}
      </div></div>`;
  },

  sort() { return sortHtml(); },

  todo() {
    const t = today(), open = state.later, done = L.doneTodos(state, t);
    return `<header class="head"><div><p>Things to do, no day needed</p><h1>To-do</h1></div>${open.length ? big(`${open.length} waiting`) : ''}</header>
      <div class="todo"><form class="quick-add" data-form="todo-add" autocomplete="off"><label for="td">Write it down so you can stop thinking about it</label>
        <div><input id="td" name="q" maxlength="160" placeholder="Renew my passport" enterkeyhint="done"><button class="btn primary">Add</button></div></form>
      ${open.length ? `<ul class="todos">${open.map((x) => `<li class="cat-${x.cat}"><button type="button" class="tick" data-act="todo-tick" data-id="${x.id}" aria-pressed="false" aria-label="${esc(x.title)}, done">${icon('check')}</button>
        <button type="button" class="row-main" data-act="todo-edit" data-id="${x.id}"><span class="row-title">${esc(x.title)}</span><span class="row-meta">${area(x.cat)}</span></button>
        <button type="button" class="btn small" data-act="todo-today" data-id="${x.id}" aria-label="Do ${esc(x.title)} today">Do today</button></li>`).join('')}</ul>`
        : `<div class="blank">${icon('todo')}<h2>${done.length ? 'All done' : 'Nothing waiting'}</h2><p>Add anything on your mind. When you are ready, tick it off or give it a day.</p></div>`}
      ${open.length > 1 ? `<button type="button" class="sort-open" data-act="sort-open">${icon('sort')}<span><strong>Sort my list</strong>Not sure where to start? See what comes first.</span></button>` : ''}
      ${done.length ? `<section><h2>Done this week</h2><ul class="todos did">${done.map((x) => `<li class="cat-${x.cat}"><button type="button" class="tick" data-act="todo-untick" data-id="${x.id}" aria-pressed="true" aria-label="${esc(x.title)}, put back on the list">${icon('check')}</button><span class="row-main"><span class="row-title">${esc(x.title)}</span><span class="row-meta">${L.relDay(x.date, t)}</span></span></li>`).join('')}</ul></section>` : ''}</div>`;
  },

  map() {
    const t = today(), week = ui.mapSpan === 'week', mon = L.mondayOf(t);
    const m = L.lifeMap(state, week ? Array.from({ length: 7 }, (_, i) => L.addDays(mon, i)) : [t]);
    const big = [...m.branches].sort((a, b) => b.min - a.min)[0];
    const span = (k, v) => `<button type="button" class="btn" data-act="map-span" data-n="${k}" aria-pressed="${ui.mapSpan === k}">${v}</button>`;
    return `<header class="head"><div><p>${week ? `${L.fmtDate(mon)} to ${L.fmtDate(L.addDays(mon, 6))}` : `${L.DAY_NAMES[L.dow(t)]}, ${L.fmtDate(t)}`}</p><h1>Life map</h1></div><div class="btns span">${span('day', 'Today')}${span('week', 'This week')}</div></header>${week ? '' : hoursHtml()}
      ${big ? `<p>Most of your time ${week ? 'this week' : 'today'} goes to <strong>${area(big.cat)}</strong>, ${L.fmtDur(big.min)}. <span class="hint">A thicker branch means more time. Tap an area to fold it.</span></p>${mapHtml(m, state.settings.name || 'You')}`
        : `<div class="blank">${icon('map')}<h2>Nothing planned</h2><p>Add a task on the Today page and it grows a branch here.</p></div>`}
      <section class="block"><h2>${m.empty.length ? 'Empty areas' : 'Your areas'}</h2><p class="hint">${m.empty.length ? 'That can be a choice. If one matters to you, add something small.' : 'Every area has something planned.'} You can also make an area for anything you like.</p><div class="btns">${m.empty.map((c) => `<button type="button" class="btn small area cat-${c}" data-act="map-add" data-id="${c}">${icon('plus')}${area(c)}</button>`).join('')}<button type="button" class="btn small" data-act="area-new">Create your own area</button></div></section>`;
  },

  calendar() {
    const t = today();
    ui.calDay ||= t; ui.calMonth ||= ui.calDay.slice(0, 7);
    const [y, m] = ui.calMonth.split('-').map(Number);
    const first = `${ui.calMonth}-01`;
    const start = L.mondayOf(first);
    const lastDay = L.iso(new Date(y, m, 0, 12));
    const cells = [];
    for (let d = start; d <= lastDay || (L.dow(d) !== 1); d = L.addDays(d, 1)) {
      const occ = L.occurrences(state, d).filter((o) => !o.quick);
      // One-time things are what you look for in a month; daily routines would drown them.
      const own = occ.filter((o) => o.task.repeat === 'none');
      const per = L.periodOn(state, d), big = L.datesOn(state, d);
      cells.push(`<button type="button" class="cell${d.slice(0, 7) !== ui.calMonth ? ' out' : ''}${d === t ? ' is-today' : ''}${per ? ` per-${per}` : ''}" data-act="cal-day" data-date="${d}" aria-pressed="${d === ui.calDay}" aria-label="${L.DAY_NAMES[L.dow(d)]} ${L.fmtDate(d)}, ${plural(own.length, 'one-time task')}, ${plural(occ.length - own.length, 'routine')}${per ? `, period ${per}` : ''}${big.map((x) => `, ${esc(x.title)}`).join('')}">
        <b>${+d.slice(8)}</b>${big.length ? `<span class="spans">${big.slice(0, 3).map((x) => `<i ${dateTint(x)} class="${x.from === d ? 'a' : ''}${x.to === d ? ' z' : ''}">${x.from === d || L.dow(d) === 1 || d === first ? esc(x.title) : ''}</i>`).join('')}</span>` : ''}<span class="names">${own.slice(0, 2).map((o) => `<i class="cat-${o.task.cat}${o.done ? ' done' : ''}">${esc(o.task.title)}</i>`).join('')}${own.length > 2 ? `<u>${own.length - 2} more</u>` : ''}</span>
        <span class="dots">${own.slice(0, 4).map((o) => `<i class="cat-${o.task.cat}"></i>`).join('')}</span></button>`);
    }
    const sel = ui.calDay;
    const load = L.loadOf(L.occurrences(state, sel));
    return `<header class="head"><h1>${L.MONTHS[m - 1]} ${y}</h1><div class="btns">
      <button type="button" class="btn icon" data-act="cal-move" data-n="-1" aria-label="Previous month">${icon('left')}</button>
      <button type="button" class="btn" data-act="cal-today">Today</button>
      <button type="button" class="btn icon" data-act="cal-move" data-n="1" aria-label="Next month">${icon('right')}</button></div></header>
      <div class="cols cal"><section><div class="wk" aria-hidden="true">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<span>${d}</span>`).join('')}</div><div class="grid">${cells.join('')}</div>
      <div class="date-list"><div class="sub"><h2>Important dates</h2><button type="button" class="btn small" data-act="date-new">Add a date</button></div>${state.dates.length ? `<ul class="dates">${L.comingDates(state, t).map((x) => dateRow(x)).join('') || '<li>Nothing is coming up.</li>'}</ul>` : '<p>Exams, holidays, birthdays. Add the first and last day, and BEVY counts down for you.</p>'}</div>
      <p class="hint">The month shows one-time tasks. Pick a day to see its routines too.${state.settings.cycleOn && state.periods.length ? ' <span class="nw"><span class="key logged"></span> Period</span> <span class="nw"><span class="key expected"></span> Expected (estimate)</span>' : ''}</p></section>
      <section class="plan">${big(String(+sel.slice(8)))}<h2>${esc(L.relDay(sel, t))}${Math.abs(L.diffDays(t, sel)) < 7 ? `, ${L.fmtDate(sel)}` : ''}</h2><p class="hint">${load ? `${L.fmtDur(load)} of focused work planned` : 'No focused work planned'}</p>${L.datesOn(state, sel).length ? `<ul class="dates on-day">${L.datesOn(state, sel).map((x) => dateRow(x, x.total > 1 ? `Day ${x.day} of ${x.total}` : '')).join('')}</ul>` : ''}${quickForm(sel)}${timeline(sel)}</section></div>`;
  },

  goals() {
    const t = today(), cur = L.mondayOf(t);
    const w = (ui.goalWeek ||= cur);
    const goals = state.goals.filter((g) => g.week === w);
    const cards = goals.map((g) => {
      const p = L.goalProgress(state, g, t);
      return `<article class="goal cat-${g.cat}"><header><div><h2>${esc(g.title)}</h2><p>${area(g.cat)}</p></div><p class="count"><strong>${p.done}</strong> of ${p.target}</p></header>
        <div class="bar" aria-hidden="true"><i style="width:${Math.min(100, (p.done / p.target) * 100)}%"></i></div>
        <ul class="sessions">${p.sessions.map((o) => `<li class="${o.done ? 'done' : ''}"><button type="button" class="tick" data-act="toggle" data-id="${o.id}" data-key="${o.key}" aria-pressed="${o.done}" aria-label="${L.DAY_NAMES[L.dow(o.date)]} session done">${icon('check')}</button><button type="button" class="link" data-act="edit" data-id="${o.id}" data-date="${o.date}">${L.DAY_NAMES[L.dow(o.date)].slice(0, 3)}${o.start !== null ? ` ${L.fmtTime(o.start)}` : ''}</button></li>`).join('')}</ul>
        ${p.done >= p.target ? '<p class="hint">Goal reached. Well done.</p>' : p.short && w >= cur ? `<p class="hint">${plural(p.short, 'session')} still to be placed on the calendar.</p>` : ''}
        <div class="btns"><button type="button" class="btn small" data-act="add-session" data-id="${g.id}">Add a session</button>
        <button type="button" class="btn small" data-act="goal-next" data-id="${g.id}">Repeat next week</button>
        <button type="button" class="link" data-act="goal-del" data-id="${g.id}">Delete</button></div></article>`;
    }).join('');
    const routines = state.tasks.filter((x) => x.repeat !== 'none' && (!x.until || x.until >= t)).map((x) => {
      const s = L.routineStats(state, x, t);
      return `<li class="cat-${x.cat}"><button type="button" class="row-main" data-act="edit" data-id="${x.id}" data-date="${t}"><span class="row-title">${esc(x.title)}</span><span class="row-meta">${esc(L.describeWhen(x, t))}</span></button>
        <span class="fort" role="img" aria-label="Last 14 days: done on ${s.days.filter((d) => d.ok).length}">${s.days.map((d) => `<i class="${d.ok ? 'ok' : d.due ? 'due' : ''}" title="${L.fmtDate(d.date)}${d.ok ? ', done' : d.due ? ', not done' : ''}"></i>`).join('')}</span>
        <span class="streak"><strong>${s.streak}</strong> in a row</span></li>`;
    }).join('');
    const wins = Object.entries(state.reviews).filter(([d, r]) => d >= w && d <= L.addDays(w, 6) && r.win).sort();
    return `${aimsHtml(t)}<header class="head later-head"><div><p>Smaller goals, ${w === cur ? 'this week' : w === L.addDays(cur, 7) ? 'next week' : w === L.addDays(cur, -7) ? 'last week' : 'week of'}</p><h2>${L.fmtDate(w)} to ${L.fmtDate(L.addDays(w, 6))}</h2></div><div class="btns">
      <button type="button" class="btn icon" data-act="week-move" data-n="-7" aria-label="Previous week">${icon('left')}</button>
      <button type="button" class="btn icon" data-act="week-move" data-n="7" aria-label="Next week">${icon('right')}</button>
      <button type="button" class="btn primary" data-act="new-goal">New weekly goal</button></div></header>
      ${goals.length ? `<div class="goals">${cards}</div>` : `<div class="blank">${icon('goals')}<h2>No weekly goals</h2><p>Choose one to three. A goal like “Finish arrays and strings” gets split into sessions, and each session lands on a day.</p></div>`}
      ${wins.length ? `<section class="block"><h2>Weekly wins</h2><ul class="wins">${wins.map(([d, r]) => `<li><strong>${L.DAY_NAMES[L.dow(d)]}</strong> ${esc(r.win)}</li>`).join('')}</ul></section>` : ''}
      <section class="block"><h2>Routines</h2>${routines ? `<p class="hint">The last 14 days</p><ul class="routines">${routines}</ul>` : '<p>Add a task with “daily” or “every Monday” and it appears here.</p>'}</section>`;
  },

  wellbeing() {
    const t = today(), s = L.sleepSummary(state, t), { wake, bed } = L.dayShape(state.settings);
    const gap = s.avg === null ? null : s.target - s.avg;
    const advice = gap === null ? 'Log a few nights and I can tell you how you are doing.'
      : gap > 45 ? `You are averaging ${L.fmtDur(gap)} under your target. Tonight, try being in bed 30 minutes earlier, by ${L.fmtTime(bed - 30)}.`
        : gap > 15 ? 'You are close to your target. Keep the same bedtime for a few nights in a row.' : 'You are meeting your target. Keep these hours, weekends included.';
    const chart = weekChart(s.nights, s.target, t, 'Sleep over the last 7 nights. The table below has the numbers.', 'Your target');
    const table = `<details><summary>See as a table</summary><table><thead><tr><th>Woke on</th><th>Asleep</th><th>Awake</th><th>Total</th></tr></thead><tbody>${s.nights.map((n) => `<tr><td>${esc(L.relDay(n.date, t))}</td>${n.min === null ? '<td colspan="3">Not logged</td>' : `<td>${L.fmtTime(n.bed)}</td><td>${L.fmtTime(n.wake)}</td><td>${L.fmtDur(n.min)}</td>`}</tr>`).join('')}</tbody></table></details>`;
    return `<header class="head"><h1>Wellbeing</h1></header><div class="well">
      <section class="block"><div class="sub"><h2>Sleep</h2><button type="button" class="btn small" data-act="log-sleep">${state.sleep[t] ? 'Change last night' : 'Log last night'}</button></div>
        ${s.nights.at(-1).min === null ? '' : `${big(L.fmtDur(s.nights.at(-1).min))}<p class="hint">asleep last night</p>`}<p>${advice}</p>${chart}${table}
        <p class="hint">Plan for tonight: screens away at ${L.fmtTime(bed - 45)}, in bed at ${L.fmtTime(bed)}, up at ${L.fmtTime(wake)}.</p></section>
      ${screenHtml(t)}${cycleHtml(t)}</div>`;
  },

  settings() {
    const s = state.settings;
    return `<header class="head"><h1>Settings</h1><div class="btns"><button type="button" class="btn primary" data-act="setup-day">Change my day</button><button type="button" class="btn" data-act="setup-again">Tell BEVY my story again</button></div></header><div class="well">
      <section class="block"><h2>About you</h2><form data-form="settings" class="fields">
        <label>Name <input name="name" maxlength="40" value="${esc(s.name)}"></label>
        <div class="pair"><label>Wake up <input type="time" name="wake" value="${s.wake}" required></label><label>Bedtime <input type="time" name="bed" value="${s.bed}" required></label></div>
        <label>Focused hours you can manage in a day <input type="number" name="focusHours" min="1" max="16" value="${s.focusHours}" required></label>
        <label>Appearance <select name="theme">${[['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']].map(([k, v]) => `<option value="${k}"${s.theme === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" name="cycleOn"${s.cycleOn ? ' checked' : ''}> Track my menstrual cycle</label>
        <div class="pair"><label>Usual cycle, days <input type="number" name="cycleLen" min="15" max="60" value="${s.cycleLen}" required></label><label>Period lasts, days <input type="number" name="periodLen" min="1" max="12" value="${s.periodLen}" required></label></div>
        <button class="btn primary">Save settings</button></form></section>
      <section class="block"><h2>Your colours</h2><p>Pick the one that feels like you. It changes at once.</p>
        <div class="pick looks" role="radiogroup" aria-label="Your colours">${Object.entries(L.LOOKS).map(([k, v]) => `<label><input type="radio" name="look" value="${k}"${s.look === k ? ' checked' : ''}><span><span data-look="${k}"></span>${v}</span></label>`).join('')}</div></section>
      <section class="block"><h2>Areas of life</h2><p>Rename these, change their colours, remove what you do not need, and add as many of your own as you like.</p>
        <ul class="areas">${L.areasOf(s).filter((a) => !a.hidden).map((a) => `<li><button type="button" class="cat-${a.id}" data-act="area-edit" data-id="${a.id}" aria-label="Change ${esc(a.name)}"><i></i>${esc(a.name)}</button></li>`).join('')}</ul>
        <div class="btns"><button type="button" class="btn primary" data-act="area-new">Create an area</button>${s.hiddenAreas.map((c) => `<button type="button" class="btn small" data-act="area-back" data-id="${c}">Bring back ${area(c)}</button>`).join('')}</div></section>
      <section class="block"><h2>Reminders</h2>
        <p>${s.notify && native ? 'Reminders are on. Each one has buttons for Done and In 10 minutes.' : s.notify ? ('Notification' in window && Notification.permission === 'granted' && !native ? 'Reminders are on. They arrive while Bevy is open, even if you are looking at another tab.' : 'Reminders are on, but this browser is not allowing pop-ups, so they only show inside Bevy. Allow notifications for this site in your browser settings, then send a test.') : 'Get a message at the start of each task, with buttons for Done and Remind me in 10 minutes.'}</p>
        <div class="btns"><button type="button" class="btn${s.notify ? '' : ' primary'}" data-act="notify">${s.notify ? 'Turn off reminders' : 'Turn on reminders'}</button>${s.notify ? '<button type="button" class="btn" data-act="notify-test">Send a test</button>' : ''}<button type="button" class="btn" data-act="water">Water times</button></div>
        <label class="check"><input type="checkbox" id="cheer-on"${s.cheer !== false ? ' checked' : ''}> Send me happy messages when I finish my day</label>
        ${native ? '<p class="hint">Your phone holds the next two weeks of reminders, so they ring even when BEVY is closed. Opening BEVY tops them up.</p>' : `<h3>Calendar file</h3><p>Browsers stop web apps once they are closed, so let your phone’s calendar do the ringing. Download the file, then add it to your calendar.</p>
        <button type="button" class="btn" data-act="ics">Download calendar file</button>
        <ul class="steps"><li><strong>Google Calendar:</strong> on a computer, make a new calendar called Bevy and turn on a notification for it. Then use Settings, Import. It will show on your phone.</li><li><strong>iPhone:</strong> open the file and choose Add All.</li><li>After big changes, delete the old Bevy calendar and import a fresh file.</li></ul>`}</section>
      ${native ? '' : `<section class="block"><h2>BEVY for Android</h2><p>The app works like this website, and its reminders ring even when it is closed.</p><a class="btn primary" href="${APK}">Download the app</a><p class="hint">To bring your plan across, save a backup here and restore it in the app.</p></section>`}
      ${ui.version ? `<section class="block"><h2>About BEVY</h2><p>You have version ${esc(ui.version)}. ${ui.update ? `Version ${esc(ui.update)} is ready. Install it over this one and your tasks stay.` : 'BEVY tells you on the Today page when a new one is out.'}</p>${ui.update ? `<a class="btn primary" href="${APK}">Update</a>` : ''}</section>` : ''}
      <section class="block"><h2>Your data</h2><p>${native ? 'Everything is stored only on this phone. Nobody else can see it, and uninstalling BEVY erases it, so save a backup every week or so.' : 'Everything is stored only in this browser. Nobody else can see it, and clearing browser data erases it, so save a backup every week or so.'}</p><p class="hint">Last backup: ${s.lastBackup ? L.fmtDate(s.lastBackup, true) : 'never'}. The backup file includes sleep and cycle notes, so keep it private.</p>
        <div class="btns"><button type="button" class="btn primary" data-act="backup">Save a backup</button><button type="button" class="btn" data-act="restore">Restore a backup</button><button type="button" class="btn danger" data-act="wipe">Erase everything</button></div>
        <input type="file" id="restore-file" accept=".json,application/json" hidden></section></div>`;
  },

  welcome: setupHtml,
  recap: recapHtml,
};

/* ---------- review: the month and the year ----------
   A few plain facts, biggest first. Cycle dates are left out on purpose. */
const monthName = (m) => L.MONTHS[+m.slice(5) - 1];
const shade = (n, most) => (n ? Math.round(35 + (n / most) * 65) : 0);
function recapHtml() {
  const t = today(), year = ui.recapSpan === 'year', week = ui.recapSpan === 'week';
  ui.recap ||= L.monthOf(t); ui.recapWeek ||= L.mondayOf(t);
  const span = (k, v) => `<button type="button" class="btn" data-act="recap-span" data-n="${k}" aria-pressed="${ui.recapSpan === k}">${v}</button>`;
  const y = ui.recap.slice(0, 4), r = week ? L.weekRecap(state, ui.recapWeek, t) : year ? L.yearRecap(state, y, t) : L.monthRecap(state, ui.recap, t);
  const title = week ? `${L.fmtDate(ui.recapWeek)} to ${L.fmtDate(L.addDays(ui.recapWeek, 6))}` : year ? y : `${monthName(ui.recap)} ${y}`, what = ui.recapSpan, newer = week ? ui.recapWeek < L.mondayOf(t) : year ? y < t.slice(0, 4) : ui.recap < L.monthOf(t);
  const head = `<header class="head"><div><p>${r.over ? `Your ${what} in review` : `The ${what} so far, day ${r.soFar} of ${r.days.length}`}</p><h1>${title}</h1></div><div class="btns span">${span('week', 'Week')}${span('month', 'Month')}${span('year', 'Year')}
    <button type="button" class="btn icon" data-act="recap-move" data-n="-1" aria-label="Previous ${what}">${icon('left')}</button>${newer ? `<button type="button" class="btn icon" data-act="recap-move" data-n="1" aria-label="Next ${what}">${icon('right')}</button>` : ''}</div></header>`;
  const total = r.tasks + r.habits;
  if (!total && !r.wins.length) return `${head}<div class="blank">${icon('recap')}<h2>Nothing done yet</h2><p>${r.over ? `BEVY has no finished tasks for this ${what}.` : 'Finish one thing today and your review starts here.'}</p></div>`;
  const who = state.settings.name ? `${esc(state.settings.name)}, you` : 'You', top = r.areas[0]?.min;
  const facts = [
    year && r.top && ['Strongest month', monthName(r.top.month), `${plural(r.top.n, 'thing')} finished on ${plural(r.top.active, 'day')}.`],
    r.routine && r.routine.kept > 1 && ['Steadiest routine', esc(r.routine.title), `Done on ${r.routine.kept} days${r.routine.best > 1 ? `, up to ${r.routine.best} in a row` : ''}.`],
    r.best && r.best.n > 1 && ['Fullest day', `${L.DAY_NAMES[L.dow(r.best.date)]}, ${L.fmtDate(r.best.date)}`, `You ticked off ${r.best.n} things.`],
    r.goals && ['Weekly goals', `${r.reached} of ${r.goals} reached`, r.reached ? 'You planned it, then you did it.' : 'A smaller goal may fit better.'],
    r.sleep !== null && ['Sleep', L.fmtDur(r.sleep), `On average each night. Your target is ${L.fmtDur(L.sleepTarget(state.settings))}.`],
    r.travel > 0 && ['On the way', r.travel < 90 ? L.fmtDur(r.travel) : plural(Math.round(r.travel / 60), 'hour'), 'Planned travel time. It is part of your day too.'],
    r.screen !== null && ['Screen time', L.fmtDur(r.screen), `On average each day. Your limit is ${L.fmtDur(state.settings.screenLimit)}.`],
  ].filter(Boolean);
  return `${head}<div class="recap">
    <section class="r-hero${year ? ' wide' : ''}"><p>${who} finished</p><p class="r-big">${total}</p><p>${[r.tasks && plural(r.tasks, 'task'), r.habits && plural(r.habits, 'small habit')].filter(Boolean).join(' and ')}${r.min ? `, about ${r.min < 90 ? L.fmtDur(r.min) : plural(Math.round(r.min / 60), 'hour')} of planned time` : ''}</p></section>
    ${year ? yearDays(r) : monthDays(r)}
    ${year ? '' : planVsDone(r)}
    ${year || week ? '' : improvedHtml(t)}
    ${r.areas.length ? `<section class="r-areas"><h2>Time by area</h2><ul>${r.areas.slice(0, 6).map((a) => `<li class="cat-${a.cat}"><span>${area(a.cat)}</span><span>${L.fmtDur(a.min)}</span><i style="width:${(a.min / top) * 100}%"></i></li>`).join('')}</ul></section>` : ''}
    ${facts.length ? `<div class="r-facts">${facts.map(([k, v, d]) => `<section class="r-fact"><h2>${k}</h2><p class="r-mid">${v}</p><p>${d}</p></section>`).join('')}</div>` : ''}
    ${r.wins.length ? `<section class="r-wins"><h2>Your wins</h2><ul>${(ui.allWins ? r.wins : r.wins.slice(-8)).map((w) => `<li><span>${L.fmtDate(w.date)}</span>${esc(w.text)}</li>`).join('')}</ul>${r.wins.length > 8 && !ui.allWins ? `<button type="button" class="link" data-act="all-wins">Show all ${r.wins.length}</button>` : ''}</section>` : ''}
    <section class="r-end"><p class="r-mid">${r.over ? `That was your ${week ? 'week' : year ? y : monthName(ui.recap)}.` : `And the ${what} is not over yet.`}</p><p>${r.over ? `Every one of these was a choice you made. Take what worked into the next ${what}.` : 'Every tick you add today shows up here.'}</p><div class="btns"><button type="button" class="btn small" data-act="share" data-n="${what}">Make a picture to share</button></div></section></div>`;
}
/** Planned next to done, one line for each thing, so it is clear what holds and what slips. */
function planVsDone(r) {
  const xs = r.plan.filter((x) => x.due).sort((a, b) => a.small - b.small || b.due - a.due || b.done / b.due - a.done / a.due), real = xs.filter((x) => !x.small), all = real.length ? real : xs; if (!all.length) return '';
  const due = all.reduce((n, x) => n + x.due, 0), done = all.reduce((n, x) => n + x.done, 0), pct = Math.round((done / due) * 100);
  const weak = real.filter((x) => x.due >= 3 && x.done / x.due < .5 && findTask(x.id)?.repeat !== 'none' && findTask(x.id)).sort((a, b) => a.done / a.due - b.done / b.due)[0], show = ui.allPlan ? xs : xs.slice(0, 8);
  return `<section class="r-plan"><h2>Planned and done</h2><p>You did <strong>${done} of ${due}</strong> things you planned. That is ${pct}%.</p>
    <ul>${show.map((x) => `<li class="cat-${x.cat}"><span>${esc(x.title)}</span><span>${x.done === x.due ? `All ${x.due}` : `${x.done} of ${x.due}`}</span><i><b style="width:${(x.done / x.due) * 100}%"></b></i></li>`).join('')}</ul>
    ${xs.length > 8 && !ui.allPlan ? `<button type="button" class="link" data-act="all-plan">Show all ${xs.length}</button>` : ''}
    ${weak ? `<div class="r-tip"><p><strong>${esc(weak.title)}</strong> happened ${weak.done ? `${weak.done} of ${weak.due} times` : 'none of the planned times'}. Maybe its time does not suit you.</p><button type="button" class="btn small" data-act="edit" data-id="${weak.id}">Change its time</button></div>` : ''}
    ${r.over ? '' : '<p class="hint">Today only counts what you have already ticked.</p>'}</section>`;
}
function monthDays(r) {
  const most = Math.max(1, ...r.days.map((d) => d.n));
  return `<section class="r-days"><h2>${plural(r.active, 'active day')}</h2><div class="r-grid" role="img" aria-label="${r.active} of ${r.soFar} days with something done">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => `<b>${d}</b>`).join('')}${'<i class="off"></i>'.repeat((L.dow(r.days[0].date) + 6) % 7)}${r.days.map((d) => `<i class="${d.future ? 'later' : ''}${d.n ? ' on' : ''}" style="--a:${shade(d.n, most)}%" title="${L.fmtDate(d.date)}: ${d.n} done"><span>${+d.date.slice(8)}</span></i>`).join('')}</div><p class="hint">Stronger colour means more done that day.</p></section>`;
}
/** The whole year in one picture: a row for each month, a square for each day. */
function yearDays(r) {
  const most = Math.max(1, ...r.days.map((d) => d.n)), t = L.monthOf(today());
  return `<section class="r-year"><h2>${plural(r.active, 'active day')}</h2><div class="y-rows">${r.months.map((m) => `<button type="button" data-act="recap-open" data-n="${m.month}"${m.month > t ? ' disabled' : ''} aria-label="${monthName(m.month)}: ${plural(m.n, 'thing')} finished on ${plural(m.active, 'day')}"><b>${monthName(m.month).slice(0, 3)}</b><span class="y-days">${m.days.map((d) => `<i class="${d.future ? 'later' : ''}${d.n ? ' on' : ''}" style="--a:${shade(d.n, most)}%"></i>`).join('')}</span><em>${m.n || ''}</em></button>`).join('')}</div>
    <p class="hint">Each square is one day. Stronger colour means more done. Tap a month to open it.</p></section>`;
}
function improvedHtml(t) {
  const x = L.improvement(state, ui.recap, t); if (!x) return '';
  const prev = monthName(x.prev), label = { tasks: 'Tasks finished', habits: 'Small habits', days: 'Days you showed up', sleep: 'Sleep each night', screen: 'Screen time each day' };
  const val = (i, v) => (['sleep', 'screen'].includes(i.id) ? L.fmtDur(v) : v);
  const row = (i) => `<li class="${i.better ? 'up' : ''}"><span>${label[i.id]}</span><strong>${val(i, i.now)}</strong><small>was ${val(i, i.was)}</small></li>`;
  const up = x.items.filter((i) => i.better), rest = x.items.filter((i) => !i.better);
  return `<section class="r-up"><h2>${up.length ? 'Getting better' : `Since ${prev}`}</h2>
    ${up.length ? `<ul>${up.map(row).join('')}</ul>` : `<p>${rest.every((i) => i.better === null) ? `You kept the same pace as ${prev}. Steady counts too.` : `${prev} was a stronger month. Pick one of these to work on next.`}</p>`}${rest.length ? `${up.length ? `<h3>${rest.every((i) => i.better === null) ? 'About the same' : 'Room to grow'}</h3>` : ''}<ul>${rest.map(row).join('')}</ul>` : ''}
    ${x.partial ? `<p class="hint">To be fair, this compares the first ${x.days} days of both months.</p>` : ''}</section>`;
}
/** A card on Today while a finished month is still fresh. */
function recapCard(t) {
  const m = L.recapDue(t); if (!m || state.settings.recapSeen === m) return '';
  const r = L.monthRecap(state, m, t), n = r.tasks + r.habits; if (!n) return '';
  return `<section class="recap-card"><p><strong>Your ${L.MONTHS[+m.slice(5) - 1]} recap is ready.</strong> You finished ${plural(n, 'thing')}.</p><div class="btns"><button type="button" class="btn small" data-act="recap-open" data-n="${m}">See my month</button>${m.endsWith('-12') ? `<button type="button" class="btn small" data-act="recap-year" data-n="${m}">See my whole year</button>` : ''}<button type="button" class="link" data-act="recap-hide" data-n="${m}">Not now</button></div></section>`;
}

/** Seven bars with a dashed line across. Each day: {date, min}, min null when unknown. */
function weekChart(days, line, t, label, lineLabel) {
  const top = Math.max(line, ...days.map((d) => d.min || 0)) * 1.12;
  const short = (m) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}` : ''}`);
  return `<div class="sleep-chart" role="img" aria-label="${label}"><div class="goal-line" style="bottom:${(line / top) * 100}%"></div>
    ${days.map((d) => `<div class="col" title="${L.fmtDate(d.date)}: ${d.min === null ? 'not logged' : L.fmtDur(d.min)}"><i style="height:${d.min === null ? 0 : (d.min / top) * 100}%">${d.min === null ? '' : `<b>${short(d.min)}</b>`}</i></div>`).join('')}</div>
    <div class="sleep-x" aria-hidden="true">${days.map((d) => `<span>${d.date === t ? 'Today' : L.DAY_NAMES[L.dow(d.date)].slice(0, 3)}</span>`).join('')}</div><p class="hint"><span class="dash"></span> ${lineLabel}, ${L.fmtDur(line)}</p>`;
}

function screenHtml(t) {
  const s = L.screenSummary(state, t), apps = ui.screenApps, auto = ui.screenAllowed, most = apps[0]?.minutes;
  const any = s.days.some((d) => d.min !== null);
  const line = s.min === null ? '' : s.over ? `${L.fmtDur(s.over)} over your limit.` : `${L.fmtDur(s.limit - s.min)} left before your limit.`;
  return `<section class="block screen"><div class="sub"><h2>Screen time</h2>${auto ? '' : '<button type="button" class="btn small" data-act="log-screen">Log screen time</button>'}</div>
    ${s.min === null ? '' : `<p class="big-line"><strong>${L.fmtDur(s.min)}</strong> today. ${line}</p>`}
    ${native && !auto ? '<p>BEVY can read this from your phone. Your phone will open a settings page: find BEVY in the list and switch it on.</p><button type="button" class="btn primary" data-act="screen-allow">Allow screen time</button><p class="hint">Is the switch grey? Open your phone’s Settings, Apps, BEVY, tap the three dots at the top, choose Allow restricted settings, then try again.</p>'
      : native ? '' : `<p>${any ? '' : 'A website cannot see your screen time, so log it here. '}Your phone shows the number in its settings, under Digital Wellbeing on Android or Screen Time on iPhone.</p>`}
    ${any ? weekChart(s.days, s.limit, t, `Screen time over the last 7 days: ${s.days.filter((d) => d.min !== null).map((d) => `${L.relDay(d.date, t)} ${L.fmtDur(d.min)}`).join(', ')}`, 'Your limit') : ''}
    ${s.avg === null ? '' : `<p class="hint">Average of the days before today: ${L.fmtDur(s.avg)}.</p>`}
    ${apps.length ? `<h3>Most used today</h3><ul class="apps">${apps.map((a) => `<li><span>${esc(a.name)}</span><span>${L.fmtDur(a.minutes)}</span><i style="width:${(a.minutes / most) * 100}%"></i></li>`).join('')}</ul>` : ''}
    <label class="limit">My daily limit <select id="screen-limit">${[...new Set([30, 60, 90, 120, 150, 180, 240, 300, 360, 480, s.limit])].sort((a, b) => a - b).map((m) => `<option value="${m}"${m === s.limit ? ' selected' : ''}>${L.fmtDur(m)}</option>`).join('')}</select></label>
    ${auto ? '<p class="hint">App names are read only to show this list. BEVY saves just the daily totals, on this phone.</p>' : ''}</section>`;
}

const PHASE = {
  period: ['Period', 'Rest more if you need to. Shorter study blocks, warm food and an easy walk are enough.'],
  follicular: ['After your period', 'Many people feel their energy rise in these days. If you do too, use it for hard problems and new skills.'],
  ovulation: ['Mid-cycle, around ovulation', 'Energy is often good about now. A fine time for interviews and longer sessions if you feel up to it.'],
  luteal: ['Before your next period', 'Energy can dip in the last days. Protect your sleep, and finish open work before starting something big.'],
  late: ['Later than estimated', 'Stress, travel, illness and poor sleep can all shift a cycle. If it stays away or worries you, talk to a doctor.'],
};
function cycleHtml(t) {
  if (!state.settings.cycleOn) return '<section class="block"><h2>Cycle</h2><p>Log when your period starts and Bevy estimates the next one and lightens those days.</p><button type="button" class="btn small" data-act="cycle-on">Turn on cycle tracking</button></section>';
  const c = L.cycleInfo(state, t);
  const past = [...state.periods].sort().reverse().slice(0, 6);
  return `<section class="block"><div class="sub"><h2>Cycle</h2></div>
    ${c ? `<p class="big-line"><strong>Day ${c.day}</strong> ${PHASE[c.phase][0]}</p><p>${c.late ? `${plural(c.late, 'day')} later than estimated. ` : c.inDays === 0 ? 'Your next period is estimated to start today. ' : `Next period around ${L.fmtDate(c.next)}, in about ${plural(c.inDays, 'day')}. `}${PHASE[c.phase][1]}</p>
      <div class="cyc" aria-hidden="true">${Array.from({ length: c.len }, (_, i) => `<i class="${i < state.settings.periodLen ? 'p' : ''}${i + 1 === c.day ? ' me' : ''}"></i>`).join('')}</div>
      ${c.unusual ? '<p class="msg alert">Your recent cycles were shorter than 21 days or longer than 35. That can be normal for you, and it is worth mentioning to a doctor.</p>' : ''}
      <p class="hint">${c.fromHistory ? `Estimated from your last ${plural(c.fromHistory, 'cycle')}` : `Estimated from a ${c.len}-day cycle`}. Estimates can be off by several days. Do not use them for birth control or medical decisions.</p>` : '<p>Add the day your last period started to see estimates.</p>'}
    <form data-form="period" class="inline"><label>Period started on <input type="date" name="d" max="${t}" value="${t}" required></label><button class="btn">Save date</button></form>
    ${past.length ? `<ul class="chips">${past.map((d) => `<li>${L.fmtDate(d, true)}<button type="button" class="btn icon plain" data-act="period-del" data-date="${d}" aria-label="Remove ${L.fmtDate(d, true)}">${icon('x')}</button></li>`).join('')}</ul>` : ''}</section>`;
}

/* ---------- render ---------- */
const NAV = [['today', 'Today'], ['todo', 'To-do'], ['map', 'Map'], ['calendar', 'Calendar'], ['goals', 'Goals'], ['wellbeing', 'Wellbeing'], ['recap', 'Review'], ['settings', 'Settings']];
const EXTRA = ['map', 'wellbeing', 'recap', 'settings']; // on a phone these sit behind More, so each tab is easy to hit
/** One broken page must not take the rest of BEVY with it. */
function draw(view) {
  try { return views[view](); } catch (e) {
    console.error(e);
    return `<div class="blank wrong" role="alert">${icon('alert')}<h2>Page not opened</h2><p>Your days are still saved. Try again. If it keeps happening, save a backup first, so nothing can be lost.</p><div class="btns"><button type="button" class="btn primary" data-act="reload">Try again</button><button type="button" class="btn" data-act="backup">Save a backup</button></div></div>`;
  }
}
const wideMq = matchMedia('(min-width: 1021px)');
const darkMq = matchMedia('(prefers-color-scheme: dark)');
function render() {
  const s = state.settings;
  document.documentElement.dataset.look = s.look;
  document.documentElement.dataset.theme = s.theme === 'auto' ? (darkMq.matches ? 'dark' : 'light') : s.theme;
  native?.SystemBars?.setStyle({ style: document.documentElement.dataset.theme === 'dark' ? 'DARK' : 'LIGHT' }).catch(() => {});
  $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
  const setup = !s.ready || !!ui.setup, view = setup ? 'welcome' : ui.view;
  $('#area-tints').textContent = s.areas.map((a) => `.cat-${a.id}{--c:var(--${a.tint})}`).join('');
  // Redrawing replaces the elements, so remember what had focus and hand it back.
  const f = document.activeElement;
  const sel = f && $('#main').contains(f) ? (f.id ? `#${CSS.escape(f.id)}` : f.dataset.act ? ['act', 'id', 'key', 'date', 'n'].filter((k) => f.dataset[k]).map((k) => `[data-${k}="${CSS.escape(f.dataset[k])}"]`).join('') : null) : null;
  document.body.classList.toggle('no-nav', setup);
  $('#nav').innerHTML = !setup ? `<p class="brand"><img src="icons/icon-192.png" alt="" width="36" height="36"> BEVY</p>${NAV.map(([k, v]) => `<a href="#${k}"${EXTRA.includes(k) ? ' class="extra"' : ''}${k === (view === 'sort' ? 'today' : view) ? ' aria-current="page"' : ''}>${icon(k)}<span>${v}</span></a>`).join('')}<button type="button" class="on-more" data-act="more" aria-haspopup="dialog"${EXTRA.includes(view) ? ' aria-current="true"' : ''}>${icon('more')}<span>More</span></button>` : '';
  $('#main').innerHTML = `${!setup ? `<a class="gear" href="#settings" aria-label="Settings"${view === 'settings' ? ' aria-current="page"' : ''}>${icon('settings')}</a>` : ''}${draw(view)}`;
  document.title = view === 'today' || view === 'welcome' ? 'Bevy' : `${view === 'sort' ? 'Sort my list' : NAV.find(([k]) => k === view)[1]} | Bevy`;
  if (sel) $('#main').querySelector(sel)?.focus({ preventScroll: true });
}
function route() {
  const h = location.hash.slice(1);
  if (h === 'main') return;
  ui.view = h === 'sort' || NAV.some(([k]) => k === h) ? h : 'today';
  render(); scrollTo(0, 0);
  if (ui.view === 'wellbeing') readScreen().catch(console.error);
}

/* ---------- dialogs ---------- */
const dlg = $('#dlg');
function openDialog(title, body) {
  document.body.append($('#toast')); // it may be inside the dialog we are about to refill
  dlg.innerHTML = `<div class="dlg-head"><h2 id="dlg-title">${esc(title)}</h2><button type="button" class="btn icon plain" data-act="close" aria-label="Close">${icon('x')}</button></div>${body}`;
  if (!dlg.open) dlg.showModal();
}
dlg.addEventListener('close', () => { document.body.append($('#toast')); render(); });
dlg.addEventListener('pointerdown', (e) => { if (e.target === dlg) dlg.close(); });

const timeRow = (v = '', orig = '') => `<div class="time-row"><input type="time" name="time" value="${v}" data-orig="${orig}" aria-label="Time"><button type="button" class="btn icon plain" data-act="time-del" aria-label="Remove this time">${icon('x')}</button></div>`;
function taskDialog(t, date) {
  const isNew = !findTask(t.id);
  // A one-time task that was pushed later shows the time it now has.
  const shown = t.times.map((x, i) => (t.repeat === 'none' && t.moved[`${t.date}#${i}`]) || x);
  const goals = [...state.aims.filter((a) => !a.reached || a.id === t.goalId), ...state.goals.filter((g) => g.week >= L.mondayOf(today()) || g.id === t.goalId)];
  openDialog(isNew ? 'New task' : 'Edit task', `<form data-form="task" data-id="${t.id}" class="fields">
    <label>What needs doing <input name="title" maxlength="120" value="${esc(t.title)}" required></label>
    ${catField(t.cat)}
    <div class="pair"><label>Minutes it takes <input type="number" name="dur" min="1" max="720" value="${t.dur}" required></label><label>Repeats <select name="repeat">${[['none', 'Just once'], ['daily', 'Every day'], ['weekly', 'On chosen days']].map(([k, v]) => `<option value="${k}"${t.repeat === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div>
    <label><span class="date-label">Date</span> <input type="date" name="date" value="${t.date}" required></label>
    <div class="only-weekly">${dayToggles('days', t.days.length ? t.days : [L.dow(t.date)])}</div>
    <label class="only-repeat">Last day, if any <input type="date" name="until" value="${t.until || ''}"></label>
    <div class="times"><span>At what time</span><div class="time-list">${shown.map((x, i) => timeRow(x, i)).join('')}</div><button type="button" class="link" data-act="time-add">Add a time</button></div>
    ${goals.length ? `<label>Counts toward <select name="goalId"><option value="">No goal</option>${goals.map((g) => `<option value="${g.id}"${g.id === t.goalId ? ' selected' : ''}>${esc(g.title)}</option>`).join('')}</select></label>` : ''}
    <label class="check"><input type="checkbox" name="remind"${t.remind ? ' checked' : ''}> Remind me at these times</label>
    <label class="check"><input type="checkbox" name="star"${t.star ? ' checked' : ''}> This is the most important one</label>
    <label>Notes <textarea name="note" rows="2" maxlength="1000">${esc(t.note)}</textarea></label>
    <div class="btns"><button class="btn primary">Save</button>
    ${!isNew && date === today() && t.times.length === 1 && !L.isTrip(t) && !t.done[`${date}#0`] ? `<button type="button" class="btn" data-act="later" data-id="${t.id}" data-key="${date}#0">Do it later today</button>` : ''}
    ${!isNew && t.repeat !== 'none' && date && L.occursOn(t, date) ? `<button type="button" class="btn" data-act="skip" data-id="${t.id}" data-date="${date}">Skip ${esc(L.relDay(date, today()).toLowerCase())}</button>` : ''}
    ${isNew ? '' : `<button type="button" class="btn danger" data-act="del-task" data-id="${t.id}">${t.repeat === 'none' ? 'Delete' : 'Delete routine'}</button>`}</div></form>`);
  draft = isNew ? t : null;
  syncTaskForm();
}
let draft = null;
function syncTaskForm() {
  const f = $('form[data-form=task]', dlg);
  if (!f) return;
  const r = f.elements.repeat.value;
  $('.only-weekly', f).hidden = r !== 'weekly';
  $('.only-repeat', f).hidden = r === 'none';
  $('.date-label', f).textContent = r === 'none' ? 'Date' : 'Starts';
}

/** Pick when a through-the-day habit such as water happens. */
function timesDialog(t) {
  const isNew = !findTask(t.id), T = t.times;
  const gap = T.length > 1 ? (L.toMin(T[1]) - L.toMin(T[0]) + 1440) % 1440 : 120;
  const steps = [[30, '30 minutes'], [60, 'hour'], [90, '1½ hours'], [120, '2 hours'], [180, '3 hours'], [240, '4 hours']];
  if (!steps.some(([k]) => k === gap)) steps.unshift([gap, L.fmtDur(gap)]);
  openDialog('My times', `<form data-form="times" data-id="${t.id}" class="fields"><p>${esc(t.title)}</p>
    <div class="pair"><label>First one at <input type="time" name="from" value="${T[0] || state.settings.wake}" required></label><label>Last one by <input type="time" name="to" value="${T.at(-1) || '20:00'}" required></label></div>
    <label>Every <select name="step">${steps.map(([k, v]) => `<option value="${k}"${k === gap ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    <p class="times-out" aria-live="polite"></p>
    <label class="check"><input type="checkbox" name="remind"${t.remind ? ' checked' : ''}> Remind me each time</label>
    <div class="btns"><button class="btn primary">Save times</button>${isNew ? '' : `<button type="button" class="link" data-act="edit" data-id="${t.id}" data-date="${today()}">Set each time by hand</button>`}</div></form>`);
  draft = isNew ? t : null;
  showTimes();
}
const readTimes = (f) => (f.elements.from.value && f.elements.to.value ? L.spread(f.elements.from.value, f.elements.to.value, +f.elements.step.value) : []);
function showTimes() {
  const f = $('form[data-form=times]', dlg); if (!f) return;
  const x = readTimes(f);
  $('.times-out', f).textContent = x.length ? `${plural(x.length, 'time')} a day: ${x.map(L.fmtTime).join(', ')}` : '';
}

function overdueDialog() {
  const list = L.overdue(state, today());
  if (!list.length) { if (dlg.open) dlg.close(); return; }
  openDialog('Left over', `<p>One decision each, then they stop following you around.</p><ul class="leftover">${list.map((t) => `<li class="cat-${t.cat}"><div><strong>${esc(t.title)}</strong><span>${esc(L.relDay(t.date, today()))}</span></div><div class="btns">
    ${[['today', 'Today'], ['tomorrow', 'Tomorrow'], ['done', 'Already done'], ['drop', 'Let it go']].map(([k, v]) => `<button type="button" class="btn small" data-act="sort" data-id="${t.id}" data-to="${k}">${v}</button>`).join('')}</div></li>`).join('')}</ul>`);
}

/* ---------- actions ---------- */
const occOf = (id, key) => L.occurrences(state, key.slice(0, 10)).find((o) => o.id === id && o.key === key);
function retime(t, key, time) {
  if (t.repeat === 'none' && t.times.length <= 1) { t.times = [time]; t.moved = {}; } else t.moved[key] = time;
}
function redate(t, date) { t.date = date; t.done = {}; t.moved = {}; }
function toTomorrow(o) {
  const d = L.addDays(o.date, 1);
  const time = o.start === null ? undefined : L.findSlot(state, d, o.task.dur, o.start) || L.findSlot(state, d, o.task.dur, 0) || undefined;
  L.moveOccurrence(state, o.id, o.date, o.i, d, time);
}
async function download(name, text, type) {
  if (native) { // a phone app has no downloads bar, so let the person choose where the file goes
    try {
      const { uri } = await native.Filesystem.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
      await native.Share.share({ title: name, files: [uri], dialogTitle: 'Save or send this file' });
    } catch (e) { if (!/cancel/i.test(e.message || '')) throw e; }
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
function areaDialog(a) {
  const isNew = !a, used = L.areasOf(state.settings).map((x) => x.tint);
  const tint = a?.tint || L.TINTS.find((t) => !used.includes(t)) || L.TINTS[used.length % L.TINTS.length];
  openDialog(isNew ? 'New area' : 'Edit area', `<form data-form="area" data-id="${a?.id || ''}" class="fields">
    <label>Name <input name="name" maxlength="30" value="${esc(a?.name)}" placeholder="Garden, Music, Prayer" required></label>
    <fieldset class="tints"><legend>Colour</legend>${L.TINTS.map((t, i) => `<label><input type="radio" name="tint" value="${t}" aria-label="Colour ${i + 1}"${t === tint ? ' checked' : ''}><span style="--c:var(--${t})"></span></label>`).join('')}</fieldset>
    <label class="check"><input type="checkbox" name="focus"${a?.focus ? ' checked' : ''}> It needs focus, so count it when checking if my day is too full</label>
    ${isNew ? '<p class="hint">Tasks that mention this name go here by themselves.</p>' : ''}
    <div class="btns"><button class="btn primary">${isNew ? 'Create area' : 'Save'}</button>${isNew || a.id === 'personal' ? '' : `<button type="button" class="btn danger" data-act="area-del" data-id="${a.id}">Remove</button>`}</div></form>`);
}
const newGoalDialog = () => {
  const w = ui.goalWeek, t = today();
  const from = w > t ? w : t;
  openDialog('New weekly goal', `<form data-form="goal" class="fields"><label>What do you want to finish this week? <input name="title" maxlength="120" placeholder="Finish arrays and strings" required></label>
    ${catField('study')}
    <div><span class="lab">Work on it on these days</span>${dayToggles('days', [1, 3, 5].filter((d) => L.addDays(w, (d + 6) % 7) >= from))}</div>
    <div class="pair"><label>Start at <input type="time" name="time" value="18:00"></label><label>Minutes each time <input type="number" name="dur" min="5" max="720" value="60" required></label></div>
    <div class="btns"><button class="btn primary">Add goal</button></div></form>`);
};

function showReview(month) {
  ui.recap = month; ui.allWins = false;
  if (month === L.recapDue(today())) { state.settings.recapSeen = month; save(); }
  if (location.hash === '#recap') { render(); scrollTo(0, 0); } else location.hash = 'recap';
}
const acts = {
  close: () => dlg.close(),
  'map-span'(d) { ui.mapSpan = d.n; render(); },
  'map-fold'(d) { if (!ui.mapFold.delete(d.id)) ui.mapFold.add(d.id); render(); },
  'map-add'(d) { taskDialog(L.newTask({ cat: d.id, date: today() }), today()); },
  'area-new': () => areaDialog(),
  'area-edit'(d) { areaDialog(L.areasOf(state.settings).find((a) => a.id === d.id)); },
  'area-back'(d) { commit(() => { state.settings.hiddenAreas = state.settings.hiddenAreas.filter((x) => x !== d.id); }); },
  'area-del'(d) {
    const own = !L.CATS[d.id], n = state.tasks.filter((t) => t.cat === d.id).length;
    commit(() => L.removeArea(state, d.id), own && n ? `Removed. ${plural(n, 'task')} moved to ${L.areaName(state.settings, 'personal')}.` : n ? 'Removed from your choices. Its tasks are still on your map.' : 'Removed.');
    dlg.close();
  },
  'recap-open'(d) { ui.recapSpan = 'month'; showReview(d.n); },
  'recap-year'(d) { ui.recapSpan = 'year'; showReview(d.n); },
  'recap-span'(d) { ui.recapSpan = d.n; ui.allWins = false; const now = L.monthOf(today()); if (ui.recap > now) ui.recap = now; render(); },
  'recap-move'(d) { ui.allWins = false; if (ui.recapSpan === 'week') { ui.recapWeek = L.addDays(ui.recapWeek, d.n * 7); render(); return; } ui.recap = L.addMonths(ui.recap, d.n * (ui.recapSpan === 'year' ? 12 : 1)); render(); },
  'all-wins'() { ui.allWins = true; render(); },
  'recap-hide'(d) { commit(() => { state.settings.recapSeen = d.n; }, 'You can always find it under Review.', false); },
  more() { openDialog('More', `<nav class="more" aria-label="More pages">${NAV.filter(([k]) => EXTRA.includes(k)).map(([k, v]) => `<a href="#${k}" data-act="close"${k === ui.view ? ' aria-current="page"' : ''}>${icon(k)}${v}</a>`).join('')}</nav>`); },
  reload() { location.reload(); },
  whole() { ui.whole = !ui.whole; render(); },
  'more-tips'() { ui.moreTips = !ui.moreTips; render(); },
  pick(d) {
    const st = L.dayStatus(state), p = L.quickPicks(state, st.date).find((x) => x.title === d.title); if (!p) return;
    const slot = L.findSlot(state, st.date, p.dur, st.min + 5);
    commit(() => state.tasks.push(L.newTask({ ...p, date: st.date, times: slot ? [slot] : [] })), slot ? `${p.title}: today at ${L.fmtTime(slot)}.` : `${p.title}: added for any time today.`);
  },
  'missed-done'() { const xs = slipped(L.dayStatus(state)); let win; commit(() => { xs.forEach((o) => { o.task.done[o.key] = true; }); win = L.winNow(state, xs.at(-1).task, today()); }, `${plural(xs.length, 'task')} done.`); celebrate(win); },
  'missed-drop'() {
    const xs = slipped(L.dayStatus(state)).sort((a, b) => b.i - a.i), once = xs.filter((o) => o.task.repeat === 'none').length;
    commit(() => xs.forEach((o) => { if (o.task.repeat === 'none') toTomorrow(o); else o.task.skip[o.date] = true; }), once ? `Cleared. ${plural(once, 'one-time task')} moved to tomorrow.` : 'Cleared for today.');
  },
  'sleep-usual'() { const s = state.settings; commit(() => { state.sleep[today()] = { bed: s.bed, wake: s.wake, q: 2 }; }, 'Sleep logged.'); },
  'update-later'() { localStorage.setItem(UPDATE_KEY, JSON.stringify({ ...updateNote(), quiet: Date.now() + 2 * 864e5 })); render(); toast('Okay. You can also update from Settings.'); },
  'todo-tick'(d) { const x = state.later.find((y) => y.id === d.id); if (x) commit(() => L.tickTodo(state, d.id, today()), `“${x.title}” is done. Well done.`); },
  'todo-untick'(d) { commit(() => L.untickTodo(state, d.id), 'Back on your list.'); },
  'todo-today'(d) { commit(() => L.planTodo(state, d.id, today()), 'Added to today.'); },
  'todo-del'(d) { commit(() => { state.later = state.later.filter((x) => x.id !== d.id); }, 'Deleted.'); dlg.close(); },
  'todo-edit'(d) {
    const x = state.later.find((y) => y.id === d.id); if (!x) return;
    openDialog('Change this', `<form data-form="todo" data-id="${x.id}" class="fields"><label>What needs doing? <input name="title" maxlength="120" value="${esc(x.title)}" required></label>${catField(x.cat)}
      <div class="pair"><label>Day, if you know it <input type="date" name="date" min="${today()}"></label><label>Time <input type="time" name="time"></label></div><p class="hint">Give it a day and it moves to your calendar.</p>
      <div class="btns"><button class="btn primary">Save</button><button type="button" class="btn danger" data-act="todo-del" data-id="${x.id}">Delete</button></div></form>`);
  },
  'sort-open'() { ui.sort ||= newSort(); location.hash = 'sort'; },
  'sort-back'() { readSort(); goSort(ui.sort.step - 1); },
  'sort-del'(d) { readSort(); ui.sort.items = ui.sort.items.filter((x) => x.id !== d.id); if (ui.sort.items.length) render(); else goSort(1); },
  'later-del'(d) { readSort(); ui.sort.later.delete(d.id); commit(() => { state.later = state.later.filter((x) => x.id !== d.id); }, 'Let go.'); },
  'setup-again'() { ui.setup = newSetup(true); goSetup(1); },
  'setup-close'() { ui.setup = null; render(); scrollTo(0, 0); },
  'setup-back'() { readSetup(); goSetup(ui.setup.step - 1); },
  'setup-day'() { ui.setup = newSetup(true); ui.setup.direct = true; goSetup(DAY_STEP); },
  'day-view'(d) { readSetup(); ui.setup.view = d.n; render(); },
  'day-copy'() { readSetup(); const u = ui.setup; u.blocks.push(...u.blocks.filter((b) => !b.days.some((x) => VIEW_DAYS.weekend.includes(x))).map((b) => ({ ...b, id: null, days: [...VIEW_DAYS.weekend] }))); render(); },
  share(d) { shareDialog(d.n); },
  'aim-new': () => aimDialog(),
  'aim-done'(d) { const a = state.aims.find((x) => x.id === d.id); commit(() => { a.reached = today(); }, `You reached “${a.title}”. Be proud of that.`); confetti(); },
  'aim-again'(d) { const a = state.aims.find((x) => x.id === d.id); commit(() => { a.start = today(); }, `${F.AIM_DAYS} fresh days for “${a.title}”.`); },
  'aim-del'(d) { commit(() => { state.aims = state.aims.filter((a) => a.id !== d.id); state.tasks.forEach((t) => { if (t.goalId === d.id) t.goalId = null; }); }, 'Goal deleted. Its tasks stay in your day.'); },
  'all-plan'() { ui.allPlan = true; render(); },
  'aim-time'(d) { const a = state.aims.find((x) => x.id === d.id); taskDialog(L.newTask({ title: a.title, cat: a.cat, goalId: a.id, date: today(), dur: 45, repeat: 'weekly', days: [1, 3, 5] }), today()); },
  'day-split'() { readSetup(); Object.assign(ui.setup, { kind: 'split', view: 'weekend' }); render(); },
  'off-same'() { readSetup(); ui.setup.story.off = 'Same as every day'; goSetup(4); },
  far(d) {
    readSetup();
    const u = ui.setup, b = u.blocks[+d.n], min = +d.min, before = u.blocks; if (!b) return;
    const next = min ? F.giveTravel(u.blocks, b, min, setupSettings(u)) : u.blocks.map((x) => (x === b ? { ...b, trip: 'none' } : x));
    if (!next) { toast(`You would have to leave before you wake up at ${L.fmtTime(L.toMin(u.wake))}. Change your waking time first.`, null, '', 7000); return; }
    u.blocks = next; render();
    if (min) toast(`${L.fmtDur(min)} added before and after ${b.title}.`, () => { u.blocks = before; render(); });
  },
  start(d) {
    const t = $('form.welcome textarea'); if (!t) return;
    const had = t.value.trimEnd(); t.value = `${had}${had && !/[.!?,]$/.test(had) ? '.' : ''}${had ? ' ' : ''}${d.n} `;
    t.focus(); t.setSelectionRange(t.value.length, t.value.length); readSetup(); hearLive();
  },
  'aim-drop'(d) {
    readSetup();
    const u = ui.setup, n = +d.n, before = [u.aims, u.blocks];
    u.aims = u.aims.filter((_, i) => i !== n);
    u.blocks = u.blocks.filter((b) => b.aim !== n).map((b) => (b.aim > n ? { ...b, aim: b.aim - 1 } : b));
    render(); toast(`${before[0][n].title} removed.`, () => { [u.aims, u.blocks] = before; render(); });
  },
  unsure(d) {
    readSetup();
    const u = ui.setup, title = u.unsure[+d.n];
    blockDialog({ title: title.slice(0, 120), cat: L.guessCat(title, state.settings), dur: 45, days: [...setupDays(u)], times: [] }, null);
    $('form', dlg).dataset.unsure = d.n;
  },
  block(d) {
    readSetup();
    const u = ui.setup;
    if (d.n) { blockDialog(u.blocks[+d.n], +d.n); return; }
    blockDialog({ title: '', cat: 'personal', dur: 60, days: [...setupDays(u)], times: d.time ? [d.time] : u.kind === 'change' ? [] : [L.toTime(L.dayRows(u.blocks, setupSettings(u), setupDays(u)).rows.find((r) => r.gap)?.start ?? L.toMin(u.wake) + 30)] }, null);
  },
  'block-del'(d) {
    readSetup();
    // With separate weekends, removing something there leaves the weekdays alone, and the other way round.
    const u = ui.setup, before = u.blocks, { title } = before[+d.n];
    u.blocks = L.dropDays(before, +d.n, setupDays(u));
    if (dlg.open) dlg.close(); else render();
    toast(`${title} removed${u.kind === 'split' ? ` from your ${u.view === 'week' ? 'weekdays' : 'weekends'}` : ''}.`, () => { u.blocks = before; render(); });
  },
  earlier() { ui.showEarlier = !ui.showEarlier; render(); },
  did(d) { acts.toggle(d); },
  'how-ok'() { commit(() => { state.settings.howSeen = true; }, null, false); },
  toggle(d) {
    const t = findTask(d.id); if (!t) return;
    const on = !t.done[d.key], n = L.doneOn(state, today()).n + 1;
    let win;
    commit(() => { if (t.done[d.key]) delete t.done[d.key]; else { t.done[d.key] = true; if (d.key.startsWith(today())) win = L.winNow(state, t, today()); } }, on ? `${t.title}: done.${d.key.startsWith(today()) && n > 1 ? ` That is ${n} today.` : ' Well done.'}` : `${t.title} is not done any more.`);
    celebrate(win);
  },
  edit(d) { const t = findTask(d.id); if (t) taskDialog(t, d.date); },
  later(d) {
    const o = occOf(d.id, d.key); if (!o) return;
    if (dlg.open) dlg.close();
    const now = L.clock(state.settings).min;
    const slot = L.findSlot(state, o.date, o.task.dur, Math.max(now + 30, o.start + 15), o.id);
    if (slot) commit(() => retime(o.task, o.key, slot), `Moved to ${L.fmtTime(slot)}.`);
    else if (o.task.repeat !== 'none' && (o.n > 1 || L.occursOn(o.task, L.addDays(o.date, 1)))) {
      if (o.n > 1) toast('No free time is left today. It comes round again tomorrow.');
      else commit(() => { o.task.skip[o.date] = true; }, 'No free time is left today, so I skipped it. It is back tomorrow.');
    } else commit(() => toTomorrow(o), 'No free time is left today. Moved to tomorrow.');
  },
  'start-now'(d) { const t = findTask(d.id); if (t) commit(() => retime(t, d.key, L.toTime(L.clock(state.settings).min)), 'Started. One thing at a time.'); },
  retime(d) { const t = findTask(d.id); if (t) commit(() => retime(t, d.key, d.time), `Moved to ${L.fmtTime(d.time)}.`); },
  'move-many'(d) {
    const date = today();
    commit(() => d.ids.split(',').forEach((x) => { const [id, i] = x.split('|'); const o = occOf(id, `${date}#${i}`); if (o) toTomorrow(o); }), 'Moved to tomorrow. Today is lighter now.');
  },
  'add-at'(d) { taskDialog(L.newTask({ date: d.date, times: [d.time] }), d.date); },
  'time-add'(d, el) { const list = $('.time-list', el.closest('form')); list.insertAdjacentHTML('beforeend', timeRow()); $('.time-row:last-child input', list).focus(); },
  'time-del'(d, el) { const f = el.closest('form'); el.closest('.time-row').remove(); $('[data-act=time-add]', f).focus(); },
  skip(d) { commit(() => { findTask(d.id).skip[d.date] = true; }, 'Skipped for that day.'); dlg.close(); },
  'del-task'(d) { const ends = findTask(d.id)?.repeat !== 'none' && Object.keys(findTask(d.id)?.done || {}).length; commit(() => L.removeTask(state, d.id, today()), ends ? 'Deleted. What you already did still counts in your month.' : 'Deleted.'); dlg.close(); },
  'open-overdue': overdueDialog,
  sort(d) {
    const t = findTask(d.id); if (!t) return;
    commit(() => {
      if (d.to === 'drop') state.tasks = state.tasks.filter((x) => x !== t);
      else if (d.to === 'done') for (let i = 0; i < Math.max(1, t.times.length); i++) t.done[`${t.date}#${i}`] = true;
      else {
        const date = L.addDays(today(), d.to === 'today' ? 0 : 1);
        if (t.times.length === 1) {
          const c = L.clock(state.settings), want = L.dayMin(t.times[0], state.settings);
          const slot = L.findSlot(state, date, t.dur, d.to === 'today' ? Math.max(want, c.min + 5) : want, t.id) || (d.to === 'today' && L.findSlot(state, date, t.dur, c.min + 5, t.id));
          redate(t, date); t.times = slot ? [slot] : [];
        } else redate(t, date);
      }
    });
    overdueDialog();
  },
  'date-new'() { dateDialog(null, ui.calDay || today()); },
  'date-edit'(d) { const x = state.dates.find((y) => y.id === d.id); if (x) dateDialog(x); },
  'date-del'(d) { commit(() => { const x = state.dates.find((y) => y.id === d.id); if (x?.study) L.planStudy(state, x, null, today()); state.dates = state.dates.filter((y) => y !== x); }, 'Date removed.'); dlg.close(); },
  'cal-day'(d) { ui.calDay = d.date; ui.calMonth = d.date.slice(0, 7); render(); },
  'cal-move'(d) { const [y, m] = ui.calMonth.split('-').map(Number); ui.calMonth = L.iso(new Date(y, m - 1 + +d.n, 1, 12)).slice(0, 7); render(); },
  'cal-today'() { ui.calDay = today(); ui.calMonth = ui.calDay.slice(0, 7); render(); },
  'week-move'(d) { ui.goalWeek = L.addDays(ui.goalWeek, +d.n); render(); },
  'new-goal': newGoalDialog,
  'goal-session'(d) {
    const g = state.goals.find((x) => x.id === d.id);
    if (g) commit(() => state.tasks.push(L.newTask({ title: g.title, cat: g.cat, goalId: g.id, date: d.date, times: [d.time], dur: +d.dur })), `Added for ${L.relDay(d.date, today())}, ${L.fmtTime(d.time)}.`);
  },
  'add-session'(d) {
    const g = state.goals.find((x) => x.id === d.id), t = today();
    const date = t > g.week && t <= L.addDays(g.week, 6) ? t : g.week;
    taskDialog(L.newTask({ title: g.title, cat: g.cat, goalId: g.id, date, dur: 60 }), date);
  },
  'goal-next'(d) {
    const g = state.goals.find((x) => x.id === d.id), week = L.addDays(g.week, 7);
    if (state.goals.some((x) => x.week === week && x.title === g.title)) { toast('That goal is already in the next week.'); return; }
    commit(() => {
      const n = { ...g, id: L.uid(), week };
      for (const t of state.tasks.filter((x) => x.goalId === g.id && x.repeat === 'none')) state.tasks.push(L.newTask({ title: t.title, cat: t.cat, dur: t.dur, times: [...t.times], note: t.note, goalId: n.id, date: L.addDays(t.date, 7) }));
      state.goals.push(n);
    }, 'Copied to next week with the same sessions.');
  },
  'goal-del'(d) {
    commit(() => {
      state.goals = state.goals.filter((g) => g.id !== d.id);
      state.tasks = state.tasks.filter((t) => t.goalId !== d.id || t.repeat !== 'none' || Object.keys(t.done).length);
      state.tasks.forEach((t) => { if (t.goalId === d.id) t.goalId = null; });
    }, 'Goal and its unfinished sessions deleted.');
  },
  'add-supplies'() { commit(() => state.tasks.push(L.newTask({ title: 'Buy period supplies', cat: 'health', date: today(), dur: 20 })), 'Added for any time today.'); },
  'log-sleep'() {
    const t = today(), n = state.sleep[t] || { bed: state.settings.bed, wake: state.settings.wake, q: 2 };
    openDialog('Last night', `<form data-form="sleep" class="fields"><div class="pair"><label>Fell asleep <input type="time" name="bed" value="${n.bed}" required></label><label>Woke up <input type="time" name="wake" value="${n.wake}" required></label></div>
      <fieldset class="seg"><legend>How do you feel?</legend>${[['1', 'Tired'], ['2', 'Okay'], ['3', 'Rested']].map(([k, v]) => `<label><input type="radio" name="q" value="${k}"${+k === n.q ? ' checked' : ''}><span>${v}</span></label>`).join('')}</fieldset>
      <div class="btns"><button class="btn primary">Save</button></div></form>`);
  },
  'log-screen'() {
    const t = today(), m = state.screen[t] || 0;
    openDialog('Log screen time', `<form data-form="screen" class="fields"><label>Day <input type="date" name="d" max="${t}" value="${t}" required></label>
      <div class="pair"><label>Hours <input type="number" name="h" min="0" max="24" value="${Math.floor(m / 60)}" required></label><label>Minutes <input type="number" name="m" min="0" max="59" value="${m % 60}" required></label></div>
      <div class="btns"><button class="btn primary">Save</button></div></form>`);
  },
  'screen-allow'() { return native.ScreenTime.openSettings().catch(() => toast('This phone does not offer that setting. You can log screen time yourself.', null, '', 8000)); },
  'cycle-on'() { commit(() => { state.settings.cycleOn = true; }); },
  'period-del'(d) { commit(() => { state.periods = state.periods.filter((x) => x !== d.date); }, 'Date removed.'); },
  'open-review'() {
    const t = today(), st = L.dayStatus(state), r = state.reviews[t] || { mood: 3, win: '' };
    const open = st.occs.filter((o) => !o.done && o.task.repeat === 'none').length;
    openDialog('Close the day', `<form data-form="review" class="fields"><p>You finished ${st.done} of ${st.total}. ${st.done ? 'That counts.' : 'Some days are like this. Tomorrow is a clean map.'}</p>
      <fieldset class="seg"><legend>How was today?</legend>${[['1', 'Rough'], ['2', 'Okay'], ['3', 'Good'], ['4', 'Great']].map(([k, v]) => `<label><input type="radio" name="mood" value="${k}"${+k === r.mood ? ' checked' : ''}><span>${v}</span></label>`).join('')}</fieldset>
      <label>One thing that went well <input name="win" maxlength="300" value="${esc(r.win)}"></label>
      ${open ? `<label class="check"><input type="checkbox" name="carry" checked> Move ${plural(open, 'unfinished task')} to tomorrow</label>` : ''}
      <div class="btns"><button class="btn primary">Finish the day</button></div></form>`);
  },
  ics() {
    const { text, count } = L.buildIcs(state);
    if (!count) { toast('Nothing with a set time to export yet.'); return; }
    return download('bevy.ics', text, 'text/calendar').then(() => toast(`${plural(count, 'reminder')} in the file. Now add it to your calendar.`));
  },
  async notify() {
    const s = state.settings;
    if (s.notify) { commit(() => { s.notify = false; }, 'Reminders are off.', false); return; }
    let how = 'unsupported';
    if (native) how = (await native.LocalNotifications.requestPermissions()).display;
    else if ('Notification' in window) { try { how = await Notification.requestPermission(); } catch (e) { console.error(e); } }
    // Even without permission, Bevy can still show reminders on its own page.
    commit(() => { state.settings.notify = true; state.settings.notifyAsked = true; });
    if (how === 'granted') { toast('Reminders are on.'); popup('Reminders are on', 'This is how Bevy will nudge you.', 'bevy-test'); }
    else if (how === 'unsupported') toast('This browser only allows reminders inside Bevy. On iPhone, add Bevy to your Home Screen and turn them on there.', null, '', 9000);
    else if (native) toast('Notifications are off for BEVY. Allow them in your phone’s Settings, Apps, BEVY.', null, '', 9000);
    else toast('Your browser is blocking pop-up reminders, so they will only show inside Bevy. You can allow them in the browser’s site settings.', null, '', 9000);
  },
  'notify-no'() { commit(() => { state.settings.notifyAsked = true; }, 'Fine. You can turn them on in Settings.', false); },
  async 'notify-test'() {
    const ok = await popup('Drink water', 'This is a test reminder.', 'bevy-test');
    toast(ok ? 'Test sent. If nothing appeared, check that your device allows notifications from this browser.' : 'This is a test. Pop-ups are blocked, so reminders show here.', null, '', 8000);
  },
  times(d) { const t = findTask(d.id); if (t) timesDialog(t); },
  water() {
    const t = state.tasks.find((x) => x.repeat !== 'none' && (!x.until || x.until >= today()) && /\bwater\b/i.test(x.title));
    timesDialog(t || L.newTask({ title: 'Drink water', cat: 'health', dur: 5, date: today(), repeat: 'daily', times: L.spread(state.settings.wake, '20:00', 120) }));
  },
  backup() {
    const t = today();
    commit(() => { state.settings.lastBackup = t; });
    return download(`bevy-backup-${t}.json`, JSON.stringify(state, null, 1), 'application/json').then(() => { if (!native) toast('Backup saved to your downloads.'); });
  },
  restore: () => $('#restore-file').click(),
  wipe() { openDialog('Erase everything?', '<p>This removes every task, goal and wellbeing note from this browser. Without a backup it cannot be brought back.</p><div class="btns"><button type="button" class="btn danger" data-act="wipe-yes">Erase everything</button><button type="button" class="btn" data-act="close">Keep my data</button></div>'); },
  'wipe-yes'() {
    try { localStorage.removeItem(KEY); localStorage.removeItem(OLD_KEY); localStorage.removeItem(`${KEY}.damaged`); } catch { /* storage is off */ }
    state = L.emptyState(); dlg.close(); location.hash = 'today'; render();
  },
};

/* ---------- forms ---------- */
const forms = {
  quick(f, fd) {
    const text = fd.get('q').trim(); if (!text) return;
    const p = quickParse(f, text);
    const { dateGiven, ...rest } = p;
    commit(() => state.tasks.push(L.newTask(rest)), `Added: ${L.describeWhen(p, today())}.`);
    const i = $('#qa'); if (i) { i.value = ''; i.focus({ preventScroll: true }); }
  },
  task(f, fd) {
    const t = findTask(f.dataset.id) || draft; if (!t) return;
    const title = fd.get('title').trim(); if (!title) return;
    let repeat = fd.get('repeat');
    const days = fd.getAll('days').map(Number), date = fd.get('date');
    if (repeat === 'weekly' && !days.length) { toast('Choose at least one day.'); return; }
    const until = repeat !== 'none' && fd.get('until') ? fd.get('until') : null;
    if (until && until < date) { toast('The last day is before the start.'); return; }
    if (fd.get('cat') === '+new' && !fd.get('newArea').trim()) { toast('Give the new area a name.'); return; }
    const rows = $$('input[name=time]', f).filter((x) => x.value);
    commit(() => {
      // Times can be removed or added; carry each tick over to its time's new position.
      const map = {};
      rows.forEach((x, i) => { if (x.dataset.orig !== '') map[x.dataset.orig] = i; });
      if (!t.times.length) map[0] = 0;
      const remap = (o) => Object.fromEntries(Object.entries(o).flatMap(([k, v]) => { const [d, i] = k.split('#'); return i in map ? [[`${d}#${map[i]}`, v]] : []; }));
      const dateMoved = repeat === 'none' && t.date !== date;
      Object.assign(t, {
        title, cat: pickCat(fd), dur: Math.min(720, Math.max(1, Math.round(+fd.get('dur')) || 30)), repeat, days: repeat === 'weekly' ? days : [], until,
        done: dateMoved ? {} : remap(t.done), moved: repeat === 'none' ? {} : remap(t.moved),
        date, times: rows.map((x) => x.value), star: fd.has('star'), remind: fd.has('remind'), note: fd.get('note').trim(), goalId: fd.get('goalId') || null,
      });
      if (t.repeat === 'none') t.skip = {};
      if (!state.tasks.includes(t)) state.tasks.push(t);
    }, 'Saved.');
    dlg.close();
  },
  area(f, fd) {
    const name = fd.get('name').trim(); if (!name) return;
    const s = state.settings, id = f.dataset.id, x = { name, tint: fd.get('tint'), focus: fd.has('focus') };
    const same = L.findArea(s, name);
    if (same && same.id !== id && !(same.hidden && !id)) { toast(`You already have an area called ${same.name}.`); return; }
    commit(() => {
      if (!id) { L.addArea(s, x); return; }
      const a = s.areas.find((y) => y.id === id);
      if (a) Object.assign(a, x); else s.areas.push({ id, ...x });
    }, id ? 'Saved.' : `${name} is ready. Add a task to see it on your map.`);
    dlg.close();
  },
  times(f, fd) {
    const t = findTask(f.dataset.id) || draft, x = readTimes(f);
    if (!t || !x.length) return;
    commit(() => {
      L.setTimes(t, x, today());
      t.remind = fd.has('remind');
      if (!state.tasks.includes(t)) state.tasks.push(t);
    }, `Saved. ${plural(x.length, 'time')} a day, starting at ${L.fmtTime(x[0])}.`);
    dlg.close();
  },
  goal(f, fd) {
    const title = fd.get('title').trim(); if (!title) return;
    const w = ui.goalWeek, days = fd.getAll('days').map((d) => L.addDays(w, (+d + 6) % 7)).sort();
    if (!days.length) { toast('Choose at least one day to work on it.'); return; }
    if (w >= L.mondayOf(today()) && days.some((d) => d < today())) { toast('Some of those days are already over. Choose days from today on.'); return; }
    if (fd.get('cat') === '+new' && !fd.get('newArea').trim()) { toast('Give the new area a name.'); return; }
    commit(() => {
      const g = { id: L.uid(), title, cat: pickCat(fd), week: w, target: days.length };
      state.goals.push(g);
      days.forEach((date) => state.tasks.push(L.newTask({ title, cat: g.cat, goalId: g.id, date, dur: +fd.get('dur'), times: fd.get('time') ? [fd.get('time')] : [] })));
    }, `Goal added with ${plural(days.length, 'session')} on your calendar.`);
    dlg.close();
  },
  sleep(f, fd) {
    if (fd.get('bed') === fd.get('wake')) { toast('Those two times are the same.'); return; }
    commit(() => { state.sleep[today()] = { bed: fd.get('bed'), wake: fd.get('wake'), q: +fd.get('q') }; });
    toast(`${L.fmtDur(L.sleepMinutes(state.sleep[today()]))} logged.`); dlg.close();
  },
  screen(f, fd) {
    const d = fd.get('d'), m = +fd.get('h') * 60 + +fd.get('m');
    if (d > today()) { toast('Choose today or an earlier day.'); return; }
    if (m > 1440) { toast('A day only has 24 hours.'); return; }
    commit(() => { state.screen[d] = m; }, `${L.fmtDur(m)} logged.`); dlg.close();
  },
  review(f, fd) {
    commit(() => {
      state.reviews[today()] = { mood: +fd.get('mood'), win: fd.get('win').trim() };
      if (fd.has('carry')) L.dayStatus(state).occs.filter((o) => !o.done && o.task.repeat === 'none').sort((a, b) => b.i - a.i).forEach(toTomorrow);
    }, 'Day closed. Sleep well.');
    dlg.close();
  },
  period(f, fd) {
    const d = fd.get('d');
    if (d > today()) { toast('Choose today or an earlier day.'); return; }
    commit(() => { state.periods = [...new Set([...state.periods, d])].sort(); }, 'Date saved.');
  },
  settings(f, fd) {
    if (fd.get('wake') === fd.get('bed')) { toast('Wake up and bedtime cannot be the same.'); return; }
    commit(() => Object.assign(state.settings, {
      name: fd.get('name').trim(), wake: fd.get('wake'), bed: fd.get('bed'), focusHours: +fd.get('focusHours'), theme: fd.get('theme'),
      cycleOn: fd.has('cycleOn'), cycleLen: +fd.get('cycleLen'), periodLen: +fd.get('periodLen'),
    }), 'Settings saved.');
  },
  block(f, fd) {
    const u = ui.setup, old = f.dataset.n === '' ? null : u.blocks[+f.dataset.n], days = L.ALL_DAYS.filter((d) => fd.getAll('days').includes(String(d)));
    if (!days.length) { toast('Pick at least one day.'); return; }
    const b = { id: old?.id || null, title: fd.get('title').trim(), cat: fd.get('cat'), days, times: JSON.parse(f.dataset.times), dur: old?.dur || 5 };
    if (!b.title) { f.elements.title.focus(); return; }
    if (f.elements.when) {
      if (fd.get('when') === 'any') Object.assign(b, { times: [], dur: +fd.get('dur') });
      else {
        b.times = [fd.get('from')]; b.dur = (L.toMin(fd.get('to')) - L.toMin(fd.get('from')) + 1440) % 1440;
        if (!b.dur) { toast('Start and end cannot be the same.'); return; }
        if (b.dur > 720) { toast('One block can be up to 12 hours. Check the AM and PM, or split it in two.', null, '', 7000); return; }
      }
    }
    if (old?.aim !== undefined) b.aim = old.aim;
    if (old?.trip) b.trip = old.trip;
    if (old) u.blocks[+f.dataset.n] = b; else u.blocks.push(b);
    if (f.dataset.unsure) u.unsure = u.unsure.filter((_, i) => i !== +f.dataset.unsure);
    dlg.close();
  },
  date(f, fd) {
    const title = fd.get('title').trim(), from = fd.get('from'), to = fd.get('to') || from; if (!title) { f.elements.title.focus(); return; }
    if (to < from) { toast('The last day is before the first day. Please check.'); return; }
    if (L.diffDays(from, to) > 365) { toast('That is longer than a year. Please check the dates.'); return; }
    if (!fd.has('yearly') && to < today()) { toast('Those days are already over. Please check the dates.'); return; }
    const x = { id: f.dataset.id || L.uid(), title, kind: fd.get('kind'), from, to, yearly: fd.has('yearly') }, i = state.dates.findIndex((y) => y.id === x.id), n = L.nextDate(x, today());
    const pause = fd.getAll('pause'); if (pause.length) x.pause = pause;
    if (state.dates[i]?.study) x.study = state.dates[i].study;
    const want = fd.has('study') && ['exam', 'due'].includes(x.kind) ? { time: fd.get('time'), dur: +fd.get('dur') } : null;
    commit(() => { if (want || x.study) L.planStudy(state, x, want, today()); if (i < 0) state.dates.push(x); else state.dates[i] = x; if (ui.view === 'calendar') { ui.calMonth = L.monthOf(n.inDays < 0 ? today() : n.from); ui.calDay = n.inDays < 0 ? today() : n.from; } }, `${title}: ${L.dateText(n).replace(/^[TLD]/, (c) => c.toLowerCase())}.`);
    dlg.close();
  },
  'todo-add'(f, fd) {
    const text = fd.get('q').trim(); if (!text) { f.elements.q.focus(); return; }
    const p = L.parseQuick(text, state.settings); // a day or time in the words means it belongs in the calendar
    if (p.dateGiven || p.times.length || p.repeat !== 'none') commit(() => { const x = p; delete x.dateGiven; if (x.repeat === 'none') x.days = []; state.tasks.push(L.newTask(x)); }, `“${p.title}” has a day, so it is in your calendar.`);
    else commit(() => state.later.push({ id: L.uid(), title: p.title, cat: p.cat, dur: p.dur }));
    $('#td').value = ''; $('#td').focus();
  },
  todo(f, fd) {
    const x = state.later.find((y) => y.id === f.dataset.id), title = fd.get('title').trim(); if (!x || !title) return;
    if (fd.get('cat') === '+new' && !fd.get('newArea').trim()) { toast('Give the new area a name.'); return; }
    const time = fd.get('time'), date = fd.get('date') || (time ? today() : '');
    commit(() => { x.title = title; x.cat = pickCat(fd); if (date) L.planTodo(state, x.id, date, time); }, date ? `Moved to ${L.relDay(date, today()).replace(/^To/, 'to')}${time ? `, ${L.fmtTime(time)}` : ''}.` : 'Saved.');
    dlg.close();
  },
  aim(f, fd) {
    const title = fd.get('title').trim(), days = L.ALL_DAYS.filter((d) => fd.getAll('days').includes(String(d)));
    if (!title) return; if (!days.length) { toast('Choose at least one day to work on it.'); return; }
    if (fd.get('cat') === '+new' && !fd.get('newArea').trim()) { toast('Give the new area a name.'); return; }
    commit(() => {
      const a = F.newAim({ id: L.uid(), title, cat: pickCat(fd), per: days.length }, today());
      state.aims.push(a);
      state.tasks.push(L.newTask({ title, cat: a.cat, goalId: a.id, date: today(), dur: +fd.get('dur'), times: fd.get('time') ? [fd.get('time')] : [], repeat: days.length === 7 ? 'daily' : 'weekly', days: days.length === 7 ? [] : days }));
    }, 'Goal added to your week.');
    dlg.close();
  },
  async share(f) {
    const cv = $('canvas', f), name = 'My BEVY.png';
    if (native) {
      try {
        const { uri } = await native.Filesystem.writeFile({ path: name, data: cv.toDataURL('image/png').split(',')[1], directory: 'CACHE' });
        await native.Share.share({ title: 'My BEVY', files: [uri], dialogTitle: 'Share your picture' });
      } catch (e) { if (!/cancel/i.test(e.message || '')) { console.error(e); toast('The picture could not be shared. Try again.'); } }
      return;
    }
    const blob = await new Promise((r) => cv.toBlob(r, 'image/png')), file = new File([blob], name, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    download(name, blob, 'image/png'); toast('Picture saved to your downloads.');
  },
  sort() {
    readSort();
    const u = ui.sort;
    if (u.step === 1) {
      // Coming back to this step keeps the answers for lines that have not changed.
      const old = new Map(u.items.map((x) => [x.src, x]));
      const typed = L.splitList(u.text).map((s) => old.get(s) || { ...L.listItem(s, state.settings), src: s });
      const waiting = state.later.filter((x) => u.later.has(x.id)).map((x) => old.get(x.id) || { ...x, src: x.id, due: L.addDays(today(), 6), fixed: null, move: null });
      u.items = [...typed, ...waiting];
      if (!u.items.length) { toast('Write at least one thing first.'); $('#sort-text').focus(); return; }
      goSort(2); return;
    }
    if (u.step === 2) { u.items.forEach((x) => { x.move = null; }); u.plan = L.planList(state, u.items); goSort(3); return; }
    const { tasks, later } = L.planResult(u.plan), n = u.plan.rows.filter((r) => r.group === 'today').length;
    ui.sort = null; ui.view = 'today';
    commit(() => { state.tasks.push(...tasks); state.later = [...state.later.filter((x) => !u.later.has(x.id)), ...later]; }, n ? `Done. ${plural(n, 'thing')} for today, the rest has its place.` : 'Done. Everything has its place.');
    location.hash = 'today';
  },
  welcome() {
    readSetup();
    const u = ui.setup;
    if (u.step < DAY_STEP) { if (u.step === DAY_STEP - 1) hearStory(u); goSetup(u.step + 1); return; }
    commit(() => {
      const s = state.settings;
      Object.assign(s, setupSettings(u), { ready: true });
      const ids = {}, own = (cat) => (cat.startsWith('own:') ? ids[cat] ||= L.addArea(s, { name: cat.slice(4) }) : cat);
      const running = state.aims.filter((a) => !a.reached && L.diffDays(a.start, today()) < F.AIM_DAYS);
      const aims = u.aims.map((a) => running.find((x) => x.title.toLowerCase() === a.title.toLowerCase()) || F.newAim({ ...a, id: L.uid(), cat: own(a.cat) }, today()));
      state.aims.push(...aims.filter((a) => !running.includes(a)));
      const blocks = L.joinBlocks(u.blocks).map(({ guess, aim, ...b }) => ({ ...b, cat: own(b.cat), aim: aims[aim]?.id || null }));
      const fresh = L.applyDay(state, blocks, today());
      // Areas nobody mentioned stay out of the way. Settings brings them back.
      if (!u.again && blocks.length) { const used = new Set([...blocks, ...aims].map((x) => x.cat)); s.hiddenAreas = Object.keys(L.CATS).filter((c) => c !== 'personal' && !used.has(c)); }
      else { const used = new Set(blocks.map((b) => b.cat)); s.hiddenAreas = s.hiddenAreas.filter((c) => !used.has(c)); }
      // The day they chose is the measure. BEVY only speaks up when more is added on top of it.
      const most = Math.max(0, ...L.ALL_DAYS.map((d) => L.loadOf(L.occurrences({ ...state, tasks: state.tasks.filter((t) => t.repeat !== 'none') }, L.addDays(today(), 7 + d)))));
      s.focusHours = Math.min(16, Math.max(s.focusHours, Math.ceil(most / 60) + 1));
      // Joining mid-day should not start with a list of failures.
      const c = L.clock(s);
      L.occurrences({ ...state, tasks: fresh }, c.date).forEach((o) => { if (o.n === 1 && !o.done && o.end !== null && o.end <= c.min && o.task.repeat !== 'none') o.task.skip[c.date] = true; });
      ui.setup = null;
    }, u.again ? 'Your day is saved.' : undefined);
    if (location.hash && location.hash !== '#today') location.hash = 'today';
    scrollTo(0, 0);
    if (u.remind && !state.settings.notify) acts.notify().catch(console.error);
    else if (!u.again) { state.settings.notifyAsked = true; save(); }
    // Ask the browser not to clear this data when it runs low on space.
    navigator.storage?.persist?.().catch(() => {});
  },
};
function quickParse(f, text) {
  const p = L.parseQuick(text, state.settings);
  if (!p.dateGiven && f.dataset.date) p.date = f.dataset.date;
  if (p.repeat === 'none') p.days = [];
  return p;
}

/* ---------- events ---------- */
/** While something takes time its button says so and cannot be pressed twice. A failure is always told. */
const BUSY = { share: 'Preparing...', notify: 'Turning on...', 'notify-test': 'Sending...', backup: 'Saving...', ics: 'Saving...' };
async function busy(el, work) {
  if (typeof work?.then !== 'function') return;
  const was = el?.innerHTML, wide = el?.offsetWidth;
  if (el) { el.disabled = true; el.setAttribute('aria-busy', 'true'); el.style.minWidth = `${wide}px`; el.textContent = BUSY[el.dataset.act || el.closest('[data-form]')?.dataset.form] || 'Working...'; }
  try { await work; } catch (e) { console.error(e); toast('That did not work. Please try again.'); }
  if (el?.isConnected) { el.disabled = false; el.removeAttribute('aria-busy'); el.style.minWidth = ''; el.innerHTML = was; }
}
document.addEventListener('touchstart', () => {}, { passive: true }); // lets iPhones show the pressed state
/** The keyboard: hide the menu, keep the main button above it and the field in view. */
let tallest = [0, 0];
function keyboard() {
  const vv = window.visualViewport; if (!vv || vv.scale > 1.01) return;
  if (tallest[0] !== innerWidth) tallest = [innerWidth, 0];
  tallest[1] = Math.max(tallest[1], innerHeight, vv.height);
  const f = document.activeElement, field = f?.matches?.('input:not([type=checkbox], [type=radio], [type=file]), textarea');
  const open = !!field && navigator.maxTouchPoints > 0 && tallest[1] - vv.height > 150;
  document.body.classList.toggle('typing', open);
  document.documentElement.style.setProperty('--kb', `${open ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0}px`);
  if (open) f.scrollIntoView({ block: 'nearest' });
}
window.visualViewport?.addEventListener('resize', keyboard);
document.addEventListener('focusin', () => setTimeout(keyboard, 50)); document.addEventListener('focusout', () => setTimeout(keyboard, 50));
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && acts[el.dataset.act]) busy(el, acts[el.dataset.act](el.dataset, el));
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  busy(e.submitter || $('button:not([type=button])', f), forms[f.dataset.form](f, new FormData(f)));
});
document.addEventListener('input', (e) => {
  if (e.target.form?.dataset.form === 'welcome') {
    readSetup(); if (e.target.tagName === 'TEXTAREA') hearLive();
  }
  if (e.target.form?.dataset.form === 'sort') readSort();
  if (e.target.form?.dataset.form === 'times') showTimes();
  if (e.target.id !== 'qa') return;
  const v = e.target.value.trim();
  if (!v) { $('#qa-preview').textContent = ''; return; }
  const p = quickParse(e.target.form, v);
  $('#qa-preview').textContent = `${p.title}: ${L.describeWhen(p, today())}, ${L.fmtDur(p.dur)}, ${L.areaName(state.settings, p.cat)}`;
});
document.addEventListener('change', async (e) => {
  if (e.target.name === 'repeat') syncTaskForm();
  if (e.target.name === 'when') syncBlock();
  if (e.target.form?.dataset.form === 'date') syncDate();
  if (e.target.form?.dataset.form === 'share') shareNow?.();
  if (['d-wake', 'd-bed'].includes(e.target.id)) { readSetup(); render(); }
  if (e.target.dataset.move) {
    ui.sort.items.find((x) => x.id === e.target.dataset.move).move = e.target.value;
    ui.sort.plan = L.planList(state, ui.sort.items); render();
  }
  // Not redrawn, so anything half typed in the form beside it stays.
  if (e.target.name === 'look') { state.settings.look = document.documentElement.dataset.look = e.target.value; $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(); if (save()) toast(`${L.LOOKS[e.target.value]} it is.`); }
  if (e.target.id === 'cheer-on') commit(() => { state.settings.cheer = e.target.checked; }, e.target.checked ? 'Happy messages are on.' : 'Happy messages are off.', false);
  if (e.target.name === 'cat') {
    const box = $('.new-area', e.target.closest('.area-pick')), on = e.target.value === '+new';
    box.hidden = !on; $('input', box).required = on; if (on) $('input', box).focus();
  }
  if (e.target.id === 'screen-limit') commit(() => { state.settings.screenLimit = +e.target.value; }, 'Limit saved.');
  if (e.target.id === 'restore-file' && e.target.files[0]) {
    try {
      const next = L.normalize(JSON.parse(await e.target.files[0].text()));
      next.settings.ready = true;
      commit(() => { state = next; }, 'Backup restored.');
    } catch (err) { toast(err instanceof SyntaxError ? 'That file could not be read.' : err.message); }
  }
});
addEventListener('hashchange', route);
addEventListener('storage', (e) => { if (e.key === KEY) { state = load(); render(); } });
darkMq.addEventListener('change', render);
wideMq.addEventListener('change', render);

/* ---------- the clock ---------- */
let last = L.clock(state.settings);
/** Show a system notification. False if the browser will not allow it. */
function confetti() {
  const box = document.createElement('div'); box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
  box.innerHTML = Array.from({ length: 28 }, (_, i) => `<i style="left:${(i * 37) % 100}%;--d:${(i % 7) * 90}ms;--x:${((i * 53) % 120) - 60}px;background:var(--${['accent', 'link', 'accent', 'ink'][i % 4]})"></i>`).join('');
  document.body.append(box); setTimeout(() => box.remove(), 3200);
}
/** The last task of the day is done: tell the phone, and throw a little confetti. */
function celebrate(win) {
  if (!win) return;
  if (state.settings.notify) popup(win.title, win.body, 'bevy-win').catch(console.error);
  if (ui.view === 'today') scrollTo({ top: 0, behavior: 'smooth' }); else toast(win.title);
  confetti();
}
async function popup(title, body, tag, data) {
  if (native) {
    try {
      if ((await native.LocalNotifications.checkPermissions()).display !== 'granted') return false;
      await native.LocalNotifications.schedule({ notifications: [alarm({ title, body, ...data }, SNOOZE + 1)] });
      return true;
    } catch (e) { console.error(e); return false; }
  }
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  const opt = { body, tag, icon: 'icons/icon-192.png' };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { ...opt, data, ...(data ? { actions: [{ action: 'done', title: 'Done' }, { action: 'snooze', title: 'In 10 minutes' }] } : {}) });
    else new Notification(title, opt);
    return true;
  } catch (e) { console.error(e); return false; }
}
/* On Android the phone itself holds the alarms, so they ring when BEVY is closed. */
const SNOOZE = 2e9; // ids from here up are one-off nudges, below are the plan
const alarm = (x, id) => ({ id, title: x.title, body: x.body, channelId: 'reminders', ...(x.at ? { schedule: { at: x.at, allowWhileIdle: true } } : {}), // no time means show it now
  ...(x.trip ? {} : x.key ? { actionTypeId: 'task', extra: { id: x.id, key: x.key } } : ['recap', 'cheer', 'date'].includes(x.id) ? { extra: { [x.id]: true } } : {}) });
const alarmId = (x) => { let h = 7; for (const c of `${x.id}${x.key}${+x.at}${x.title}${x.id === 'cheer' ? x.body : ''}`) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return h % (SNOOZE - 1) + 1; };
let alarmTimer, alarmWork = Promise.resolve();
function queueAlarms() {
  if (!native) return;
  clearTimeout(alarmTimer);
  alarmTimer = setTimeout(() => { alarmWork = alarmWork.then(syncAlarms).catch(console.error); }, 300);
}
async function syncAlarms() {
  const LN = native.LocalNotifications;
  const want = new Map(state.settings.notify ? [...L.upcoming(state), L.recapAlarm(state), ...L.dateAlarms(state), ...L.cheerAlarms(state)].filter(Boolean).map((x) => [alarmId(x), x]) : []);
  const have = (await LN.getPending()).notifications.map((n) => n.id).filter((id) => id < SNOOZE);
  const stale = have.filter((id) => !want.has(id));
  if (stale.length) await LN.cancel({ notifications: stale.map((id) => ({ id })) });
  have.forEach((id) => want.delete(id));
  if (want.size) await LN.schedule({ notifications: [...want].map(([id, x]) => alarm(x, id)) });
}
/** Ask the phone for its screen time. It only answers if the person switched that on. */
async function readScreen() {
  if (!native?.ScreenTime || !state.settings.ready) return;
  const r = await native.ScreenTime.read(), was = JSON.stringify([ui.screenAllowed, ui.screenApps]);
  ui.screenAllowed = r.allowed; ui.screenApps = r.apps || [];
  const changed = r.allowed && L.mergeScreen(state, r.days, today());
  if (changed) save();
  if ((changed || was !== JSON.stringify([ui.screenAllowed, ui.screenApps])) && !dlg.open && !ui.setup && ['today', 'wellbeing'].includes(ui.view) && !document.activeElement?.matches?.('#main input, #main select')) render();
}
async function startNative() {
  const { LocalNotifications: LN, App } = native;
  readScreen().catch(console.error);
  checkUpdate().catch(console.error);
  App.addListener('backButton', () => { if (dlg.open) dlg.close(); else if (ui.setup?.step > 1) acts['setup-back'](); else if (ui.setup?.again) acts['setup-close'](); else if (ui.view === 'sort' && ui.sort?.step > 1) acts['sort-back'](); else if (ui.view !== 'today') location.hash = 'today'; else App.exitApp(); });
  LN.addListener('localNotificationActionPerformed', (e) => {
    const x = e.notification.extra || {};
    if (e.actionId === 'tap' && x.recap) { ui.recap = L.recapDue(today()) || L.monthOf(today()); location.hash = 'recap'; }
    if (e.actionId === 'tap' && x.cheer) location.hash = 'map';
    if (e.actionId === 'tap' && x.date) location.hash = 'calendar';
    if (e.actionId === 'done' || e.actionId === 'snooze') reminderAct({ act: e.actionId, ...x });
  });
  await LN.createChannel({ id: 'reminders', name: 'Reminders', description: 'When a task or habit is due', importance: 4, visibility: 1, vibration: true });
  await LN.registerActionTypes({ types: [{ id: 'task', actions: [{ id: 'done', title: 'Done' }, { id: 'snooze', title: 'In 10 minutes' }] }] });
  queueAlarms();
}
let snoozed = [];
function remind(o) {
  const body = L.remindText(o);
  if (!native) popup(o.task.title, body, `${o.id}${o.key}`, o.trip ? undefined : { id: o.id, key: o.key }); // the phone rings by itself
  if (!document.hidden) toast(`${o.task.title}. ${body}`, !o.trip && (() => reminderAct({ act: 'done', id: o.id, key: o.key })), 'Done', 30000);
}
function reminderAct({ act, id, key }) {
  const o = typeof key === 'string' && /^\d{4}-\d{2}-\d{2}#\d+$/.test(key) ? occOf(id, key) : null;
  if (!o) return;
  if (act === 'done') { if (!o.done) { let win; commit(() => { o.task.done[key] = true; if (o.date === today()) win = L.winNow(state, o.task, o.date); }, `${o.task.title}: done.`); celebrate(win); } }
  else if (act === 'snooze') { if (native) native.LocalNotifications.schedule({ notifications: [alarm({ id, key, title: o.task.title, body: 'Here is your second nudge.', at: new Date(Date.now() + 6e5) }, SNOOZE + 2 + (Date.now() % 1e6))] }).catch(console.error); else snoozed.push({ at: Date.now() + 6e5, id, key }); toast(`I will remind you about “${o.task.title}” in 10 minutes.`); }
}
function reminders(a, b) {
  if (!state.settings.notify) return;
  const now = Date.now(), ready = snoozed.filter((x) => x.at <= now);
  snoozed = snoozed.filter((x) => x.at > now);
  const due = [...L.dueBetween(state, a, b), ...ready.map((x) => occOf(x.id, x.key)).filter((o) => o && !o.done)];
  due.forEach(remind);
  const m = L.cheerMin(state.settings), eve = L.dateMin(state.settings);
  if (!native && a.date === b.date && a.min < eve && b.min >= eve) state.dates.map((x) => L.nextDate(x, L.addDays(b.date, 1))).filter((x) => x?.inDays === 0).forEach((x) => { const c = L.dateNews(x); popup(c.title, c.body, `bevy-${x.id}`); });
  if (!native && state.settings.cheer !== false && a.date === b.date && a.min < m && b.min >= m) { const c = L.cheer(state, b.date); popup(c.title, c.body, 'bevy-cheer'); }
}
function tick() {
  if (native && !document.hidden && L.clock(state.settings).date !== last.date) queueAlarms();
  const now = L.clock(state.settings);
  if (now.min === last.min && now.date === last.date) return;
  const before = last;
  last = now;
  // Never redraw under someone who is typing or choosing.
  const typing = document.activeElement?.matches?.('#main input, #main select, #main textarea') && (ui.view !== 'today' || document.activeElement.value);
  if (state.settings.ready && !ui.setup && !dlg.open && !typing && !['settings', 'sort'].includes(ui.view)) render();
  reminders(before, now);
}
setInterval(tick, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); readScreen().catch(console.error); checkUpdate().catch(console.error); } });

route();
{ // Opened from a reminder's button while the app was closed
  const q = new URLSearchParams(location.search);
  if (q.has('act')) { reminderAct({ act: q.get('act'), id: q.get('id'), key: q.get('key') }); history.replaceState(null, '', location.pathname + location.hash); }
}
navigator.serviceWorker?.addEventListener('message', (e) => reminderAct(e.data || {}));
if (native) startNative().catch(console.error);
else if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch((e) => console.error(e));

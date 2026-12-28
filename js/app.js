import * as L from './logic.js';
import * as S from './sync.js';

const KEY = 'bevy.v1';
const OLD_KEY = 'daymap.v1'; // the app's first name
// Inside the Android app these are the phone's own features. Null on the website.
const native = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins : null;
const APK = 'https://github.com/SrushtiSriDatta/BEVY/releases/latest/download/BEVY.apk';
// BEVY's public name at Google. It is not a secret. While it is empty, Google login stays hidden.
const GOOGLE_ID = '';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------- state ---------- */
function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY) || localStorage.getItem(OLD_KEY);
    if (raw) return L.normalize(JSON.parse(raw));
  } catch (e) {
    console.error(e);
    try { if (raw) localStorage.setItem(`${KEY}.damaged`, raw); } catch { /* storage is off */ }
  }
  return L.emptyState();
}
let state = load();
const ui = { view: 'today', calMonth: null, calDay: null, goalWeek: null, showEarlier: false, mapSpan: 'day', mapFold: new Set(), screenApps: [], screenAllowed: false, whole: false, moreTips: false, setup: null };

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); queueAlarms(); queueSync(); return true; } catch (e) {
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
  groceries: '<path d="M3.5 9.5h17l-1.8 10.5H5.3zM8 9.5l3-6M16 9.5l-3-6"/>',
  wellbeing: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z"/>',
  settings: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21.5h4"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  sync: '<path d="M20 11a8 8 0 0 0-14.5-3.5L3 10M3 4.5V10h5.5M4 13a8 8 0 0 0 14.5 3.5L21 14M21 19.5V14h-5.5"/>',
  left: '<path d="M15 5l-7 7 7 7"/>', right: '<path d="M9 5l7 7-7 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const icon = (n) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;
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
  const time = o.start !== null ? L.fmtTime(o.start) : '';
  const meta = [area(t.cat), o.start !== null && !o.quick ? L.fmtDur(t.dur) : '', late ? 'not done yet' : ''].filter(Boolean).join(', ');
  return `<li class="row cat-${t.cat}${o.done ? ' done' : ''}${o.quick ? ' quick' : ''}${isNow ? ' now' : ''}">
    <span class="row-time">${time}</span>
    <button type="button" class="stop" data-act="toggle" data-id="${t.id}" data-key="${o.key}" aria-pressed="${o.done}" aria-label="${esc(t.title)}${time ? ` at ${time}` : ''}, done">${icon('check')}</button>
    <button type="button" class="row-main" data-act="edit" data-id="${t.id}" data-date="${o.date}">
      <span class="row-title">${esc(t.title)}${t.star ? '<em class="star">Most important</em>' : ''}</span><span class="row-meta">${meta}</span>
    </button>
    ${live && !o.done && !o.quick && o.start !== null ? `<button type="button" class="link" data-act="later" data-id="${t.id}" data-key="${o.key}" aria-label="Do ${esc(t.title)} later">Later</button>` : ''}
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
  if (o) {
    const pct = Math.round(((st.min - o.start) / o.task.dur) * 100);
    return `<section class="now-card" aria-label="Right now">
      <p class="now-when">Now, until ${L.fmtTime(o.end)}</p><h2>${esc(o.task.title)}</h2>
      <div class="bar" aria-hidden="true"><i style="width:${pct}%"></i></div>
      <p>${L.fmtDur(o.end - st.min)} left${st.next ? `. Next: ${esc(st.next.task.title)} at ${L.fmtTime(st.next.start)}` : ''}</p>
      <div class="btns"><button type="button" class="btn sun" data-act="toggle" data-id="${o.id}" data-key="${o.key}">Mark done</button>
      ${o.quick ? '' : `<button type="button" class="btn ghost" data-act="later" data-id="${o.id}" data-key="${o.key}">Do it later</button>`}</div></section>`;
  }
  const n = st.next;
  const until = n ? n.start : bed;
  const filler = st.missed.filter((x) => x.task.dur <= until - st.min).at(-1) || st.anytime.find((x) => x.task.dur <= until - st.min);
  const head = st.min >= bed ? 'Time to sleep' : until - st.min > 0 ? `Free for ${L.fmtDur(until - st.min)}` : 'Free now';
  return `<section class="now-card" aria-label="Right now">
    <p class="now-when">Now, ${L.fmtTime(st.min)}</p><h2>${head}</h2>
    <p>${n ? `Next: ${esc(n.task.title)} at ${L.fmtTime(n.start)}` : 'Nothing else has a set time today.'}</p>
    ${filler && st.min < bed ? `<p>Good moment for “${esc(filler.task.title)}”.</p><div class="btns"><button type="button" class="btn sun" data-act="start-now" data-id="${filler.id}" data-key="${filler.key}">Start it now</button></div>` : ''}</section>`;
}

function mentorHtml(st) {
  const attrs = (a) => Object.entries(a).filter(([k]) => k !== 'label').map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
  // Things that slipped have their own card with buttons, so do not say it twice.
  const all = L.mentor(state).filter((m) => m.id !== 'steady' || !st.missed.length);
  if (!all.length) return '';
  return `<section class="mentor"><h2>Your mentor says</h2>${(ui.moreTips ? all : all.slice(0, 1)).map((m) => `<div class="msg ${m.tone}"><p>${esc(m.text)}</p>${m.actions.length ? `<div class="btns">${m.actions.map((a) => `<button type="button" class="btn small" ${attrs(a)}>${esc(a.label)}</button>`).join('')}</div>` : ''}</div>`).join('')}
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
function comingUp(st) {
  const next = st.occs.filter((o) => o.start !== null && !o.done && o.start > st.min).filter((o, i, xs) => xs.findIndex((x) => x.id === o.id) === i).slice(0, 4), any = st.anytime.slice(0, 4);
  return `${next.length ? `<ol class="line">${next.map((o) => rowHtml(o, st)).join('')}</ol>` : '<p class="hint">Nothing else has a set time today.</p>'}
    ${any.length ? `<h3>Any time</h3><ul class="line loose">${any.map((o) => rowHtml(o, st)).join('')}</ul>` : ''}`;
}

/* ---------- first-time setup ----------
   What someone wants comes first, then their hours, then a ready-made plan they can change. */
function newSetup(again) {
  const s = state.settings;
  return { step: 1, again, name: s.name, wake: s.wake, bed: s.bed, cycleOn: s.cycleOn, remind: true, lines: '', own: [], rows: null,
    areas: new Set(again ? L.areasOf(s).filter((a) => !a.own && !a.hidden).map((a) => a.id) : []) };
}
const setupSettings = (u) => ({ ...state.settings, name: u.name.trim(), wake: u.wake, bed: u.bed, cycleOn: u.cycleOn });
const SPAN = { daily: 'Every day', weekdays: 'Weekdays', weekends: 'Weekends', sat: 'Saturdays', sun: 'Sundays' };
const SPAN_DAYS = { weekdays: [1, 2, 3, 4, 5], weekends: [6, 0], sat: [6], sun: [0] };
const spanOf = (t) => (t.repeat === 'daily' ? 'daily' : Object.keys(SPAN_DAYS).find((k) => SPAN_DAYS[k].join() === t.days.join()));
/** Keep what has been filled in, because every step redraws the page. */
function readSetup() {
  const f = $('form.welcome'), u = ui.setup; if (!f || !u) return;
  const e = f.elements;
  if (u.step === 1) u.areas = new Set($$('input[name=area]:checked', f).map((x) => x.value));
  if (u.step === 2) Object.assign(u, { name: e.name.value, wake: e.wake.value, bed: e.bed.value });
  if (u.step === 3) {
    Object.assign(u, { lines: e.own.value, remind: e.remind ? e.remind.checked : false, cycleOn: e.cycleOn.checked });
    u.rows.forEach((r, i) => {
      r.on = e[`on${i}`].checked; const v = e[`span${i}`].value;
      r.task.repeat = v === 'daily' ? 'daily' : 'weekly'; r.task.days = SPAN_DAYS[v] || [];
      if (e[`time${i}`]?.value) r.task.times = [e[`time${i}`].value];
    });
  }
}
function setupHtml() {
  const u = (ui.setup ||= newSetup(false)), s = state.settings;
  const body = {
    1: () => `<h1>What do you want help with?</h1><p>Pick only what matters to you. BEVY hides the rest, so there is less to look at.</p>
      <fieldset class="pick"><legend class="vh">Areas of life</legend>${L.areasOf(s).filter((a) => !a.own && a.id !== 'personal').map((a) => `<label class="cat-${a.id}"><input type="checkbox" name="area" value="${a.id}"${u.areas.has(a.id) ? ' checked' : ''}><span><i></i>${esc(a.name)}</span></label>`).join('')}
        ${[...L.areasOf(s).filter((a) => a.own).map((a) => `<span class="mine cat-${a.id}"><i></i>${esc(a.name)}</span>`), ...u.own.map((n, i) => `<span class="mine"><i></i>${esc(n)}<button type="button" data-act="own-del" data-n="${i}" aria-label="Remove ${esc(n)}">${icon('x')}</button></span>`)].join('')}</fieldset>
      <div class="own"><label for="own-area">Something else? Add your own</label><div class="add"><input id="own-area" maxlength="30" placeholder="Garden, music, prayer" enterkeyhint="done"><button type="button" class="btn" data-act="own-add">Add</button></div></div>
      <div class="btns"><button class="btn primary big">Next</button>${u.again ? '' : '<button type="button" class="link" data-act="setup-basics">Not sure? Start with the basics</button>'}</div>`,
    2: () => `<h1>When does your day run?</h1><p>BEVY fits everything between these two times.</p>
      <div class="fields"><div class="pair"><label>I wake up at <input type="time" name="wake" value="${u.wake}" required></label><label>I go to bed at <input type="time" name="bed" value="${u.bed}" required></label></div>
      <label>What should I call you? <input name="name" maxlength="40" value="${esc(u.name)}" autocomplete="given-name"></label></div>
      <div class="btns"><button class="btn primary big">Next</button><button type="button" class="link" data-act="setup-back">Back</button></div>`,
    3: () => `<h1>${u.rows.length ? 'Your plan is ready' : 'Anything to add?'}</h1><p>${u.rows.length ? 'Change a time or untick what you do not want. You can change all of it later.' : 'Everything you chose is already in your plan.'}</p>
      ${u.rows.length ? `<ul class="plan-rows">${u.rows.map(({ on, task: t }, i) => `<li class="cat-${t.own ? 'personal' : t.cat}"><label><input type="checkbox" name="on${i}"${on ? ' checked' : ''}><span>${esc(t.title)}</span></label>
        <div>${t.times.length > 1 ? `<span class="hint">${plural(t.times.length, 'time')} a day</span>` : `<input type="time" name="time${i}" value="${t.times[0]}" aria-label="Time for ${esc(t.title)}" required>`}
        <select name="span${i}" aria-label="Days for ${esc(t.title)}">${Object.entries(SPAN).map(([k, v]) => `<option value="${k}"${k === spanOf(t) ? ' selected' : ''}>${v}</option>`).join('')}</select></div></li>`).join('')}</ul>` : ''}
      <label class="own">Add more in your own words, one per line <textarea name="own" rows="2" maxlength="2000" placeholder="Practise guitar daily 7pm for 30m">${esc(u.lines)}</textarea></label>
      <div>${s.notify ? '' : `<label class="check"><input type="checkbox" name="remind"${u.remind ? ' checked' : ''}> Remind me when it is time</label>`}
      <label class="check"><input type="checkbox" name="cycleOn"${u.cycleOn ? ' checked' : ''}> Track my menstrual cycle</label></div>
      <div class="btns"><button class="btn primary big">${u.again ? 'Save my BEVY' : 'Start my day'}</button><button type="button" class="link" data-act="setup-back">Back</button></div>`,
  }[u.step]();
  return `<form class="welcome" data-form="welcome">${u.again ? '<button type="button" class="link" data-act="setup-close">Close without changes</button>'
    : u.step === 1 ? `<div class="hero"><img src="icons/bevy-wordmark.svg" alt="BEVY"><p>Be a better version of yourself</p></div>${!native && /Android/.test(navigator.userAgent) ? `<a class="btn" href="${APK}">Get the Android app</a>` : ''}` : ''}
    <p class="steps-at">Step ${u.step} of 3</p>${body}${u.step === 1 && !u.again ? `${GOOGLE_ID && !sync.on ? '<div class="ask"><p><strong>Already use BEVY on another device?</strong></p><button type="button" class="btn small" data-act="sync-on">Bring my plan with Google</button></div>' : ''}<p class="hint">Everything you enter stays ${native ? 'on this phone' : 'in this browser'}. You do not need an account.</p>` : ''}</form>`;
}
const goSetup = (step) => { ui.setup.step = step; render(); scrollTo(0, 0); $('#main').focus({ preventScroll: true }); };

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
    const left = state.groceries.filter((g) => !g.done);
    const { bed } = L.dayShape(state.settings), picks = st.min < bed - 30 ? L.quickPicks(state, st.date) : [];
    return `<header class="head"><div><p>${hi}</p><h1>${L.DAY_NAMES[L.dow(st.date)]}, ${L.fmtDate(st.date)}</h1></div>
      <p class="count"><strong>${st.done}</strong> of ${st.occs.length} done</p></header>
      ${sync.on && sync.tap ? `<button type="button" class="btn small sync-tap" data-act="sync-now">${icon('sync')}Sync my devices</button>` : ''}
      <div class="today"><div class="t-now">${nowCard(st)}${missedHtml(st)}</div>
      <section class="plan t-main">${quickForm()}
        ${picks.length ? `<div class="picks" role="group" aria-label="Add with one tap">${picks.map((p) => `<button type="button" class="cat-${p.cat}" data-act="pick" data-title="${esc(p.title)}">${icon('plus')}${esc(p.title)}</button>`).join('')}</div>` : ''}
        <div class="sub"><h2>${whole ? 'My whole day' : 'Coming up'}</h2><button type="button" class="link" data-act="whole" aria-expanded="${whole}">${whole ? 'Show less' : 'See my whole day'}</button></div>
        ${whole ? `${ribbon(st)}${timeline(st.date)}` : comingUp(st)}</section>
      <div class="t-tips">${mentorHtml(st)}
        ${tally ? `<section class="habits"><h2>Through the day</h2><ul>${tally}</ul></section>` : ''}
        ${left.length ? `<section><h2>To buy</h2><p>${left.slice(0, 6).map((g) => esc(g.name)).join(', ')}${left.length > 6 ? ` and ${left.length - 6} more` : ''}. <a href="#groceries">Open list</a></p></section>` : ''}
        ${!state.settings.notify && !state.settings.notifyAsked ? `<section class="ask">${icon('bell')}<p><strong>Want a nudge when it is time?</strong></p><div class="btns"><button type="button" class="btn primary small" data-act="notify">Turn on reminders</button><button type="button" class="link" data-act="notify-no">Not now</button></div></section>` : ''}
      </div></div>`;
  },

  map() {
    const t = today(), week = ui.mapSpan === 'week', mon = L.mondayOf(t);
    const m = L.lifeMap(state, week ? Array.from({ length: 7 }, (_, i) => L.addDays(mon, i)) : [t]);
    const big = [...m.branches].sort((a, b) => b.min - a.min)[0];
    const span = (k, v) => `<button type="button" class="btn" data-act="map-span" data-n="${k}" aria-pressed="${ui.mapSpan === k}">${v}</button>`;
    return `<header class="head"><div><p>${week ? `${L.fmtDate(mon)} to ${L.fmtDate(L.addDays(mon, 6))}` : `${L.DAY_NAMES[L.dow(t)]}, ${L.fmtDate(t)}`}</p><h1>Your life, mapped</h1></div><div class="btns span">${span('day', 'Today')}${span('week', 'This week')}</div></header>
      ${big ? `<p>Most of your time ${week ? 'this week' : 'today'} goes to <strong>${area(big.cat)}</strong>, ${L.fmtDur(big.min)}. <span class="hint">A thicker branch means more time. Tap an area to fold it.</span></p>${mapHtml(m, state.settings.name || 'You')}`
        : `<div class="blank"><h2>Nothing is planned ${week ? 'this week' : 'today'}</h2><p>Add a task on the Today page and it grows a branch here.</p></div>`}
      <section class="block"><h2>${m.empty.length ? 'Areas with nothing planned' : 'Your areas'}</h2><p class="hint">${m.empty.length ? 'That can be a choice. If one matters to you, add something small.' : 'Every area has something planned.'} You can also make an area for anything you like.</p><div class="btns">${m.empty.map((c) => `<button type="button" class="btn small area cat-${c}" data-act="map-add" data-id="${c}">${icon('plus')}${area(c)}</button>`).join('')}<button type="button" class="btn small" data-act="area-new">Create your own area</button></div></section>`;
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
      const per = L.periodOn(state, d);
      cells.push(`<button type="button" class="cell${d.slice(0, 7) !== ui.calMonth ? ' out' : ''}${d === t ? ' is-today' : ''}${per ? ` per-${per}` : ''}" data-act="cal-day" data-date="${d}" aria-pressed="${d === ui.calDay}" aria-label="${L.DAY_NAMES[L.dow(d)]} ${L.fmtDate(d)}, ${plural(own.length, 'one-time task')}, ${plural(occ.length - own.length, 'routine')}${per ? `, period ${per}` : ''}">
        <b>${+d.slice(8)}</b><span class="names">${own.slice(0, 2).map((o) => `<i class="cat-${o.task.cat}${o.done ? ' done' : ''}">${esc(o.task.title)}</i>`).join('')}${own.length > 2 ? `<u>${own.length - 2} more</u>` : ''}</span>
        <span class="dots">${own.slice(0, 4).map((o) => `<i class="cat-${o.task.cat}"></i>`).join('')}</span></button>`);
    }
    const sel = ui.calDay;
    const load = L.loadOf(L.occurrences(state, sel));
    return `<header class="head"><h1>${L.MONTHS[m - 1]} ${y}</h1><div class="btns">
      <button type="button" class="btn icon" data-act="cal-move" data-n="-1" aria-label="Previous month">${icon('left')}</button>
      <button type="button" class="btn" data-act="cal-today">Today</button>
      <button type="button" class="btn icon" data-act="cal-move" data-n="1" aria-label="Next month">${icon('right')}</button></div></header>
      <div class="cols cal"><section><div class="wk" aria-hidden="true">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<span>${d}</span>`).join('')}</div><div class="grid">${cells.join('')}</div>
      <p class="hint">The month shows one-time tasks. Pick a day to see its routines too.${state.settings.cycleOn && state.periods.length ? ' <span class="nw"><span class="key logged"></span> Period</span> <span class="nw"><span class="key expected"></span> Expected (estimate)</span>' : ''}</p></section>
      <section class="plan"><h2>${esc(L.relDay(sel, t))}${Math.abs(L.diffDays(t, sel)) < 7 ? `, ${L.fmtDate(sel)}` : ''}</h2><p class="hint">${load ? `${L.fmtDur(load)} of focused work planned` : 'No focused work planned'}</p>${quickForm(sel)}${timeline(sel)}</section></div>`;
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
    return `<header class="head"><div><p>${w === cur ? 'This week' : w === L.addDays(cur, 7) ? 'Next week' : w === L.addDays(cur, -7) ? 'Last week' : 'Week of'}</p><h1>${L.fmtDate(w)} to ${L.fmtDate(L.addDays(w, 6))}</h1></div><div class="btns">
      <button type="button" class="btn icon" data-act="week-move" data-n="-7" aria-label="Previous week">${icon('left')}</button>
      <button type="button" class="btn icon" data-act="week-move" data-n="7" aria-label="Next week">${icon('right')}</button>
      <button type="button" class="btn primary" data-act="new-goal">New weekly goal</button></div></header>
      ${goals.length ? `<div class="goals">${cards}</div>` : `<div class="blank"><h2>No goals for this week yet</h2><p>Choose one to three. A goal like “Finish arrays and strings” gets split into sessions, and each session lands on a day.</p></div>`}
      ${wins.length ? `<section class="block"><h2>Wins this week</h2><ul class="wins">${wins.map(([d, r]) => `<li><strong>${L.DAY_NAMES[L.dow(d)]}</strong> ${esc(r.win)}</li>`).join('')}</ul></section>` : ''}
      <section class="block"><h2>Routines, last 14 days</h2>${routines ? `<ul class="routines">${routines}</ul>` : '<p>Add a task with “daily” or “every Monday” and it appears here.</p>'}</section>`;
  },

  groceries() {
    const a = state.groceries.filter((g) => !g.done), b = state.groceries.filter((g) => g.done);
    const li = (g) => `<li class="${g.done ? 'done' : ''}"><button type="button" class="tick" data-act="gro-toggle" data-id="${g.id}" aria-pressed="${g.done}" aria-label="${esc(g.name)}, bought">${icon('check')}</button><span>${esc(g.name)}</span><button type="button" class="btn icon plain" data-act="gro-del" data-id="${g.id}" aria-label="Remove ${esc(g.name)}">${icon('x')}</button></li>`;
    return `<header class="head"><h1>Groceries</h1><div class="btns"><button type="button" class="btn" data-act="plan-trip">Plan a shopping trip</button></div></header>
      <div class="narrow"><form class="quick-add" data-form="grocery" autocomplete="off"><label for="gq">Add items, separated by commas</label><div><input id="gq" name="q" maxlength="400" placeholder="Rice, tomatoes, curd"><button class="btn primary">Add</button></div></form>
      ${a.length ? `<ul class="shop">${a.map(li).join('')}</ul>` : `<div class="blank"><h2>${b.length ? 'Everything is bought' : 'Your list is empty'}</h2><p>Add things the moment you notice they are running out.</p></div>`}
      ${b.length ? `<div class="sub"><h2>Bought</h2><button type="button" class="link" data-act="gro-clear">Clear bought items</button></div><ul class="shop">${b.map(li).join('')}</ul>` : ''}</div>`;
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
        <p>${advice}</p>${chart}${table}
        <p class="hint">Plan for tonight: screens away at ${L.fmtTime(bed - 45)}, in bed at ${L.fmtTime(bed)}, up at ${L.fmtTime(wake)}.</p></section>
      ${screenHtml(t)}${cycleHtml(t)}</div>`;
  },

  settings() {
    const s = state.settings;
    return `<header class="head"><h1>Settings</h1><div class="btns"><button type="button" class="btn primary" data-act="setup-again">Personalise BEVY again</button></div></header><div class="well">
      <section class="block"><h2>You and your day</h2><form data-form="settings" class="fields">
        <label>Name <input name="name" maxlength="40" value="${esc(s.name)}"></label>
        <div class="pair"><label>Wake up <input type="time" name="wake" value="${s.wake}" required></label><label>Bedtime <input type="time" name="bed" value="${s.bed}" required></label></div>
        <label>Focused hours you can manage in a day <input type="number" name="focusHours" min="1" max="16" value="${s.focusHours}" required></label>
        <label>Appearance <select name="theme">${[['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']].map(([k, v]) => `<option value="${k}"${s.theme === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="check"><input type="checkbox" name="cycleOn"${s.cycleOn ? ' checked' : ''}> Track my menstrual cycle</label>
        <div class="pair"><label>Usual cycle, days <input type="number" name="cycleLen" min="15" max="60" value="${s.cycleLen}" required></label><label>Period lasts, days <input type="number" name="periodLen" min="1" max="12" value="${s.periodLen}" required></label></div>
        <button class="btn primary">Save settings</button></form></section>
      <section class="block"><h2>Areas of life</h2><p>Rename these, change their colours, remove what you do not need, and add as many of your own as you like.</p>
        <ul class="areas">${L.areasOf(s).filter((a) => !a.hidden).map((a) => `<li><button type="button" class="cat-${a.id}" data-act="area-edit" data-id="${a.id}" aria-label="Change ${esc(a.name)}"><i></i>${esc(a.name)}</button></li>`).join('')}</ul>
        <div class="btns"><button type="button" class="btn primary" data-act="area-new">Create an area</button>${s.hiddenAreas.map((c) => `<button type="button" class="btn small" data-act="area-back" data-id="${c}">Bring back ${area(c)}</button>`).join('')}</div></section>
      <section class="block"><h2>Reminders</h2>
        <p>${s.notify && native ? 'Reminders are on. Each one has buttons for Done and In 10 minutes.' : s.notify ? ('Notification' in window && Notification.permission === 'granted' && !native ? 'Reminders are on. They arrive while Bevy is open, even if you are looking at another tab.' : 'Reminders are on, but this browser is not allowing pop-ups, so they only show inside Bevy. Allow notifications for this site in your browser settings, then send a test.') : 'Get a message at the start of each task, with buttons for Done and Remind me in 10 minutes.'}</p>
        <div class="btns"><button type="button" class="btn${s.notify ? '' : ' primary'}" data-act="notify">${s.notify ? 'Turn off reminders' : 'Turn on reminders'}</button>${s.notify ? '<button type="button" class="btn" data-act="notify-test">Send a test</button>' : ''}<button type="button" class="btn" data-act="water">Water times</button></div>
        ${native ? '<p class="hint">Your phone holds the next two weeks of reminders, so they ring even when BEVY is closed. Opening BEVY tops them up.</p>' : `<h3>When Bevy is closed</h3><p>Browsers stop web apps once they are closed, so let your phone’s calendar do the ringing. Download the file, then add it to your calendar.</p>
        <button type="button" class="btn" data-act="ics">Download calendar file</button>
        <ul class="steps"><li><strong>Google Calendar:</strong> on a computer, make a new calendar called Bevy and turn on a notification for it. Then use Settings, Import. It will show on your phone.</li><li><strong>iPhone:</strong> open the file and choose Add All.</li><li>After big changes, delete the old Bevy calendar and import a fresh file.</li></ul>`}</section>
      ${native ? '' : `<section class="block"><h2>BEVY for Android</h2><p>The app works like this website, and its reminders ring even when it is closed.</p><a class="btn primary" href="${APK}">Download the app</a><p class="hint">To bring your plan across, save a backup here and restore it in the app.</p></section>`}
      ${syncHtml()}
      <section class="block"><h2>Your data</h2><p>Your plan is stored ${native ? 'on this phone, and uninstalling BEVY erases it' : 'in this browser, and clearing browser data erases it'}. ${sync.on ? 'The copy in your own Google Drive stays.' : 'Nobody else can see it.'} Save a backup every week or so.</p><p class="hint">Last backup: ${s.lastBackup ? L.fmtDate(s.lastBackup, true) : 'never'}. The backup file includes sleep and cycle notes, so keep it private.</p>
        <div class="btns"><button type="button" class="btn primary" data-act="backup">Save a backup</button><button type="button" class="btn" data-act="restore">Restore a backup</button><button type="button" class="btn danger" data-act="wipe">Erase everything</button></div>
        <input type="file" id="restore-file" accept=".json,application/json" hidden></section></div>`;
  },

  welcome: setupHtml,
};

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

/* ---------- Google login and syncing ----------
   Optional. The plan is kept in a hidden BEVY folder in the person's own Google Drive.
   BEVY can only open that folder, never their other files or their email. */
const SCOPE = 'https://www.googleapis.com/auth/drive.appdata', SYNC = 'bevy.sync';
const sync = { on: false, email: '', last: 0, meta: null, busy: false, error: '', tap: false, answer: null, work: null };
function loadSync() { try { const x = JSON.parse(localStorage.getItem(SYNC)); Object.assign(sync, { on: !!x?.on && !!GOOGLE_ID, email: x?.email || '', who: x?.who, last: x?.last || 0, meta: x?.meta || null }); } catch { /* start fresh */ } }
function saveSync() { const { on, email, who, last, meta } = sync; localStorage.setItem(SYNC, JSON.stringify({ on, email, who, last, meta })); }
loadSync();
function syncOff() {
  clearTimeout(syncTimer);
  Object.assign(sync, { on: false, email: '', who: null, last: 0, meta: null, error: '', tap: false });
  pass = null;
  try { localStorage.removeItem(SYNC); sessionStorage.removeItem(SYNC); } catch { /* storage is off */ }
}
function syncHtml() {
  if (!GOOGLE_ID) return '';
  const when = sync.last ? `${L.relDay(L.iso(new Date(sync.last)), L.iso(new Date()))}, ${L.fmtTime(L.toTime(new Date(sync.last).getHours() * 60 + new Date(sync.last).getMinutes()))}` : 'not yet';
  return `<section class="block"><h2>Use BEVY on all your devices</h2>${sync.on ? `<p>Syncing with <strong>${esc(sync.email)}</strong>. Last synced: ${when}.</p>${sync.error ? `<p class="msg alert">${esc(sync.error)}</p>` : ''}
      <div class="btns"><button type="button" class="btn primary" data-act="sync-now">Sync now</button><button type="button" class="btn" data-act="sync-off">Turn off on this device</button><button type="button" class="btn danger" data-act="sync-delete">Delete the copy in Google Drive</button></div>
      ${native ? '' : '<p class="hint">In a browser, Google asks you to tap Sync again after about an hour. The Android app does it by itself.</p>'}`
    : `<p>Log in with Google and your plan stays the same on your phone, tablet and laptop. It is saved in a private folder in your own Google Drive.</p><button type="button" class="btn primary" data-act="sync-on">Continue with Google</button>
      <p class="hint">Sleep and cycle notes are included. BEVY cannot read your emails or your other files. Screen time stays on each device.</p>`}
    <p class="hint"><a href="https://srushtisridatta.github.io/BEVY/privacy.html" target="_blank" rel="noopener">Privacy</a></p></section>`;
}
class NeedsTap extends Error {}
let pass = null, gsi;
try { pass = JSON.parse(sessionStorage.getItem(SYNC)); } catch { /* none yet */ }
/** Google's own login script is only fetched once someone asks for it. */
const loadGoogle = () => (gsi ||= new Promise((ok, no) => {
  const s = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true, onload: ok, onerror: () => { gsi = null; s.remove(); no(new Error('Could not reach Google. Check your internet and try again.')); } });
  document.head.append(s);
}));
/** A short-lived pass to the BEVY folder. Without `ask`, never shows anything to the person. */
async function googlePass(ask, fresh) {
  if (native) {
    const r = await native.GoogleDrive.token({ ask, stale: fresh ? pass?.token : undefined });
    if (!r.token) throw new NeedsTap();
    pass = { token: r.token }; return r.token;
  }
  if (!fresh && pass && pass.until > Date.now() + 6e4) return pass.token;
  if (!ask) throw new NeedsTap();
  await loadGoogle();
  const r = await new Promise((ok, no) => {
    google.accounts.oauth2.initTokenClient({ client_id: GOOGLE_ID, scope: SCOPE, prompt: sync.on ? '' : 'select_account', login_hint: sync.email || undefined, callback: ok, error_callback: (e) => no(e.type === 'popup_closed' ? new NeedsTap() : new Error('The Google window could not open. Allow pop-ups for this site and try again.')) }).requestAccessToken();
  });
  if (r.error || !google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) throw new NeedsTap();
  pass = { token: r.access_token, until: Date.now() + r.expires_in * 1000 };
  try { sessionStorage.setItem(SYNC, JSON.stringify(pass)); } catch { /* it will ask again next time */ }
  return pass.token;
}
const choosePlan = () => new Promise((ok) => {
  sync.answer = (x) => { sync.answer = null; ok(x); };
  openDialog('You have two plans', `<p>There is a plan in your Google Drive and another on this device. What should BEVY do?</p><div class="choices">
    ${[['both', 'Keep both together', 'Nothing is lost. Matching tasks become one.'], ['cloud', 'Use the one in Google Drive', 'The plan on this device is replaced.'], ['device', 'Use the one on this device', 'The plan in Google Drive and on your other devices is replaced.']].map(([k, t, d]) => `<button type="button" class="btn" data-act="sync-choice" data-n="${k}"><strong>${t}</strong><span>${d}</span></button>`).join('')}</div>`);
});
const syncStore = {
  get: () => state,
  put(next) {
    const before = state; state = next;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { state = before; return false; }
    // An Undo from before this would also undo what just arrived from the other device.
    $('#toast').classList.remove('show'); queueAlarms();
    return true;
  },
  meta: () => sync.meta,
  setMeta(m) { sync.meta = m; if (sync.on) saveSync(); },
};
const busyTyping = () => dlg.open || document.activeElement?.matches?.('#main input, #main select, #main textarea');
async function connect() {
  if (sync.busy) return;
  sync.busy = true;
  try {
    if (!native) await loadGoogle();
    const drive = S.driveClient((fresh) => googlePass(true, fresh)), who = await drive.who();
    Object.assign(sync, { meta: null, email: who.emailAddress, who: who.permissionId });
    const r = await S.syncOnce({ drive, store: syncStore, choose: choosePlan });
    if (r.cancelled) { syncOff(); return; }
    sync.on = true; sync.last = Date.now(); saveSync();
    if (state.settings.ready) { ui.setup = null; location.hash = 'today'; }
    render(); scrollTo(0, 0);
    toast(r.empty ? 'You are logged in. There is no plan in Google Drive yet, so let’s make one.' : 'Your devices are now in sync.', null, '', 7000);
  } catch (e) {
    syncOff();
    if (e instanceof NeedsTap) toast('Google login was not finished. Nothing has changed.');
    else { console.error(e); toast(navigator.onLine ? e.message : 'You are offline. Try again when you have internet.', null, '', 8000); }
  } finally { sync.busy = false; }
}
let syncTimer;
function queueSync() { if (sync.on) { clearTimeout(syncTimer); syncTimer = setTimeout(syncNow, 3000); } }
async function syncNow(ask = false) {
  if (!sync.on || !navigator.onLine) { if (ask) toast('You are offline. BEVY will sync when you are back.'); return; }
  if (sync.busy) { if (!ask) queueSync(); return; }
  sync.busy = true; const shown = [sync.tap, sync.error].join();
  sync.work = (async () => {
    try {
      const drive = S.driveClient((fresh) => googlePass(ask, fresh));
      if (ask && (await drive.who()).permissionId !== sync.who) { pass = null; throw new Error(`Please choose ${sync.email}. To use another account, turn off syncing first.`); }
      const r = await S.syncOnce({ drive, store: syncStore, choose: choosePlan });
      if (!sync.on) return; // switched off meanwhile
      Object.assign(sync, { last: Date.now(), error: '', tap: false }); saveSync();
      if (ask) toast('Everything is up to date.');
      if ((r.changed || ask || shown !== ',') && !busyTyping() && !ui.setup) render();
    } catch (e) {
      if (e instanceof NeedsTap) sync.tap = true;
      else { console.error(e); sync.error = e instanceof TypeError ? 'Could not reach Google Drive. BEVY will try again.' : e.message; if (ask) toast(sync.error, null, '', 8000); }
      if (shown !== [sync.tap, sync.error].join() && !busyTyping() && !ui.setup) render();
    }
  })();
  await sync.work; sync.busy = false;
}

/* ---------- render ---------- */
const NAV = [['today', 'Today'], ['map', 'Map'], ['calendar', 'Calendar'], ['goals', 'Goals'], ['groceries', 'Groceries'], ['wellbeing', 'Wellbeing'], ['settings', 'Settings']];
const wideMq = matchMedia('(min-width: 1021px)');
const darkMq = matchMedia('(prefers-color-scheme: dark)');
function render() {
  const s = state.settings;
  document.documentElement.dataset.theme = s.theme === 'auto' ? (darkMq.matches ? 'dark' : 'light') : s.theme;
  native?.SystemBars?.setStyle({ style: document.documentElement.dataset.theme === 'dark' ? 'DARK' : 'LIGHT' }).catch(() => {});
  const setup = !s.ready || !!ui.setup, view = setup ? 'welcome' : ui.view;
  // Someone who does not want groceries should not carry the tab around, unless it still holds a list.
  const nav = NAV.filter(([k]) => k !== 'groceries' || k === view || state.groceries.length || !s.hiddenAreas.includes('grocery'));
  $('#area-tints').textContent = s.areas.map((a) => `.cat-${a.id}{--c:var(--${a.tint})}`).join('');
  // Redrawing replaces the elements, so remember what had focus and hand it back.
  const f = document.activeElement;
  const sel = f && $('#main').contains(f) ? (f.id ? `#${CSS.escape(f.id)}` : f.dataset.act ? ['act', 'id', 'key', 'date', 'n'].filter((k) => f.dataset[k]).map((k) => `[data-${k}="${CSS.escape(f.dataset[k])}"]`).join('') : null) : null;
  document.body.classList.toggle('no-nav', setup);
  $('#nav').innerHTML = !setup ? `<p class="brand"><img src="icons/icon-192.png" alt="" width="36" height="36"> BEVY</p>${nav.map(([k, v]) => `<a href="#${k}"${k === view ? ' aria-current="page"' : ''}>${icon(k)}<span>${v}</span></a>`).join('')}` : '';
  $('#main').innerHTML = `${!setup ? `<a class="gear" href="#settings" aria-label="Settings"${view === 'settings' ? ' aria-current="page"' : ''}>${icon('settings')}</a>` : ''}${views[view]()}`;
  document.title = view === 'today' || view === 'welcome' ? 'Bevy' : `${NAV.find(([k]) => k === view)[1]} | Bevy`;
  if (sel) $('#main').querySelector(sel)?.focus({ preventScroll: true });
}
function route() {
  const h = location.hash.slice(1);
  if (h === 'main') return;
  ui.view = NAV.some(([k]) => k === h) ? h : 'today';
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
dlg.addEventListener('close', () => { sync.answer?.(null); document.body.append($('#toast')); render(); });
dlg.addEventListener('pointerdown', (e) => { if (e.target === dlg) dlg.close(); });

const timeRow = (v = '', orig = '') => `<div class="time-row"><input type="time" name="time" value="${v}" data-orig="${orig}" aria-label="Time"><button type="button" class="btn icon plain" data-act="time-del" aria-label="Remove this time">${icon('x')}</button></div>`;
function taskDialog(t, date) {
  const isNew = !findTask(t.id);
  // A one-time task that was pushed later shows the time it now has.
  const shown = t.times.map((x, i) => (t.repeat === 'none' && t.moved[`${t.date}#${i}`]) || x);
  const goals = state.goals.filter((g) => g.week >= L.mondayOf(today()) || g.id === t.goalId);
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
  openDialog(`${t.title}: my times`, `<form data-form="times" data-id="${t.id}" class="fields">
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
    } catch (e) { console.error(e); }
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
  openDialog(isNew ? 'Create an area' : 'Change this area', `<form data-form="area" data-id="${a?.id || ''}" class="fields">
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
  async 'sync-on'() { await connect(); },
  'sync-now': () => syncNow(true),
  'sync-choice'(d) { sync.answer?.(d.n); dlg.close(); },
  'sync-off'() { syncOff(); render(); toast('Syncing is off on this device. Your plan is still here.'); },
  'sync-delete'() { openDialog('Delete the copy in Google Drive?', '<p>This cannot be undone. The plan on this device stays. If another device still syncs, turn it off there first, or it will save the copy again.</p><div class="btns"><button type="button" class="btn danger" data-act="sync-delete-yes">Delete the copy</button><button type="button" class="btn" data-act="close">Keep it</button></div>'); },
  async 'sync-delete-yes'() {
    dlg.close();
    try { await sync.work; const d = S.driveClient((fresh) => googlePass(true, fresh)); for (const id of await d.list()) await d.remove(id); syncOff(); render(); toast('The copy in Google Drive is deleted, and syncing is off here.'); }
    catch (e) { console.error(e); toast('Could not delete it. Check your internet and try again.'); }
  },
  whole() { ui.whole = !ui.whole; render(); },
  'more-tips'() { ui.moreTips = !ui.moreTips; render(); },
  pick(d) {
    const st = L.dayStatus(state), p = L.quickPicks(state, st.date).find((x) => x.title === d.title); if (!p) return;
    const slot = L.findSlot(state, st.date, p.dur, st.min + 5);
    commit(() => state.tasks.push(L.newTask({ ...p, date: st.date, times: slot ? [slot] : [] })), slot ? `${p.title}: today at ${L.fmtTime(slot)}.` : `${p.title}: added for any time today.`);
  },
  'missed-done'() { const xs = slipped(L.dayStatus(state)); commit(() => xs.forEach((o) => { o.task.done[o.key] = true; }), `${plural(xs.length, 'task')} done.`); },
  'missed-drop'() {
    const xs = slipped(L.dayStatus(state)).sort((a, b) => b.i - a.i), once = xs.filter((o) => o.task.repeat === 'none').length;
    commit(() => xs.forEach((o) => { if (o.task.repeat === 'none') toTomorrow(o); else o.task.skip[o.date] = true; }), once ? `Cleared. ${plural(once, 'one-time task')} moved to tomorrow.` : 'Cleared for today.');
  },
  'sleep-usual'() { const s = state.settings; commit(() => { state.sleep[today()] = { bed: s.bed, wake: s.wake, q: 2 }; }, 'Sleep logged.'); },
  'setup-again'() { ui.setup = newSetup(true); goSetup(1); },
  'setup-close'() { ui.setup = null; render(); scrollTo(0, 0); },
  'setup-back'() { readSetup(); goSetup(ui.setup.step - 1); },
  'setup-basics'() { ui.setup.areas = new Set(['home', 'food', 'grocery', 'work', 'health']); goSetup(2); },
  'own-add'() {
    const i = $('#own-area'), name = i.value.trim(); if (!name) { i.focus(); return; }
    const same = L.findArea(state.settings, name);
    readSetup();
    if (same && !same.own) { if (same.id !== 'personal') ui.setup.areas.add(same.id); }
    else if (!same && !ui.setup.own.some((n) => n.toLowerCase() === name.toLowerCase())) ui.setup.own.push(name);
    render(); const n = $('#own-area'); n.value = ''; n.focus();
  },
  'own-del'(d) { readSetup(); ui.setup.own.splice(+d.n, 1); render(); },
  earlier() { ui.showEarlier = !ui.showEarlier; render(); },
  toggle(d) {
    const t = findTask(d.id); if (!t) return;
    commit(() => { if (t.done[d.key]) delete t.done[d.key]; else t.done[d.key] = true; });
  },
  edit(d) { const t = findTask(d.id); if (t) taskDialog(t, d.date); },
  later(d) {
    const o = occOf(d.id, d.key); if (!o) return;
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
  'del-task'(d) { commit(() => { state.tasks = state.tasks.filter((t) => t.id !== d.id); }, 'Deleted.'); dlg.close(); },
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
  'gro-toggle'(d) { commit(() => { const g = state.groceries.find((x) => x.id === d.id); g.done = !g.done; }); },
  'gro-del'(d) { commit(() => { state.groceries = state.groceries.filter((g) => g.id !== d.id); }, 'Removed.'); },
  'gro-clear'() { commit(() => { state.groceries = state.groceries.filter((g) => !g.done); }, 'Cleared.'); },
  'plan-trip'() { const d = L.addDays(today(), 1); taskDialog(L.newTask({ title: 'Buy groceries', cat: 'grocery', date: d, dur: 60, times: [L.findSlot(state, d, 60, 1020) || '18:00'] }), d); },
  'add-supplies'() { commit(() => state.groceries.push({ id: L.uid(), name: 'Pads or period supplies', done: false }), 'Added to groceries.'); },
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
  'screen-allow'() { native.ScreenTime.openSettings().catch(() => toast('This phone does not offer that setting. You can log screen time yourself.', null, '', 8000)); },
  'cycle-on'() { commit(() => { state.settings.cycleOn = true; }); },
  'period-del'(d) { commit(() => { state.periods = state.periods.filter((x) => x !== d.date); }, 'Date removed.'); },
  'open-review'() {
    const t = today(), st = L.dayStatus(state), r = state.reviews[t] || { mood: 3, win: '' };
    const open = st.occs.filter((o) => !o.done && o.task.repeat === 'none').length;
    openDialog('Close the day', `<form data-form="review" class="fields"><p>You finished ${st.done} of ${st.occs.length}. ${st.done ? 'That counts.' : 'Some days are like this. Tomorrow is a clean map.'}</p>
      <fieldset class="seg"><legend>How was today?</legend>${[['1', 'Rough'], ['2', 'Okay'], ['3', 'Good'], ['4', 'Great']].map(([k, v]) => `<label><input type="radio" name="mood" value="${k}"${+k === r.mood ? ' checked' : ''}><span>${v}</span></label>`).join('')}</fieldset>
      <label>One thing that went well <input name="win" maxlength="300" value="${esc(r.win)}"></label>
      ${open ? `<label class="check"><input type="checkbox" name="carry" checked> Move ${plural(open, 'unfinished task')} to tomorrow</label>` : ''}
      <div class="btns"><button class="btn primary">Finish the day</button></div></form>`);
  },
  ics() {
    const { text, count } = L.buildIcs(state);
    if (!count) { toast('Nothing with a set time to export yet.'); return; }
    download('bevy.ics', text, 'text/calendar'); toast(`${plural(count, 'reminder')} in the file. Now add it to your calendar.`);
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
    const t = state.tasks.find((x) => x.repeat !== 'none' && /\bwater\b/i.test(x.title));
    timesDialog(t || L.newTask({ title: 'Drink water', cat: 'health', dur: 5, date: today(), repeat: 'daily', times: L.spread(state.settings.wake, '20:00', 120) }));
  },
  backup() {
    const t = today();
    commit(() => { state.settings.lastBackup = t; });
    download(`bevy-backup-${t}.json`, JSON.stringify(state, null, 1), 'application/json');
    if (!native) toast('Backup saved to your downloads.');
  },
  restore: () => $('#restore-file').click(),
  wipe() { openDialog('Erase everything?', `<p>This removes every task, goal and wellbeing note from this device. ${sync.on ? 'It also turns off syncing here. The copy in your Google Drive and your other devices are not touched.' : 'Without a backup it cannot be brought back.'}</p><div class="btns"><button type="button" class="btn danger" data-act="wipe-yes">Erase everything</button><button type="button" class="btn" data-act="close">Keep my data</button></div>`); },
  'wipe-yes'() {
    syncOff();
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
  grocery(f, fd) {
    const have = new Set(state.groceries.filter((g) => !g.done).map((g) => g.name.toLowerCase()));
    const names = fd.get('q').split(/[,\n]/).map((x) => x.trim().slice(0, 80)).filter((x) => x && !have.has(x.toLowerCase()) && have.add(x.toLowerCase()));
    f.reset();
    if (!names.length) return;
    commit(() => names.forEach((n) => state.groceries.push({ id: L.uid(), name: n[0].toUpperCase() + n.slice(1), done: false })));
    $('#gq').value = ''; $('#gq').focus();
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
  welcome() {
    const u = ui.setup;
    if (u.step === 1 && $('#own-area').value.trim()) { acts['own-add'](); return; } // Enter in that box adds it
    readSetup();
    if (u.step === 1) {
      if (!u.areas.size && !u.own.length) { toast('Pick at least one thing, or start with the basics.'); return; }
      goSetup(2); return;
    }
    if (u.step === 2) {
      if (u.wake === u.bed) { toast('Wake up and bedtime cannot be the same.'); return; }
      const key = JSON.stringify([u.wake, u.bed, [...u.areas].sort(), u.own]);
      // Going back and forth keeps changed times, unless the answers behind them changed.
      if (u.key !== key) { u.key = key; u.rows = L.routinesFor(state, [...u.areas], u.own, setupSettings(u), today()).map((task) => ({ on: true, task })); }
      goSetup(3); return;
    }
    const fresh = [];
    commit(() => {
      const s = state.settings;
      Object.assign(s, setupSettings(u), { ready: true });
      s.hiddenAreas = Object.keys(L.CATS).filter((c) => c !== 'personal' && !u.areas.has(c));
      const ids = Object.fromEntries(u.own.map((n) => [n, L.addArea(s, { name: n })]));
      for (const { on, task: { own, ...t } } of u.rows) if (on) fresh.push({ ...t, cat: own ? ids[own] : t.cat });
      for (const line of u.lines.split('\n').map((x) => x.trim().slice(0, 160)).filter(Boolean)) {
        const { dateGiven, ...rest } = L.parseQuick(line, s);
        fresh.push(L.newTask(rest));
      }
      state.tasks.push(...fresh);
      // Joining mid-day should not start with a list of failures.
      const c = L.clock(s);
      L.occurrences({ ...state, tasks: fresh }, c.date).forEach((o) => { if (o.n === 1 && o.end <= c.min && o.task.repeat !== 'none') o.task.skip[c.date] = true; });
      ui.setup = null;
    }, u.again ? 'Your BEVY is updated.' : undefined);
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
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && acts[el.dataset.act]) acts[el.dataset.act](el.dataset, el);
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('[data-form]');
  if (!f) return;
  e.preventDefault();
  forms[f.dataset.form](f, new FormData(f));
});
document.addEventListener('input', (e) => {
  if (e.target.form?.dataset.form === 'welcome') readSetup();
  if (e.target.form?.dataset.form === 'times') showTimes();
  if (e.target.id !== 'qa') return;
  const v = e.target.value.trim();
  if (!v) { $('#qa-preview').textContent = ''; return; }
  const p = quickParse(e.target.form, v);
  $('#qa-preview').textContent = `${p.title}: ${L.describeWhen(p, today())}, ${L.fmtDur(p.dur)}, ${L.areaName(state.settings, p.cat)}`;
});
document.addEventListener('change', async (e) => {
  if (e.target.name === 'repeat') syncTaskForm();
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
addEventListener('storage', (e) => { if (e.key === SYNC) loadSync(); if (e.key === KEY) { state = load(); render(); } });
darkMq.addEventListener('change', render);
wideMq.addEventListener('change', render);

/* ---------- the clock ---------- */
let last = L.clock(state.settings);
/** Show a system notification. False if the browser will not allow it. */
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
  ...(x.key ? { actionTypeId: 'task', extra: { id: x.id, key: x.key } } : {}) });
const alarmId = (x) => { let h = 7; for (const c of `${x.id}${x.key}${+x.at}${x.title}`) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0; return h % (SNOOZE - 1) + 1; };
let alarmTimer, alarmWork = Promise.resolve();
function queueAlarms() {
  if (!native) return;
  clearTimeout(alarmTimer);
  alarmTimer = setTimeout(() => { alarmWork = alarmWork.then(syncAlarms).catch(console.error); }, 300);
}
async function syncAlarms() {
  const LN = native.LocalNotifications;
  const want = new Map(state.settings.notify ? L.upcoming(state).map((x) => [alarmId(x), x]) : []);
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
  App.addListener('backButton', () => { if (dlg.open) dlg.close(); else if (ui.setup?.step > 1) acts['setup-back'](); else if (ui.setup?.again) acts['setup-close'](); else if (ui.view !== 'today') location.hash = 'today'; else App.exitApp(); });
  LN.addListener('localNotificationActionPerformed', (e) => {
    const x = e.notification.extra || {};
    if (e.actionId === 'done' || e.actionId === 'snooze') reminderAct({ act: e.actionId, ...x });
  });
  await LN.createChannel({ id: 'reminders', name: 'Reminders', description: 'When a task or habit is due', importance: 4, visibility: 1, vibration: true });
  await LN.registerActionTypes({ types: [{ id: 'task', actions: [{ id: 'done', title: 'Done' }, { id: 'snooze', title: 'In 10 minutes' }] }] });
  queueAlarms();
}
let snoozed = [];
function remind(o) {
  const body = o.quick ? `It is ${L.fmtTime(o.start)}.` : `${L.fmtTime(o.start)} to ${L.fmtTime(o.end)}`;
  if (!native) popup(o.task.title, body, `${o.id}${o.key}`, { id: o.id, key: o.key }); // the phone rings by itself
  if (!document.hidden) toast(`${o.task.title}. ${body}`, () => reminderAct({ act: 'done', id: o.id, key: o.key }), 'Done', 30000);
}
function reminderAct({ act, id, key }) {
  const o = typeof key === 'string' && /^\d{4}-\d{2}-\d{2}#\d+$/.test(key) ? occOf(id, key) : null;
  if (!o) return;
  if (act === 'done') { if (!o.done) commit(() => { o.task.done[key] = true; }, `${o.task.title}: done.`); }
  else if (act === 'snooze') { if (native) native.LocalNotifications.schedule({ notifications: [alarm({ id, key, title: o.task.title, body: 'Here is your second nudge.', at: new Date(Date.now() + 6e5) }, SNOOZE + 2 + (Date.now() % 1e6))] }).catch(console.error); else snoozed.push({ at: Date.now() + 6e5, id, key }); toast(`I will remind you about “${o.task.title}” in 10 minutes.`); }
}
function reminders(a, b) {
  if (!state.settings.notify) return;
  const now = Date.now(), ready = snoozed.filter((x) => x.at <= now);
  snoozed = snoozed.filter((x) => x.at > now);
  const due = [...L.dueBetween(state, a, b), ...ready.map((x) => occOf(x.id, x.key)).filter((o) => o && !o.done)];
  due.forEach(remind);
}
function tick() {
  if (native && !document.hidden && L.clock(state.settings).date !== last.date) queueAlarms();
  const now = L.clock(state.settings);
  if (now.min === last.min && now.date === last.date) return;
  const before = last;
  last = now;
  // Never redraw under someone who is typing or choosing.
  const typing = document.activeElement?.matches?.('#main input, #main select, #main textarea') && (ui.view !== 'today' || document.activeElement.value);
  if (state.settings.ready && !ui.setup && !dlg.open && !typing && ui.view !== 'settings') render();
  reminders(before, now);
}
setInterval(tick, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); syncNow(); readScreen().catch(console.error); } });

addEventListener('online', () => syncNow());
setInterval(() => { if (!document.hidden) syncNow(); }, 3e5);

route();
syncNow();
{ // Opened from a reminder's button while the app was closed
  const q = new URLSearchParams(location.search);
  if (q.has('act')) { reminderAct({ act: q.get('act'), id: q.get('id'), key: q.get('key') }); history.replaceState(null, '', location.pathname + location.hash); }
}
navigator.serviceWorker?.addEventListener('message', (e) => reminderAct(e.data || {}));
if (native) startNative().catch(console.error);
else if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) navigator.serviceWorker.register('sw.js').catch((e) => console.error(e));

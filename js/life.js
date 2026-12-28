/* Turns a life told in plain words into a day. Plain rules, on this device: nothing written here is sent anywhere.
   It keeps the person's own words, marks every time it had to guess, and hands back what it was not sure about. */
import { ALL_DAYS, addDays, dayMin, guessCat, occurrences, toMin, toTime, DAY_NAMES } from './logic.js';

const WEEK = [1, 2, 3, 4, 5], END = [6, 0];
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const NW = NUM.slice(1).join('|');
const DAY = '(?:mon|tues?|wednes|thurs?|fri|satur|sun)days?|mon|tue|wed|thu|fri|sat|sun';
const AP = '([ap])(?:\\.\\s?m\\b\\.?|\\s?m\\b)', PART = 'morning|afternoon|evening|night';
const T = `(?:(${PART})\\s+(?:at\\s+|around\\s+|by\\s+)?)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*(?:${AP}|o'?clock)?(?:\\s*(?:in the|at)?\\s*\\b(${PART})\\b)?`;

/** What things usually are: [words, minutes, likely start, area]. Only used where the person gave no time. */
const ACTS = [
  [/\b(college|university|uni|school|class(es)?|lectures?|campus)\b/i, 360, 540, 'study'],
  [/\b(office|shift|part[- ]?time|duty|my job|(?<!house|home|project )work(ing)?$|^work)\b/i, 480, 540, 'work'],
  [/\b(travel|commut\w*|bus|train|metro)\b/i, 45, null, 'personal'],
  [/\bbreakfast\b/i, 30, 'wake', 'food'], [/\blunch\b/i, 45, 780, 'food'], [/\b(dinner|supper)\b/i, 45, 1200, 'food'],
  [/\b(gym|work ?out|exercise|yoga|run(ning)?|jog(ging)?|walk(ing)?|stretch\w*|meditat\w*)\b/i, 45, null, 'health'],
  [/\b(cook(ing)?|meal prep)\b/i, 45, null, 'food'],
  [/\b(grocer\w*|vegetables|shopping)\b/i, 60, null, 'home'],
  [/\b(laundry|wash(ing)?|clean(ing)?|dishes|iron(ing)?|chores?|house ?(hold )?work|home ?work(?= at home))\b/i, 45, null, 'home'],
  [/\b(assignments?|homework|revis\w*|exams?|study(ing)?|labs?|thesis|research)\b/i, 90, null, 'study'],
  [/\b(appl(y|ications?)|resume|interviews?|internships?)\b/i, 60, null, 'job'],
  [/\b(leetcode|potd)\b/i, 45, null, 'potd'],
  [/\b(learn\w*|up ?-?skill\w*|course|practi[cs]\w*|skills?|python|java|dsa|coding|ai|web dev\w*)\b/i, 60, null, 'skill'],
  [/\b(project|content|video|reels?|edit(ing)?|record(ing)?|blog|youtube|instagram|freelanc\w*)\b/i, 90, null, 'work'],
  [/\b(movies?|series|netflix)\b/i, 120, null, 'personal'],
  [/\b(family|parents|kids|friends|girlfriend|boyfriend|wife|husband)\b/i, 60, null, 'personal'],
  [/\b(rest|relax\w*|nap|read(ing)?|pray\w*|temple|church|mosque|namaz|call(ing)?|games?|music|dance|dancing|sing\w*|play\w*|shower|bath|get ready|freshen\w*)\b/i, 30, null, 'personal'],
];
const act = (s) => ACTS.find(([re]) => re.test(s));
const AWAY = /\b(college|university|uni|school|class(es)?|office|work|shift|job|duty)\b/i;
const VERBS = /^(learn|study|practi[cs]e|improve|master|cover|complete|finish|revise|build|make|create|write|read|watch|play|do|go|get|take|spend|call|meet|visit|buy|bring|clean|cook|wash|help|start|work|apply|prepare|solve|save|lose|gain|run|walk|exercise|sleep|eat|edit|record|post|join|crack|pass|become|attend|give|upskill|up-skill|travel|pray|rest|relax|drink|stop|quit|launch|publish|grow)\b/i;
const LISTED = /^(learn|study|practi[cs]e|improve|master|cover|complete|finish|revise|read|watch|play|spend|call|meet|visit|help|buy|bring)\b|\btime with\b/i;
const LEARN = /^(learn|study|practi[cs]e|improve|master|cover|complete|finish|revise)\b/i;

function tokens(text) {
  const list = [], put = (x) => ` ⟦${list.push(x) - 1}⟧ `;
  let s = ` ${text} `.replace(/\s*\n\s*/g, ' ; ').replace(/[’‘]/g, "'").replace(/\b([ap])\.\s?m\.(?=\s+[A-Z]|\s*$)/g, '$1m.').replace(/\b(?:things?|stuff|chores|activities|(?:house ?hold |house )?works?)\s+(?:is\s+|are\s+)?like\s+/gi, ', ').replace(/[–—]/g, '-').replace(/\s*\betc\b\.?|\b(and so on|and something like that|something like that|or something|or whatever|whatever|vagaira|you know|वगैरह)\b|वगैरह/gi, ' ');
  const n = (w) => String(NUM.indexOf(w.toLowerCase()));
  s = s.replace(new RegExp(`\\b(at|from|till|until|around|by)\\s+(${NW})\\b`, 'gi'), (m, a, w) => `${a} ${n(w)}`)
    .replace(new RegExp(`\\b(${NW})(?=\\s*(?:[ap]\\.?\\s?m\\b|hours?\\b|hrs?\\b|minutes?\\b|times?\\b|to (?:${NW}|\\d)|o'clock))`, 'gi'), (m, w) => n(w))
    .replace(new RegExp(`(\\d\\s*(?:[ap]\\.?\\s?m\\.?)?\\s+(?:to|till|until)\\s+)(${NW})\\b`, 'gi'), (m, a, w) => a + n(w));
  s = s.replace(/\bmidnight\b/gi, '12 am').replace(/\b(?:12\s*)?noon\b(?!-)/gi, (m, i) => (/after$/i.test(s.slice(0, i)) ? m : '12 pm'));
  // how often, then lengths, then clock times
  s = s.replace(/\b(\d|once|twice)\s*(?:times?|days?)?\s*(?:a|per|in a|every)\s*week\b/gi, (m, k) => put({ often: /once/i.test(k) ? 1 : /twice/i.test(k) ? 2 : +k }));
  s = s.replace(/\b(?:for\s+)?(?:about\s+|around\s+)?(?:(\d+)\s*(?:hours?|hrs?|h)\s*(?:and\s+)?(\d+)\s*(?:minutes?|mins?|m)\b|(half an? hour)|(\d+|an?|one) and a half hours?|(?:(?:\d+)\s*(?:to|-)\s*)?(\d+(?:\.\d+)?|an?|a couple of|a few)\s*(hours?|hrs?|h|minutes?|mins?)\b)(\s*(?:of|a day|per day|every day|daily|each day))?/gi,
    (m, h, mi, half, ah, k, u, tail) => {
      const v = h ? +h * 60 + +mi : half ? 30 : ah ? (+ah || 1) * 60 + 30 : (+k || (/couple/.test(k) ? 2 : /few/.test(k) ? 3 : 1)) * (/^h/i.test(u) ? 60 : 1);
      return put({ dur: Math.min(720, Math.max(5, Math.round(v))) }) + (/day|daily/i.test(tail || '') ? put({ days: ALL_DAYS }) : '');
    });
  const t = (p1, h, m, ap, p2) => {
    if (+h > 23 || +(m || 0) > 59) return null;
    const part = (p1 || p2 || '').toLowerCase();
    const k = ap?.toLowerCase() || (!part || +h > 12 ? '' : part === 'morning' ? 'a' : part === 'night' ? (+h >= 6 && +h < 12 ? 'p' : 'a') : 'p');
    return { h: +h, m: +(m || 0), ap: +h > 12 || h === '0' || h === '00' ? 'x' : k };
  };
  const COUNT = '(?!\\s*(?:pages?|problems?|questions?|chapters?|videos?|posts?|reels?|topics?|%|kgs?|km|years?|months?|weeks?|days?))';
  s = s.replace(new RegExp(`(?:\\b(?:from|between)\\s+)?\\b${T}\\s*(?:to|till|until|से|-|and(?=\\s*\\d+\\s*[ap]))\\s*${T}(?![\\d])${COUNT}`, 'gi'), (m, a, b, c, d, e, f, g, h, i, j) => {
    const x = t(a, b, c, d, e), y = t(f, g, h, i, j); return x && y ? put({ from: x, to: y }) : m;
  });
  s = s.replace(new RegExp(`\\b(at|by|around|from|after|till|until|before)?\\s*\\b${T}(?![\\d])${COUNT}`, 'gi'), (m, pre, a, b, c, d, e) => {
    if (!pre && !c && !d && !a && !e) return m; // a bare number is not a time
    const x = t(a, b, c, d, e); return x ? put(/till|until|before/i.test(pre || '') ? { to: x } : { from: x }) : m;
  });
  s = s.replace(new RegExp(`\\b(?:on\\s+|every\\s+|in\\s+(?:the\\s+)?|during\\s+(?:the\\s+)?|and\\s+)*(?:(${DAY})(?:\\s*(?:,|and|&|or|to)*\\s*(?:and\\s+)?(?:${DAY})\\b)*|(week ?ends?|days off|day off|holidays?)|(week ?days?)|(every ?day|daily|each day|all days))\\b`, 'gi'), (m, d, we, wd) => {
    if (!d) return put({ days: we ? END : wd ? WEEK : ALL_DAYS });
    const idx = (m.match(new RegExp(`\\b(?:${DAY})\\b`, 'gi')) || []).map((x) => DAY_NAMES.findIndex((y) => y.slice(0, 3).toLowerCase() === x.slice(0, 3).toLowerCase()));
    if (/\bto\b/i.test(m) && idx.length === 2) { const a = ALL_DAYS.indexOf(idx[0]), b = ALL_DAYS.indexOf(idx[1]); if (a < b) return put({ days: ALL_DAYS.slice(a, b + 1) }); }
    return put({ days: ALL_DAYS.filter((x) => idx.includes(x)) });
  });
  return { s, list };
}

/** Sentences, then the separate things inside each. */
function clauses(text) {
  const { s, list } = tokens(text), out = [];
  const flat = s.replace(/\b(?:go(?:ing)?|travel(?:l?ing)?|commut\w*|come|coming)\s+(?:from|by|in|on|through|via)\s+(?:the\s+|a\s+)?(bus|train|metro|cab|car|bike|auto)\b(?:\s*(?:,|or|and|\/)+\s*(?:bus|train|metro|cab|car|bike|auto)\b)*/gi, (m, v) => `, travel by ${v.toLowerCase()} ,`);
  flat.split(/[;!?\n]+|\.(?=\s)/).forEach((sent) => {
    let carry = [], first = true;
    sent.split(/,|\s(?:and then|and|then|also|plus|&|but|so|after that)(?=\s)|\s(?=(?:i|he|she|we|i'm|i'll)\s)|\s(?=(?:after|before|when|once)\s)/i).forEach((c) => {
      const mine = [...c.matchAll(/⟦(\d+)⟧/g)].map((m) => list[+m[1]]), lead = /^\s*⟦/.test(c);
      const words = c.replace(/⟦\d+⟧/g, ' ').replace(/[()"]/g, ' ').replace(/\s+/g, ' ').trim();
      const tok = Object.assign({}, ...carry, ...mine); carry = [];
      if (!/[\p{L}]/u.test(words) || /^(?:(?:i|he|she|on|in|at|from|the|my|for|like|okay|well|um+|uh+)\s*)+$/i.test(words)) {
        if (mine.length) { carry = [tok]; if (tok.days && first) out.push({ words: '', tok: { days: tok.days }, lead: true, first }); }
        return;
      }
      out.push({ words, tok, lead, first }); first = false;
    });
  });
  return out;
}

const FILL = /^(?:and|then|also|so|but|like|well|okay|ok|um+|uh+|yeah|he|she|they|we|i|i'll|i'm|my|his|her|the|a|an|some|again|usually|normally|mostly|generally|sometimes|always|maybe|first|next|later|finally|have|has|had|having|need|needs|needed|want|wants|got|gotta|must|should|will|would|can|try|trying|love|loves|to|be|able|go|goes|going|for|do|does|doing|attend|start|begin|continue|with|in|on|at|from|by|of|this|month|year|week)\s+/i;
export function tidy(words) {
  let s = words.replace(/\b(?:in the|at|every|during the|this)\s+(?:early\s+)?(morning|afternoon|evening|night)s?\b/gi, ' ').replace(/\b(this|the|next|coming)\s+(month|year|week)\b/gi, ' ').replace(/^\s*(?:early\s+)?(morning|afternoon|evening|night)s?\s+(?=\S)(?!(?:shift|walk|run|duty|class|prayer|routine|yoga|gym)\b)/i, '').replace(/\bmyself\b/gi, '').replace(/\s+(?:a|per|every)\s+(?:week|day)\s*$/i, '').replace(/\s+/g, ' ').trim();
  for (let p = ''; p !== s && FILL.test(`${s} `);) { p = s; const nx = s.replace(FILL, ''); if (!nx || nx === s) break; s = nx; }
  s = s.replace(/\s+(?:for|at|from|to|till|until|on|in|by|and|or|with|around|about|like|the|also|too|as well|again)$/i, '').replace(/^[\s,.:-]+|[\s,.:-]+$/g, '').slice(0, 120);
  return s && s[0].toUpperCase() + s.slice(1);
}
const words = (s) => s.split(/\s+/).length;
const partOf = (s) => ({ morning: 'wake', afternoon: 840, evening: 1080, night: 1230 })[(s.match(new RegExp(`\\b(${PART})\\b`, 'i')) || [])[1]?.toLowerCase()] ?? null;

/** First moment a spoken time can mean, not before `after` (minutes, may run past midnight). */
function moment(t, after) {
  const base = t.ap === 'x' ? t.h * 60 + t.m : (t.h % 12) * 60 + t.m;
  const steps = t.ap === 'x' || t.ap === 'a' ? [0, 1440] : t.ap === 'p' ? [720, 2160] : [0, 720, 1440, 2160];
  return steps.map((x) => base + x).find((x) => x >= after) ?? base + steps[0];
}

/** One text about a kind of day. Returns the things in it, in the order they were told. */
function readDay(text, home) {
  const r = { items: [], wake: null, bed: null, unsure: [], drop: [], changing: /\b(no (fixed|set) (time|routine|schedule)|(keeps?|always) chang\w*|different every ?day|every ?day is different|it depends|whenever i|not fixed)\b/i.test(text), same: /\b(same|no difference|nothing (changes|different))\b/i.test(text) };
  const CHANGING = /\b(chang\w*|no (fixed|set)|different every|depends|whenever)\b/i;
  let ctx = null, at = null, prev = null;
  const cs = clauses(text);
  for (const c of cs) { // waking and sleeping first, because every other time depends on them
    if (/\b(wake|woke|waking|get up|getting up|got up|rise)\b/i.test(c.words) && c.tok.from && r.wake === null) { r.wake = moment({ ...c.tok.from, ap: c.tok.from.ap || (c.tok.from.h === 12 ? 'p' : 'a') }, 0) % 1440; c.used = true; }
    else if (/\b(sleep|asleep|bed)\b/i.test(c.words) && c.tok.from && r.bed === null && !/\b(nap|wake)\b/i.test(c.words)) {
      const f = c.tok.from; r.bed = moment({ ...f, ap: f.ap || (f.h >= 7 && f.h < 12 ? 'p' : 'a') }, 0) % 1440;
      if (c.tok.to) r.wake ??= moment(c.tok.to, r.bed + 60) % 1440;
      c.used = true;
    }
  }
  at = r.wake ?? 270;
  for (const c of cs) {
    if (c.first && !c.tok.days && ctx && !ctx.long) ctx = null;
    if (c.tok.days && (c.lead || !c.words)) ctx = { days: c.tok.days, long: c.tok.days === END || c.tok.days === WEEK };
    if (!c.words || c.used) continue;
    const w = c.words, k = c.tok, days = k.days || ctx?.days || home;
    if (/\b(wake|waking|get(ting)? up)\b/i.test(w) || /^(?:i\s+|to\s+|go(es)?\s+|then\s+|finally\s+)*(sleep|to bed|bed)\b/i.test(w)) continue;
    if (r.changing && CHANGING.test(w)) continue;
    const no = w.match(/\b(?:no|without|except|don't have|do not have|not)\s+(?:any\s+|to\s+)?(.+)/i);
    if (no) { const x = tidy(no[1]); if (x) r.drop.push(x.toLowerCase()); continue; }
    if (/\b(don't|never|can't|cannot|won't)\b/i.test(w)) { r.unsure.push(tidy(w)); continue; }
    if (/^(?:after|before|when|once|while|because|since|if)\b|\b(com(e|es|ing)|get(ting)?|got|reach\w*|return\w*)\s+(back|home|from|to home)\b/i.test(w)) {
      if (k.from) { // "home by 5" also says when the thing before it ended
        const m = moment(k.from, at);
        if (prev && prev.start !== null && !prev.long && m > prev.start && m - prev.start <= 720) prev.dur = m - prev.start;
        at = m;
      }
      const rest = w.replace(/^(?:after|before|when|once|while)\s+(?:(?:coming|getting|returning|reaching)\s+)?(?:back\s+)?(?:home\s+)?(?:from\s+)?(?:the\s+|my\s+|a\s+)?(?:college|university|school|class(?:es)?|office|work|home|lunch|dinner|breakfast|gym|shift|job|that|this)\b\s*/i, '');
      if (rest === w || !rest.trim()) continue;
      c.words = rest;
    }
    if (/\b(student|professional|years old|my name|i'm an?|i am|he's|she's|is an?|are an?|feel\w*|tired|stress\w*|busy|hard|manage)\b/i.test(c.words) && !k.from && !k.dur) { continue; }
    let title = tidy(c.words); if (!title || /^(home|back|house|day|routine|time|same|same as.*|the same.*|normal|regular|stuff|things?|work like|that|this|it|up|everything|do|go|have|need|like|want|be|to)$/i.test(title)) continue;
    title = title.replace(/^(wash|cook|clean)$/i, (m) => ({ wash: 'Washing', cook: 'Cooking', clean: 'Cleaning' })[m.toLowerCase()]);
    const a = act(title), bare = !k.from && !k.to && !k.dur;
    if (prev && bare && !VERBS.test(title) && words(title) <= 3 && LISTED.test(prev.title) && String(days) === String(prev.days) && (!a || a[3] === 'skill' || /time with/i.test(prev.title)) && prev.title.length + title.length < 100) { prev.title += `, ${title.replace(/^[A-Z](?=[a-z]+( |$))/, (x) => (LEARN.test(prev.title) ? x : x.toLowerCase()))}`; continue; }
    if (words(title) > 9 && bare) { r.unsure.push(title); continue; }
    const again = r.items.find((x) => x.title.toLowerCase() === title.toLowerCase() && String(x.days) === String(days));
    let start = null, dur = k.dur || a?.[1] || 45, long = !!k.dur;
    if (k.from) {
      const meal = /\blunch\b/i.test(title) ? 660 : /\b(dinner|supper)\b/i.test(title) ? 1080 : null;
      start = moment(k.from, k.from.ap ? 0 : meal ?? at);
      if (k.to) {
        let end = moment(k.to, start + 5);
        if (end - start > 720 && k.to.ap !== 'x') end = moment({ ...k.to, ap: '' }, start + 5); // "9 am to 6 am" is a slip for 6 pm
        dur = Math.min(720, end - start); long = true;
      }
      at = start + dur;
    } else if (k.to) { const e = moment(k.to, at + 15); start = at === 270 ? null : at; if (start !== null) { dur = Math.min(720, e - start); long = true; at = e; } }
    if (again) { if (again.start === null && start !== null) Object.assign(again, { start, dur, long }); prev = again; continue; }
    prev = { title, start, dur, long, days, hint: partOf(w) ?? a?.[2] ?? null, said: partOf(w) !== null, area: a?.[3] || null, trip: /^travel\b|\bcommut/i.test(title), away: AWAY.test(title) };
    r.items.push(prev);
  }
  return r;
}

export function readAims(text) {
  const out = []; let verb = '';
  for (const c of clauses(text)) {
    let title = tidy(c.words); if (!title || /\b(student|professional|don't|can't)\b/i.test(title) || /^(home|time|stuff|things?|it|that|this|timings?.*|grow|better|goals?|work on that|(put|set) (a )?goals?)$/i.test(title)) continue;
    const v = title.match(LEARN); if (v) verb = v[0]; else if (VERBS.test(title)) verb = ''; else if (verb && words(title) <= 4 && !c.tok.dur) title = `${verb} ${title}`;
    if (words(title) < 2 && !act(title)) title = verb ? `${verb} ${title}` : title;
    if (words(title) > 14 || out.some((x) => x.title.toLowerCase() === title.toLowerCase())) continue;
    out.push({ title, dur: c.tok.dur || 45, often: c.tok.days ? c.tok.days.length : c.tok.often || 0, days: c.tok.days && c.tok.days.length < 7 ? c.tok.days : null, start: c.tok.from ? moment(c.tok.from, 420) % 1440 : null });
  }
  return out.slice(0, 6);
}
const SMALL = /^(learn|study|practi[cs]e|improve|master|cover|complete|finish|revise|build|make|create|write|read|start|one|a|an|the|my|some|basics?|of|in|and|on|new|gen|generative|genetic|skills?|more|get|better|at|to|do|project|for|with)$/i;
/** The words that name a goal, so anything ticked with them in it counts. */
export const aimWords = (title) => title.split(/[^\p{L}\p{M}\p{N}+#]+/u).filter((w) => w && !SMALL.test(w)).map((w) => w.toLowerCase());
export function fitsAim(title, aim) { const have = new Set(title.toLowerCase().split(/[^\p{L}\p{M}\p{N}+#]+/u)), want = aimWords(aim); return want.length > 0 && want.every((w) => have.has(w)); }

/** Everything together. `story` is {day, off, month}; `off` may be "same". */
export function readLife(story, settings) {
  const same = /^\s*(it'?s |they are |they're )?(always |all |just |mostly )?(the )?same\b/i.test(story.off), hasOff = !!story.off.trim();
  const day = readDay(story.day, null), off = readDay(story.off, END);
  const changing = day.changing || off.changing && !hasOff;
  const wake = day.wake ?? off.wake ?? toMin(settings.wake), bed0 = day.bed ?? off.bed ?? toMin(settings.bed);
  const bed = bed0 > wake ? bed0 : bed0 + 1440;
  const items = day.items.map((x) => ({ ...x, days: x.days || (same || (changing && !hasOff) ? ALL_DAYS : WEEK) }));
  for (const d of off.drop) for (const x of items) if (x.title.toLowerCase().includes(d) || d.includes(x.title.toLowerCase())) x.days = x.days.filter((k) => !END.includes(k));
  items.push(...off.items);
  const blocks = [], clash = (s, e, days) => blocks.find((b) => b.at !== null && b.at < e && b.at + b.dur > s && b.days.some((d) => days.includes(d)));
  const add = (x, at, guess) => { const b = { id: null, title: x.title, cat: settings.areas?.length ? guessCatOr(x, settings) : x.area || guessCat(x.title), times: at === null ? [] : [toTime(at)], dur: x.dur, days: [...x.days], at, guess }; blocks.push(b); return b; };
  /** Earliest open place from `from`; five minutes to breathe on both sides. */
  const room = (from, x) => { for (let s = Math.ceil(from / 15) * 15; s + x.dur <= bed;) { const c = clash(s, s + x.dur, x.days); if (!c) return s; s = Math.ceil((c.at + c.dur) / 15) * 15; } return null; };
  const inDay = (m) => (m < wake ? m + 1440 : m);
  const real = items.filter((x) => x.days.length);
  real.forEach((x) => { if (x.start !== null) { const s = inDay(x.start % 1440); x.block = add(x, s, false); } });
  const cursor = {};
  real.forEach((x, i) => {
    const key = x.days.includes(1) || x.days.some((d) => WEEK.includes(d)) ? 'w' : 'e';
    if (x.block) { cursor[key] = x.block.at + x.dur; return; }
    if (changing) { add(x, null, false); return; }
    if (x.trip) return; // placed around the thing it leads to, below
    const hint = x.hint === 'wake' ? wake + 30 : x.hint !== null ? inDay(x.hint) : null;
    const from = x.said && hint < bed ? hint : Math.max(cursor[key] ?? wake + (key === 'e' ? 60 : 30), hint !== null && hint < bed ? hint : 0);
    let s = room(from, x); if (s === null) s = room(wake + 30, x);
    x.block = add(x, s, s !== null);
    // Meals sit at their own hour, so they do not push everything told after them.
    if (s !== null && x.area !== 'food') cursor[key] = s + x.dur + (key === 'e' ? 15 : 0);
  });
  real.filter((x) => x.trip && !x.block && !changing).forEach((x) => {
    const to = real.filter((y) => y.away && y.block?.at != null && y.days.some((d) => x.days.includes(d))).sort((a, b) => b.dur - a.dur)[0];
    if (!to) { add(x, room(wake + 30, x), true); return; }
    // Both ways, unless something the person placed themselves is already there. Things BEVY only guessed move over.
    const s = to.block.at - x.dur, e = to.block.at + to.dur, trip = { ...x, days: to.days };
    for (const [at, way] of [[s, 'to'], [e, 'home']]) {
      for (const b of blocks.filter((b) => b.guess && b.at !== null && b.at < at + x.dur && b.at + b.dur > at && b.days.some((d) => trip.days.includes(d)))) { const old = b.at; b.at = null; const n = room(way === 'to' ? wake + 15 : at + x.dur, b); b.at = n ?? null; b.times = n === null ? [] : [toTime(n)]; if (n === null && old) b.guess = false; }
      if (at >= wake && at + x.dur <= bed && !clash(at, at + x.dur, trip.days)) add({ ...trip, title: way === 'to' ? x.title : `${x.title}, back home` }, at, true);
    }
  });
  // What they want to grow this month gets its own time, spread over the week, after the big things of the day.
  const aims = readAims(story.month).map((a, i, all) => {
    const mine = blocks.filter((b) => fitsAim(b.title, a.title));
    if (mine.length) return { title: a.title, cat: mine[0].cat, per: mine.reduce((n, b) => n + b.days.length, 0), linked: true };
    const n = a.often || (all.length > 3 ? 2 : 3);
    const spread = { 1: [[6], [0], [3]], 2: [[1, 4], [2, 5], [3, 6]], 3: [[1, 3, 5], [2, 4, 6], [1, 4, 0]], 4: [[1, 2, 4, 5]], 5: [WEEK], 6: [[1, 2, 3, 4, 5, 6]], 7: [ALL_DAYS] }[Math.min(7, n)];
    const days = a.days || spread[i % spread.length], x = { ...a, days, area: act(a.title)?.[3] || (LEARN.test(a.title) ? 'skill' : null) };
    const big = blocks.filter((b) => b.at !== null && b.dur >= 180 && b.days.some((d) => days.includes(d))).reduce((m, b) => Math.max(m, b.at + b.dur), wake + 60);
    const s = changing ? null : a.start !== null ? inDay(a.start) : room(Math.min(big + 60, bed), x) ?? room(wake + 60, x);
    const b = add(x, s, s !== null && a.start === null); b.aim = i;
    return { title: a.title, cat: b.cat, per: days.length, linked: false };
  });
  const split = !changing && !same || blocks.some((b) => END.some((d) => b.days.includes(d)) !== WEEK.some((d) => b.days.includes(d)));
  return { wake: toTime(wake), bed: toTime(bed), knowsWake: day.wake !== null || off.wake !== null, knowsBed: day.bed !== null || off.bed !== null, kind: changing ? 'change' : split ? 'split' : 'same',
    blocks: blocks.sort((a, b) => (a.at ?? 9e9) - (b.at ?? 9e9)).map(({ at, ...b }) => b), aims, unsure: [...new Set([...day.unsure, ...off.unsure])].filter(Boolean).slice(0, 5) };
}
const guessCatOr = (x, settings) => { const c = guessCat(x.title, settings); return settings.areas.some((a) => a.id === c) ? c : x.area || c; };

/* ---------- goals for the next 30 days ---------- */
export const AIM_DAYS = 30;
export const newAim = (x, today) => ({ id: x.id, title: x.title, cat: x.cat, start: today, target: Math.max(1, Math.round((x.per * AIM_DAYS) / 7)), reached: null });
/** What was ticked for this goal: its own sessions, and anything that has the goal's words in it. */
export function aimProgress(state, aim, today) {
  const end = addDays(aim.start, AIM_DAYS - 1), mine = state.tasks.filter((t) => t.goalId === aim.id || (!t.goalId && fitsAim(t.title, aim.title)));
  let done = 0, min = 0;
  for (const t of mine) for (const k of Object.keys(t.done)) if (k.slice(0, 10) >= aim.start && k.slice(0, 10) <= end) { done++; min += t.dur; }
  let next = null;
  for (let i = 0; i < 8 && !next; i++) { const d = addDays(today, i); const o = occurrences({ ...state, tasks: mine }, d).find((x) => !x.done && (i || x.time === null || dayMin(x.time, state.settings) > -1)); if (o) next = { date: d, time: o.time, title: o.task.title }; }
  const left = Math.round((new Date(`${end}T12:00`) - new Date(`${today}T12:00`)) / 864e5) + 1;
  return { done, min, target: aim.target, end, left: Math.max(0, left), over: left <= 0, next };
}

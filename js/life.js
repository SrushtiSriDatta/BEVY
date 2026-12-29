/* Turns a life told in plain words into a day. Plain rules, on this device: nothing written here is sent anywhere.
   It keeps the person's own words, marks every time it had to guess, and hands back what it was not sure about. */
import { ALL_DAYS, addDays, dayMin, dayShape, guessCat, isTrip, occurrences, toMin, toTime, DAY_NAMES } from './logic.js';

const WEEK = [1, 2, 3, 4, 5], END = [6, 0];
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const NW = NUM.slice(1).join('|');
const DAY = '(?:mon|tues?|wednes|thurs?|fri|satur|sun)days?|mon|tue|wed|thu|fri|sat|sun';
const AP = '([ap])(?:\\.\\s?m\\b\\.?|\\s?m\\b)', PART = 'morning|afternoon|evening|night';
const T = `(?:(${PART})\\s+(?:at\\s+|around\\s+|by\\s+)?)?(\\d{1,2})(?:[:.](\\d{2}))?\\s*(?:${AP}|o'?clock)?(?:\\s*(?:in the|at)?\\s*\\b(${PART})\\b)?`;

/** What things usually are: [words, minutes, likely start, area]. Only used where the person gave no time. */
const ACTS = [
  [/^(drop|pick)\b/i, 30, null, 'personal'],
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
const VERBS = /^(learn|study|practi[cs]e|improve|master|cover|complete|finish|revise|build|make|create|write|read|watch|play|do|go|get|take|spend|call|meet|visit|buy|bring|clean|cook|wash|help|start|work|apply|prepare|solve|save|lose|gain|run|walk|exercise|sleep|eat|edit|record|post|join|crack|pass|become|attend|give|upskill|up-skill|travel|pray|rest|relax|drink|stop|quit|launch|publish|grow|keep|stay|be)\b/i;
const LISTED = /^(learn|study|practi[cs]e|improve|master|cover|complete|finish|revise|read|watch|play|spend|call|meet|visit|help|buy|bring)\b|\btime with\b/i;
const LEARN = /^(learn|study|practi[cs]e|improve|master|cover|complete|finish|revise)\b/i;

/* ---------- travel ----------
   "Leave to work at 7:30, work 9 to 6, home at 7" is one job with a way there and a way back, not three things to do. */
const PLACE = '(work|office|college|university|uni|school|class(?:es)?|campus|shift|job|duty)', HOUSE = '(?:home|house|hostel|room|flat|pg|dorm)';
const SAY = "(?:(?:i|i'll|i'm|we|to|then|have to|need to|usually|will|must|should|by|my|finally|again|directly|also)\\s+)*", THE = '(?:the\\s+|my\\s+)?', RIDE = '(bus|train|metro|cab|car|bike|auto|scooter|van|tram|shuttle)';
const say = (s) => new RegExp(`^${SAY}(?:${s})$`, 'i');
const OUT = say(`(?:leave|leaving|left|head|heading|set off|depart|move|get out|go out)(?:\\s+out)?(?:\\s+(?:from\\s+)?${THE}${HOUSE})?\\s+(?:for|to|towards)\\s+${THE}${PLACE}|(?:start|starting|leave|leaving|left|set off|get out|go out)(?:\\s+(?:from|of))?\\s+${THE}${HOUSE}(?:\\s+(?:for|to)\\s+${THE}${PLACE})?|start(?:ing)?\\s+for\\s+${THE}${PLACE}`);
const OFF = say(`(?:leave|leaving|left|finish|finishing|get off|get out of|get out from|start from|done with|log off|log out)(?:\\s+from)?\\s+${THE}${PLACE}|${THE}${PLACE}\\s+(?:gets over|is over|ends|finishes|is done|gets done)`);
const ARRIVE = say(`(?:reach|reaching|arrive|arriving|get to|be at|be in)(?:\\s+(?:at|in|to))?\\s+${THE}${PLACE}`);
const HOME = say(`(?:am\\s+|be\\s+|get\\s+|come\\s+|coming\\s+|reach\\s+|return\\s+|go\\s+)?back(?:\\s+(?:to|at|in))?(?:\\s+${THE}${HOUSE})?|(?:reach|reaching|come|coming|get|getting|return|returning|arrive|go|going|be)(?:\\s+back)?(?:\\s+(?:to|at))?\\s+${THE}${HOUSE}(?:\\s+from\\s+.*)?|${THE}${HOUSE}`);
const TAKE = say(`(?:(?:take|catch|board|get on|get)\\s+)?(?:the\\s+|a\\s+|my\\s+)?(?:college\\s+|office\\s+|company\\s+|school\\s+)?${RIDE}`), LEAVE = say('leave|leaving|start');
const ERRAND = new RegExp(`^${SAY}(?:leave|leaving|go out of)\\s+(?:from\\s+)?${THE}${HOUSE}\\s+to\\s+(?!${THE}${PLACE}$)(.+)$`, 'i');
const FAR = new RegExp(`\\b(?:travel\\w*|commut\\w*|drive|journey|ride|away)\\b|\\btakes?\\b.*\\b(?:reach|there|${PLACE})\\b|\\bto (?:reach|get to)\\b.*\\b${PLACE}\\b`, 'i');
const placeName = (p) => (/office|work|shift|job|duty/i.test(p) ? 'Work' : p[0].toUpperCase() + p.slice(1).toLowerCase());
const HOMEWARD = 'Travel home', toward = (title) => (/^(work|office|college|university|uni|school|class(es)?|campus)$/i.test(title) ? `Travel to ${title.toLowerCase()}` : `Travel to ${title.replace(/^[A-Z](?=[a-z])/, (x) => x.toLowerCase())}`).slice(0, 120);
const homeward = (title) => (/^travel by /i.test(title) ? title.replace(/^travel/i, HOMEWARD) : HOMEWARD);
export const TRIP_MAX = 240;
/** Ties leaving, arriving and coming home to the place between them. */
function settleTrips(r, home) {
  const meet = (a, b) => !a || !b || a.some((d) => b.includes(d)), away = (e) => r.items.filter((x) => x.away && !x.trip && meet(x.days, e.days));
  const near = (a, b) => { const m = (((b - a) % 1440) + 1440) % 1440; return m < 5 ? 1440 : m; }; // minutes from a to b, also past midnight
  const trip = (way, x, start, dur, guess, days = x.days) => r.items.push({ title: way === 'to' ? toward(x.title) : HOMEWARD, start, dur, long: true, days, hint: null, said: false, area: 'personal', trip: true, way, guess, away: false });
  const legs = r.legs.filter((e, i, xs) => xs.findIndex((o) => o.kind === e.kind && o.at === e.at && String(o.days) === String(e.days)) === i);
  for (const e of legs.filter((x) => x.kind === 'out')) {
    let x = away(e).filter((y) => y.start !== null && near(e.at, y.start) <= TRIP_MAX).sort((a, b) => near(e.at, a.start) - near(e.at, b.start))[0], guess = false;
    if (!x) {
      x = away(e).find((y) => y.start === null);
      if (!x && !e.place) { if (!away(e).length) r.unsure.push('Leave home'); continue; }
      if (!x) { if (away(e).some((y) => y.start !== null && near(y.start, e.at) <= y.dur)) continue; x = { title: placeName(e.place), dur: act(e.place)?.[1] || 480, long: false, days: e.days, hint: null, said: false, area: act(e.place)?.[3] || 'work', trip: false, away: true }; r.items.push(x); }
      x.start = e.at + 45; x.guess = guess = true;
    }
    e.min = near(e.at, x.start); trip('to', x, e.at, e.min, guess);
  }
  for (const e of legs.filter((x) => x.kind === 'off')) { const x = away(e).filter((y) => y.start !== null && near(y.start, e.at) <= 720).at(-1); if (x) { x.dur = near(x.start, e.at); x.long = true; } }
  for (const e of legs.filter((x) => x.kind === 'home')) {
    const x = away(e).filter((y) => y.start !== null && near(y.start, e.at) <= 960).sort((a, b) => near(a.start, e.at) - near(b.start, e.at))[0]; if (!x) continue;
    const out = r.items.find((y) => y.way === 'to' && meet(y.days, x.days)), told = r.items.find((y) => y.trip && !y.way && y.long && meet(y.days, x.days)), known = out?.dur || told?.dur || 0;
    if (!x.long && near(x.start, e.at) <= 840) { x.dur = Math.min(720, Math.max(15, near(x.start, e.at) - known)); x.long = true; if (known) trip('home', x, x.start + x.dur, known, !!out?.guess); continue; }
    const end = x.start + x.dur; if (r.items.some((y) => !y.trip && y !== x && y.start !== null && meet(y.days, x.days) && near(end, y.start) < near(end, e.at))) continue; // somewhere else on the way
    if (near(end, e.at) <= TRIP_MAX) trip('home', x, end, near(end, e.at), false);
  }
  // Said one way only: the other way most likely takes as long.
  if (r.items.some((x) => x.trip && !x.way)) return;
  for (const t of r.items.filter((x) => x.way && !x.guess)) {
    if (r.items.some((x) => x.way && x !== t && x.way !== t.way && meet(x.days, t.days))) continue;
    const xs = away(t).filter((x) => x.start !== null).sort((a, b) => a.start - b.start); if (!xs.length) continue;
    if (t.way === 'to') { const x = xs.at(-1); trip('home', x, x.start + x.dur, t.dur, true, t.days); } else if (xs[0].start - t.dur > (r.wake ?? 270)) trip('to', xs[0], xs[0].start - t.dur, t.dur, true, t.days);
  }
}

function tokens(text) {
  const list = [], put = (x) => ` ⟦${list.push(x) - 1}⟧ `;
  let s = ` ${text} `.replace(/\s*\n\s*/g, ' ; ').replace(/[’‘]/g, "'").replace(/\b([ap])\.\s?m\.(?=\s+[A-Z]|\s*$)/g, '$1m.').replace(/\b(?:things?|stuff|chores|activities|(?:house ?hold |house )?works?)\s+(?:is\s+|are\s+)?like\s+/gi, ', ').replace(/[–—]/g, '-').replace(/\s*\betc\b\.?|\b(and so on|and something like that|something like that|or something|or whatever|whatever|vagaira|you know|वगैरह)\b|वगैरह/gi, ' ');
  const n = (w) => String(NUM.indexOf(w.toLowerCase()));
  s = s.replace(new RegExp(`\\b(${NW})[\\s-]+(thirty|fifteen|forty[\\s-]?five)\\b`, 'gi'), (m, w, x) => `${n(w)}:${/^t/i.test(x) ? 30 : /^fi/i.test(x) ? 15 : 45}`)
    .replace(/\b((?:wake|woke|get|got)(?:\s+up)?|sleep|up)\s+(?=\d{1,2}(?:[:.]\d\d)?\s*(?:[ap]\.?m\b|[,.;]|$))/gi, '$1 at ');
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
  const flat = s.replace(/\b(?:go(?:ing)?|travel(?:l?ing)?|commut\w*|come|coming)\s+(?:from|by|in|on|through|via)\s+(?:the\s+|a\s+)?(bus|train|metro|cab|car|bike|auto)\b(?:\s*(?:,|or|and|\/)+\s*(?:bus|train|metro|cab|car|bike|auto)\b)*/gi, (m, v) => `, travel by ${v.toLowerCase()} ,`)
    .replace(/⟧\s+(?=(?:work|college|class(?:es)?|office|school)\s+⟦)/gi, '⟧ , ');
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

const FILL = /^(?:it takes(?: me)?|and|then|also|so|but|like|well|okay|ok|um+|uh+|yeah|he|she|they|we|i|i'll|i'm|my|his|her|the|a|an|some|again|usually|normally|mostly|generally|sometimes|always|maybe|first|next|later|finally|have|has|had|having|need|needs|needed|want|wants|got|gotta|must|should|will|would|can|try|trying|love|loves|to|be|able|go|goes|going|for|do|does|doing|attend|start|begin|continue|with|in|on|at|from|by|of|this|month|year|week)\s+/i;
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
  const r = { items: [], legs: [], wake: null, bed: null, unsure: [], drop: [], changing: /\b(no (fixed|set) (time|routine|schedule)|(keeps?|always) chang\w*|different every ?day|every ?day is different|it depends|whenever i|not fixed)\b/i.test(text), same: /\b(same|no difference|nothing (changes|different))\b/i.test(text) };
  const CHANGING = /\b(chang\w*|no (fixed|set)|different every|depends|whenever)\b/i;
  let ctx = null, at = null, prev = null;
  const cs = clauses(text);
  for (const c of cs) { // waking and sleeping first, because every other time depends on them
    if (/\b(wake|woke|waking|get up|getting up|got up|rise)\b|^(?:i'm |i am |am )?up$/i.test(c.words) && c.tok.from && r.wake === null) { r.wake = moment({ ...c.tok.from, ap: c.tok.from.ap || (c.tok.from.h === 12 ? 'p' : 'a') }, 0) % 1440; c.used = true; }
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
    const errand = w.match(ERRAND); if (errand) c.words = errand.at(-1);
    if (/^(?:drive|walk|ride|bus|train|metro|cab|auto|bike)\s+(?:back|home|back home)$/i.test(tidy(w)) && !k.from) continue; // the way home is worked out below
    const leg = (kind, place) => { const m = moment(k.from, at); r.legs.push({ kind, at: m, days, place }); if (m - at < 720) at = m; return m; };
    if (k.from && !k.to) {
      const been = r.items.some((x) => x.away && String(x.days) === String(days)), out = w.match(OUT), there = w.match(ARRIVE), off = w.match(OFF);
      if (out) { leg('out', out.slice(1).find(Boolean)); continue; }
      if (off) { leg('off'); continue; }
      if (LEAVE.test(w)) { leg(been ? 'off' : 'out'); continue; }
      if (TAKE.test(w) && !k.dur) { leg(been ? 'off' : 'out'); continue; }
      if (there) {
        const m = leg('there'), title = placeName(there[1]), x = r.items.find((y) => y.away && y.start === null && String(y.days) === String(days));
        if (x) { x.start = m; prev = x; } else { prev = { title, start: m, dur: act(there[1])?.[1] || 480, long: false, days, hint: null, said: false, area: act(there[1])?.[3] || 'work', trip: false, away: true, there: true }; r.items.push(prev); }
        continue;
      }
      if (HOME.test(w)) { const last = prev; if (last && !last.away && last.start !== null && !last.long) { const m = moment(k.from, at); if (m > last.start && m - last.start <= 720) last.dur = m - last.start; } leg('home'); continue; }
    }
    if (k.dur && !k.from && !k.to && FAR.test(w) && !/\b(cook|learn|study)\w*\b/i.test(w)) {
      const by = w.match(new RegExp(`\\b${RIDE}\\b`, 'i')); prev = { title: by ? `Travel by ${by[1].toLowerCase()}` : 'Travel', start: null, dur: k.dur, long: true, days, hint: null, said: false, area: 'personal', trip: true, away: false };
      if (!r.items.some((x) => x.trip && String(x.days) === String(days))) r.items.push(prev); continue;
    }
    if (/^(?:after|before|when|once|while|because|since|if)\b|\b(com(e|es|ing)|get(ting)?|got|reach\w*|return\w*)\s+(back|home|from|to home)\b/i.test(w)) {
      if (k.from) { // "home by 5" also says when the thing before it ended
        const m = moment(k.from, at);
        if (HOME.test(w.replace(/^(?:after|when|once)\s+/i, ''))) r.legs.push({ kind: 'home', at: m, days });
        else if (prev && prev.start !== null && !prev.long && m > prev.start && m - prev.start <= 720) prev.dur = m - prev.start;
        at = m;
      }
      const rest = w.replace(/^(?:after|before|when|once|while)\s+(?:(?:coming|getting|returning|reaching)\s+)?(?:back\s+)?(?:home\s+)?(?:from\s+)?(?:the\s+|my\s+|a\s+)?(?:college|university|school|class(?:es)?|office|work|home|lunch|dinner|breakfast|gym|shift|job|that|this)\b\s*/i, '');
      if (rest === w || !rest.trim()) continue;
      c.words = rest;
    }
    if (/\b(student|professional|years old|my name|i'm an?|i am|he's|she's|is an?|are an?|feel\w*|tired|stress\w*|busy|hard|manage)\b/i.test(c.words) && !k.from && !k.dur) { continue; }
    let title = tidy(c.words); if (!title || /^(home|back|house|day|routine|time|same|same as.*|the same.*|normal|regular|stuff|things?|work like|that|this|it|up|everything|do|go|have|need|like|want|be|to)$/i.test(title)) continue;
    title = title.replace(/\s+(?:is|are|starts?|begins?|timings?(?: is| are)?|hours? (?:is|are))$/i, '');
    title = title.replace(/^(wash|cook|clean)$/i, (m) => ({ wash: 'Washing', cook: 'Cooking', clean: 'Cleaning' })[m.toLowerCase()]);
    const a = act(title), bare = !k.from && !k.to && !k.dur;
    if (prev && bare && !VERBS.test(title) && words(title) <= 3 && LISTED.test(prev.title) && String(days) === String(prev.days) && (!a || a[3] === 'skill' || /time with/i.test(prev.title)) && prev.title.length + title.length < 100) { prev.title += `, ${title.replace(/^[A-Z](?=[a-z]+( |$))/, (x) => (LEARN.test(prev.title) ? x : x.toLowerCase()))}`; continue; }
    if (words(title) > 9 && bare) { r.unsure.push(title); continue; }
    if (prev?.there && AWAY.test(title) && (k.to || k.dur)) { // "reach office at 9:15, work till 6:30"
      if (k.from) prev.start = moment(k.from, prev.start);
      prev.title = title; prev.dur = k.to ? Math.min(720, moment(k.to, prev.start + 5) - prev.start) : k.dur; prev.long = true; delete prev.there; at = prev.start + prev.dur; continue;
    }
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
    prev = { title, start, dur, long, days, hint: partOf(w) ?? a?.[2] ?? null, said: partOf(w) !== null, area: a?.[3] || null, trip: /^travel\b|\bcommut/i.test(title), away: AWAY.test(title) && !/^(drop|pick)\b/i.test(title) };
    r.items.push(prev);
  }
  settleTrips(r, home);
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
  const add = (x, at, guess) => { const b = { id: null, title: x.title, cat: settings.areas?.length ? guessCatOr(x, settings) : x.area || guessCat(x.title), times: at === null ? [] : [toTime(at)], dur: x.dur, days: [...x.days], at, guess, ...(x.way ? { trip: x.way } : {}) }; blocks.push(b); return b; };
  /** Earliest open place from `from`; five minutes to breathe on both sides. */
  const room = (from, x) => { for (let s = Math.ceil(from / 15) * 15; s + x.dur <= bed;) { const c = clash(s, s + x.dur, x.days); if (!c) return s; s = Math.ceil((c.at + c.dur) / 15) * 15; } return null; };
  const inDay = (m) => (m < wake ? m + 1440 : m);
  const real = items.filter((x) => x.days.length);
  real.forEach((x) => { if (x.start !== null) { const s = inDay(x.start % 1440); if (x.way && x.guess && clash(s, s + x.dur, x.days)) return; x.block = add(x, s, !!x.guess); } });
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
    const to = real.filter((y) => y.away && y.block?.at != null && y.days.some((d) => x.days.includes(d))).sort((a, b) => b.days.length - a.days.length || b.dur - a.dur)[0];
    if (!to) { add(x, room(wake + 30, x), true); return; }
    // Both ways, unless something the person placed themselves is already there. Things BEVY only guessed move over.
    x.title = x.title.replace(/\s+(?:to|for|from|each way|both ways|one way)\b.*$/i, ''); const plain = /^travel$/i.test(x.title), s = to.block.at - x.dur, e = to.block.at + to.dur, trip = { ...x, days: to.days };
    for (const [at, way] of [[s, 'to'], [e, 'home']]) {
      for (const b of blocks.filter((b) => b.guess && b.at !== null && b.at < at + x.dur && b.at + b.dur > at && b.days.some((d) => trip.days.includes(d)))) { const old = b.at; b.at = null; const n = room(way === 'to' ? wake + 15 : at + x.dur, b); b.at = n ?? null; b.times = n === null ? [] : [toTime(n)]; if (n === null && old) b.guess = false; }
      if (at >= wake && at + x.dur <= bed && !clash(at, at + x.dur, trip.days)) add({ ...trip, area: 'personal', way, title: way === 'home' ? homeward(x.title) : plain ? toward(to.title) : x.title }, at, !x.long);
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

/** Someone who is away for hours but never said how they get there: the block to ask about. */
export const travelAsk = (blocks, days) => blocks.find((b) => b.trip === undefined && b.times.length === 1 && b.dur >= 120 && AWAY.test(b.title) && !/\bhome\b/i.test(b.title) && b.days.some((d) => days.includes(d)) && !blocks.some((t) => isTrip(t) && t.days.some((d) => b.days.includes(d)))) || null;
/** Puts the way there before a block and the way home after it. Things BEVY only guessed make room. Null when it would start before waking up. */
export function giveTravel(blocks, block, min, settings) {
  const { wake, bed } = dayShape(settings), start = dayMin(block.times[0], settings), end = start + block.dur; if (start - min < wake) return null;
  const at = (b) => dayMin(b.times[0], settings), meet = (a, b) => a.days.some((d) => b.days.includes(d));
  const trip = (way, s) => ({ id: null, title: way === 'to' ? toward(block.title) : HOMEWARD, cat: 'personal', times: [toTime(s)], dur: min, days: [...block.days], trip: way });
  const out = [...blocks, trip('to', start - min), trip('home', end)];
  // From the first clash on, everything BEVY guessed moves down in the same order.
  const loose = (b) => b.guess && !isTrip(b) && b.times.length === 1;
  for (const t of out.slice(-2)) {
    if (!out.some((b) => loose(b) && meet(b, t) && at(b) < at(t) + min && at(b) + b.dur > at(t))) continue;
    const move = out.filter((b) => loose(b) && meet(b, t) && at(b) + b.dur > at(t)).sort((a, b) => at(a) - at(b)), fixed = out.filter((b) => b.times.length === 1 && !move.includes(b));
    for (const b of move) {
      const near = fixed.filter((o) => meet(o, b)); let s = Math.max(at(b), at(t) + min), hit;
      while ((hit = near.find((o) => at(o) < s + b.dur && at(o) + o.dur > s))) s = at(hit) + hit.dur;
      const next = { ...b, times: s + b.dur <= bed ? [toTime(s)] : [] }; out[out.indexOf(b)] = next; if (next.times.length) fixed.push(next);
    }
  }
  return out;
}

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

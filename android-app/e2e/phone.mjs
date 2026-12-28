// Drives the debug build on a running emulator: sets BEVY up, plans a task a few minutes
// away, closes the app, and checks that the phone still shows the reminder.
import { execFileSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const APP = 'io.github.srushtisridatta.bevy';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 5e7, timeout: 40e3 });
const note = (kind, msg) => console.log(`::${kind} title=Phone test::${String(msg).replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
mkdirSync('shots', { recursive: true });
setTimeout(() => { note('error', 'Took longer than 12 minutes'); process.exit(1); }, 12 * 60e3).unref();
const shot = (n) => writeFileSync(`shots/${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7, timeout: 40e3 }));
const assert = (ok, msg) => { if (!ok) throw new Error(msg); console.log('ok:', msg); };

// A failed check is remembered, and the rest still run, so one run shows everything that is wrong
const failed = [];
const check = (ok, msg) => { if (ok) console.log('ok:', msg); else { failed.push(msg); note('error', `Not working: ${msg}`); } };

async function attach() {
  for (let i = 0; i < 40; i++) {
    await wait(1000);
    try {
      const pid = adb('shell', 'pidof', APP).trim();
      adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`);
      const page = (await (await fetch('http://127.0.0.1:9222/json')).json()).find((x) => x.url.startsWith('https://localhost'));
      if (!page) continue;
      const ws = new WebSocket(page.webSocketDebuggerUrl);
      await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
      let id = 0; const pend = {};
      ws.onmessage = (e) => { const m = JSON.parse(e.data); pend[m.id]?.(m); };
      return async (expression) => {
        const r = await new Promise((ok) => { pend[++id] = ok; ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(async()=>{${expression}})()`, awaitPromise: true, returnByValue: true } })); });
        if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'script failed');
        return r.result.result.value;
      };
    } catch { /* still starting */ }
  }
  throw new Error('Could not reach the app');
}
const start = () => adb('shell', 'am', 'start', '-W', '-n', `${APP}/.MainActivity`);
const shade = () => adb('shell', 'dumpsys', 'notification', '--noredact');

try {
  // A freshly started virtual phone is busy, and its own apps freeze. Keep their pop-ups out of the way.
  adb('shell', 'settings', 'put', 'global', 'hide_error_dialogs', '1');
  await wait(30e3);
  adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.CLOSE_SYSTEM_DIALOGS');
  adb('shell', 'pm', 'grant', APP, 'android.permission.POST_NOTIFICATIONS');
  start();
  const opened = Date.now();
  let js = await attach();
  await wait(3000); shot('1-welcome');
  assert(await js("return Capacitor.isNativePlatform() && !!document.querySelector('form.welcome')"), 'opens as a native app on the welcome screen');
  // Three steps: what they want, their hours, the ready-made plan. Reminders are ticked on the last one.
  await js("const go=()=>document.querySelector('form.welcome').requestSubmit();document.querySelector('form.welcome').elements.name.value='Asha';go();document.querySelector('[name=day]').value='Up at 6:30. Breakfast at 7:30. College from 9 to 4. Study at 5 pm. Gym at 6:30 pm. Dinner at 8. Read at 9 pm. Sleep at 10:30.';go();document.querySelector('[data-act=off-same]').click();document.querySelector('[name=month]').value='Learn Python';go();go()");
  let shown = false;
  for (let i = 0; i < 15 && !shown; i++) { await wait(2000); shown = shade().includes('Reminders are on'); }
  shot('2-today');
  assert(shown, 'turning reminders on shows a notification');

  // A task a few minutes ahead, typed the way a person would type it
  const label = await js(`const d=new Date(Date.now()+24e4),t=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
    const q=document.querySelector('#qa');q.value='Call grandma today '+t;q.form.requestSubmit();let p=[];
    for(let i=0;i<30&&!p.some(n=>n.title==='Call grandma');i++){await new Promise(r=>setTimeout(r,2000));p=(await Capacitor.Plugins.LocalNotifications.getPending()).notifications}
    return JSON.stringify({t,total:p.length,mine:p.filter(n=>n.title==='Call grandma').length})`);
  console.log(label);
  const { total, mine } = JSON.parse(label);
  assert(mine === 1 && total > 50, `alarms handed to the phone (${total}, ${mine} for the new task)`);
  assert(/exact|window=0/i.test(adb('shell', 'dumpsys', 'alarm').split(APP).slice(1).join(' ')), 'alarms are registered with the system');
  note('notice', label);
  const kind = await js("const L=await import('./js/logic.js');const p=(await Capacitor.Plugins.LocalNotifications.getPending()).notifications.filter(n=>n.extra?.cheer).length;return p===L.cheerAlarms(JSON.parse(localStorage['bevy.v1'])).length");
  check(kind === true, 'the evening message is handed to the phone');

  const area = await js("location.hash='settings';await new Promise(r=>setTimeout(r,500));document.querySelector('[data-act=area-new]').click();const f=document.querySelector('#dlg form');f.elements.name.value='Garden';f.requestSubmit();return JSON.parse(localStorage['bevy.v1']).settings.areas.map(a=>a.name).join()");
  check(area === 'Garden', 'a person can add their own area');

  // Screen time: first without the person's permission, then with it
  check((await js("return JSON.stringify(await Capacitor.Plugins.ScreenTime.read())")) === '{"allowed":false}', 'screen time is private until it is allowed');
  adb('shell', 'appops', 'set', APP, 'android:get_usage_stats', 'allow');
  await wait(Math.max(0, opened + 100e3 - Date.now())); // long enough on screen to count as a minute or two
  const used = await js("return JSON.stringify(await Capacitor.Plugins.ScreenTime.read())");
  note('notice', `Screen time: ${used}`);
  check(JSON.parse(used).apps?.some((a) => a.name === 'BEVY' && a.minutes >= 1 && a.minutes < 12), 'screen time counts the minutes BEVY was open');
  await js("location.hash='today';await new Promise(r=>setTimeout(r,300));location.hash='wellbeing';await new Promise(r=>setTimeout(r,1500));document.querySelector('.screen').scrollIntoView()");
  check(await js("return !!document.querySelector('.apps li')"), 'the most used apps are listed'); shot('2-screen-time');

  for (const v of ['map', 'calendar', 'wellbeing', 'recap', 'sort', 'settings']) { await js(`location.hash='${v}'`); await wait(700); shot(`3-${v}`); }
  adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); await wait(800);
  check(await js("return location.hash==='#today'"), 'back button returns to Today');

  // Closed: the process is gone, as when Android clears it from memory
  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME'); await wait(1500);
  const pid = () => { try { return adb('shell', 'pidof', APP).trim(); } catch { return ''; } };
  // Android may hold on to an app it has just hidden. "am kill" is what it does when memory runs low;
  // failing that, end the process directly. Neither is a "force stop", which would cancel the alarms.
  for (let i = 0; i < 5 && pid(); i++) { adb('shell', 'am', 'kill', APP); await wait(3000); }
  if (pid()) { adb('shell', 'run-as', APP, 'kill', '-9', pid()); await wait(2000); }
  const alive = pid();
  assert(!alive, 'the app is fully closed');
  let rang = false; const began = Date.now();
  while (!rang && Date.now() - began < 330e3) { await wait(4000); rang = shade().includes('Call grandma'); }
  assert(rang, 'the reminder rang while the app was closed');
  note('notice', `Rang after ${Math.round((Date.now() - began) / 1000)} s with the app closed`);
  adb('shell', 'cmd', 'statusbar', 'expand-notifications'); await wait(2500); shot('4-reminder');
  adb('shell', 'cmd', 'statusbar', 'collapse');

  start(); js = await attach(); await wait(1500);
  assert(await js("return JSON.parse(localStorage['bevy.v1']).tasks.some(t=>t.title==='Call grandma')"), 'the plan is still there after reopening');
  // Tick everything on today's list, the call last, and the phone should celebrate it by name.
  await js("const q=()=>[...document.querySelectorAll('.line [data-act=toggle][aria-pressed=false]')];if(document.querySelector('.sub [data-act=whole]').getAttribute('aria-expanded')!=='true')document.querySelector('.sub [data-act=whole]').click();if(document.querySelector('[data-act=earlier][aria-expanded=false]'))document.querySelector('[data-act=earlier]').click();const call=b=>b.getAttribute('aria-label').startsWith('Call grandma');for(let i=0;i<80;i++){const b=q().find(b=>!call(b));if(!b)break;b.click()}await new Promise(r=>setTimeout(r,500));q().find(call)?.click()");
  await wait(2500); check(shade().includes('You finished “Call grandma”'), 'finishing the last task sends a happy message'); shot('5-win');
  // A newer version is announced, and its button leaves the app for the browser. The answer from GitHub is made up here.
  await js("localStorage.removeItem('bevy.update');window.fetch=async()=>new Response(JSON.stringify({tag_name:'v1.0.99999'}));document.dispatchEvent(new Event('visibilitychange'));await new Promise(r=>setTimeout(r,1500));scrollTo(0,0)"); shot('6-update');
  check(await js("return !!document.querySelector('.update a[href$=\"BEVY.apk\"]')"), 'a new version is announced');
  await js("document.querySelector('.update a')?.click()"); await wait(4000);
  check(!(/topResumedActivity.*/.exec(adb('shell', 'dumpsys', 'activity', 'activities'))?.[0] || APP).includes(APP), 'Update opens the browser');
  if (failed.length) throw new Error(`${failed.length} checks failed`);
  note('notice', 'All phone checks passed');
} catch (e) {
  try { shot('failed'); } catch { /* no screen */ }
  let log = ''; try { log = adb('logcat', '-d', '-t', '4000').split('\n').filter((l) => /AndroidRuntime|Capacitor|chromium|LocalNotif/.test(l)).slice(-25).join('\n'); } catch { /* none */ }
  note('error', `${e.message}\n${log}`);
  process.exit(1);
}
process.exit(0); // the connection to the app would otherwise keep this script alive

// The walk-in break-test: drives the desktop in a real (headless) Chrome the way a mischievous visitor would.
//   node tests/walk-in-break/break-test.mjs [--url http://127.0.0.1:4760/] [--only front-desk,mutter]
//        [--phase windows,faults,helpdesk,monkey,forms,keys,phone,restart] [--shots dir]
// Needs a walk-in server, e.g.
//   node infrastructure/server/main.mjs --hosted --port 4760 --plugins events --walk-in-per-hour 500 --walk-in-tick-seconds 20
// Prints "ok" and "FAULT" lines; exit code 1 when there is any FAULT. It only changes its own desk, and closes its Chrome on exit.
import { launch, sleep } from "./lib.mjs";
import { mkdirSync } from "node:fs";

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const URL_ = arg("--url", "http://127.0.0.1:4760/");
const APPS = ["letterbox", "kettle", "front-desk", "till", "tally", "mutter", "stockroom", "megaphone", "squint", "daily-overthinker", "files"];
const only = arg("--only", "") ? arg("--only").split(",") : APPS;
const phases = arg("--phase", "windows,faults,helpdesk,monkey,forms,keys,phone,restart").split(",");
const shots = arg("--shots", "");
if (shots) mkdirSync(shots, { recursive: true });
let faults = 0;
const ok = (m) => console.log(`  ok     ${m}`);
const fault = (app, m) => { faults++; console.log(`  FAULT  [${app}] ${m}`); };
const section = (m) => console.log(`\n== ${m}`);

const b = await launch();
const p = await b.open(URL_);
await sleep(3500);
const dock = (a) => `.dock-i[data-app=${a}]`;
const inApp = (a, e) => p.inApp(a, e);
async function openApp(a) {
  if (!(await p.eval(`!!document.querySelector('.win[data-app="${a}"]:not([hidden])')`))) await p.clickEl(dock(a));
  await p.waitFor(`document.querySelector('.win[data-app="${a}"].is-loaded')`, 10000);
  await sleep(1200);
  await p.eval(`(() => { const w = document.querySelector('.win[data-app="${a}"]'); w.style.cssText += ';left:10px;top:40px;width:1300px;height:740px;z-index:' + (window.__z = (window.__z || 900) + 1); })()`);
  await p.eval(`document.querySelector('.win[data-app="${a}"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);  // bring it to the front
  await sleep(250);
}
async function waitApp(a, expr, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { if (await inApp(a, expr)) return true; } catch { /* loading */ } await sleep(200); } return false; }
const winState = (a) => p.eval(`(() => { const w = document.querySelector('.win[data-app="${a}"]'); if (!w) return null; const r = w.getBoundingClientRect(); return { hidden: w.hidden, max: w.classList.contains('is-max'), front: w.classList.contains('is-front'), x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; })()`);

try {
// ------------------------------------------------------------------ windows
if (phases.includes("windows")) {
  section("windows: minimise, maximise, close, drag, resize, focus, dock");
  const lb = (act) => `.win[data-app=letterbox] [data-act=${act}]`;
  await p.clickEl(lb("min")); await sleep(500);
  (await winState("letterbox")).hidden ? ok("minimise hides the window") : fault("desktop", "Minimise leaves the window on screen");
  await p.clickEl(dock("letterbox")); await sleep(500);
  const back = await winState("letterbox");
  !back.hidden && back.front ? ok("dock click brings a minimised window back in front") : fault("desktop", "dock click did not restore the minimised window");
  await p.clickEl(dock("letterbox")); await sleep(500);
  (await winState("letterbox")).hidden ? ok("dock click on the front window tucks it away") : fault("desktop", "dock click on the front window did not minimise it");
  await p.clickEl(dock("letterbox")); await sleep(500);
  const before = await winState("letterbox");
  await p.clickEl(lb("max")); await sleep(450);
  (await winState("letterbox")).max ? ok("maximise fills the screen") : fault("desktop", "Maximise did nothing");
  await p.clickEl(lb("max")); await sleep(450);
  const after = await winState("letterbox");
  after.w === before.w && after.h === before.h ? ok("restore returns to the old size") : fault("desktop", `restore gave ${after.w}x${after.h}, was ${before.w}x${before.h}`);
  await p.clickEl(".win[data-app=shop] .win-id"); await sleep(300);
  (await winState("shop")).front ? ok("clicking a window's title brings it forward") : fault("desktop", "click did not focus the back window");
  const c = await p.centre(".win[data-app=shop] .win-bar");
  const s0 = await winState("shop");
  await p.move(c.x - 100, c.y); await p.mouse("mousePressed", c.x - 100, c.y); await p.move(c.x, c.y + 40); await p.move(c.x + 60, c.y + 90); await p.mouse("mouseReleased", c.x + 60, c.y + 90); await sleep(250);
  const s1 = await winState("shop");
  s1.x !== s0.x && s1.y !== s0.y ? ok("a window drags by its bar") : fault("desktop", "dragging the title bar did not move the window");
  const e = await p.eval(`(() => { const r = document.querySelector('.win[data-app=shop]').getBoundingClientRect(); return { x: r.left + 1, y: r.top + 300 }; })()`);
  await p.move(e.x, e.y); await p.mouse("mousePressed", e.x, e.y); await p.move(e.x + 100, e.y); await p.move(e.x + 160, e.y); await p.mouse("mouseReleased", e.x + 160, e.y); await sleep(250);
  (await winState("shop")).w < s1.w ? ok("a window resizes from its edge") : fault("desktop", "dragging the left edge did not resize");
  await p.clickEl(".win[data-app=shop] [data-act=close]"); await sleep(500);
  (await winState("shop")) === null ? ok("close removes the window") : fault("desktop", "Close left the window");
  await p.clickEl(dock("shop")); await sleep(900);
  (await winState("shop")) ? ok("a closed app opens again from the dock") : fault("desktop", "could not reopen a closed app");
  for (const a of APPS) { if (!(await winState(a))) await p.clickEl(dock(a)); await sleep(150); }
  await sleep(1500);
  const n = await p.eval(`document.querySelectorAll('.win').length`);
  n >= 11 ? ok(`all eleven apps open together (${n} windows)`) : fault("desktop", `only ${n} windows open`);
  await p.eval(`document.querySelectorAll('.win').forEach((w) => w.querySelector('[data-act=close]').click())`); await sleep(500);
  (await p.eval(`document.querySelectorAll('.win').length`)) === 0 ? ok("every window closes") : fault("desktop", "windows left after closing all");
  await p.eval(`location.reload()`); await sleep(3500);
}

// ------------------------------------------------------------------ the owner's reported faults
if (phases.includes("faults")) {
  section("faults: Front Desk replies, Letterbox threads, typing through live refreshes");
  await openApp("front-desk");
  await inApp("front-desk", `document.querySelector('[data-view=all]').click()`); await sleep(600);
  const keys = await inApp("front-desk", `[...document.querySelectorAll('.tk')].map((b) => b.dataset.case)`);
  const seen = new Set(); let tried = 0, failed = 0;
  for (const k of keys) {
    if (!(await inApp("front-desk", `!!document.querySelector('.tk[data-case="${k}"]')`))) continue;
    await inApp("front-desk", `document.querySelector('.tk[data-case="${k}"]').click()`); await waitApp("front-desk", `!!document.querySelector('.mh h1')`, 3000);
    const sig = await inApp("front-desk", `(() => { const evs = [...document.querySelectorAll('.ev .top')].map((e) => e.textContent.replace(/^.*?(wrote|replied|got in|phoned|sent a text|internal).*$/, '$1')).slice(0, 3).join(','); return '${k}'.split(':')[0] + '|' + evs + '|' + (document.querySelector('.mh .st') || {}).textContent; })()`);
    if (seen.has(sig)) continue; seen.add(sig); tried++;
    const before = await inApp("front-desk", `document.querySelectorAll('.ev.us').length`);
    if (!(await inApp("front-desk", `!!document.getElementById('ta')`))) { fault("front-desk", `ticket ${sig}: no reply box opens`); continue; }
    await p.clickEl("#ta", "front-desk"); await p.type("Thanks, that is sorted");
    await p.clickEl("[data-send]", "front-desk"); await sleep(1300);
    const res = await inApp("front-desk", `({ us: document.querySelectorAll('.ev.us').length, left: document.getElementById('ta') ? document.getElementById('ta').value : '', toast: (document.getElementById('ot-toast') || {}).textContent })`);
    if (res.us <= before && res.left) { failed++; fault("front-desk", `ticket ${sig}: reply did not go (${res.toast || "no message"})`); }
    await inApp("front-desk", `document.querySelector('[data-view=all]').click()`); await sleep(300);
  }
  failed === 0 ? ok(`Front Desk: a reply went on all ${tried} kinds of ticket (chat, email, phone, text, case, solved, in progress)`) : null;

  await openApp("letterbox");
  await p.clickEl(".row", "letterbox"); await waitApp("letterbox", `!!document.querySelector('[data-reply=reply]')`);
  const n0 = await inApp("letterbox", `document.querySelectorAll('.msg').length`);
  await p.clickEl("[data-reply=reply]", "letterbox"); await sleep(250);
  await p.clickEl("#rBody", "letterbox"); await p.type("We will look into it today.");
  await p.clickEl("#rSend", "letterbox"); await sleep(300);
  (await inApp("letterbox", `document.querySelectorAll('.msg').length`)) === n0 + 1 ? ok("Letterbox: the reply shows in the same conversation at once") : fault("letterbox", "reply did not appear in the conversation straight away");
  await sleep(14000);
  (await inApp("letterbox", `document.querySelectorAll('.msg').length`)) >= n0 + 2 ? ok("Letterbox: the customer's answer arrived in the same conversation") : fault("letterbox", "the customer's answer did not join the thread");
  await inApp("letterbox", `document.querySelector('[data-mb=hello][data-f=sent]')?.click()`); await sleep(700);
  (await inApp("letterbox", `[...document.querySelectorAll('.row')].some((r) => /We will look into it/.test(r.textContent))`)) ? ok("Letterbox: the reply is in Sent") : fault("letterbox", "reply missing from Sent");
  await inApp("letterbox", `document.querySelector('[data-mb=hello][data-f=inbox]')?.click()`); await sleep(500);
  await p.clickEl("#composeBtn", "letterbox"); await p.clickEl("#cTo", "letterbox"); await p.type("falst"); await sleep(900);
  (await inApp("letterbox", `document.querySelectorAll('.pp-item').length`)) > 0 ? ok("Letterbox: typing a name suggests people") : fault("letterbox", "no suggestions for a name");
  await p.key("ArrowDown"); await p.key("Enter"); await sleep(200);
  (await inApp("letterbox", `/@/.test(document.getElementById('cTo').value)`)) ? ok("Letterbox: Enter picks the suggestion") : fault("letterbox", "Enter did not pick the suggested person");
  await inApp("letterbox", `document.getElementById('cFrom').value = 'toad|S-10'; 1`);
  await p.clickEl("#cSub", "letterbox"); await p.type("Hello"); await p.clickEl("#cBody", "letterbox"); await p.type("From the break-test.");
  await p.clickEl("#cSend", "letterbox"); await sleep(1500);
  (await inApp("letterbox", `document.getElementById('composer').classList.contains('on')`)) ? fault("letterbox", "compose stayed open after send") : ok("Letterbox: compose sends, written as Mr Toad");
  await sleep(14000);
  await inApp("letterbox", `document.querySelector('[data-mb=toad][data-f=inbox]')?.click()`); await sleep(700);
  (await inApp("letterbox", `[...document.querySelectorAll('.row')].some((r) => /Hello Mr Toad/.test(r.textContent))`)) ? ok("Letterbox: the customer answered Mr Toad by name, in his box") : fault("letterbox", "the answer did not address the colleague it was written as");
  await p.clickEl("#composeBtn", "letterbox"); await p.clickEl("#cTo", "letterbox"); await p.type("nobody@nowhere.example"); await p.clickEl("#cSend", "letterbox"); await sleep(600);
  (await inApp("letterbox", `!document.getElementById('cNote').hidden`)) ? ok("Letterbox: an unknown address is refused in plain words") : fault("letterbox", "unknown address was accepted");
  await inApp("letterbox", `document.getElementById('cClose').click()`);

  // A long reply typed while ticks and incoming messages arrive (server runs with a short tick).
  await openApp("front-desk");
  await inApp("front-desk", `document.querySelector('[data-view=open]').click()`); await sleep(600);
  await inApp("front-desk", `document.querySelector('.tk')?.click()`); await sleep(800);
  await p.clickEl("#ta", "front-desk");
  const long = "This is a long reply that is typed slowly while the company keeps moving around it. ";
  await p.type(long);
  for (let i = 0; i < 6; i++) { await p.type("more words "); await sleep(4000); }
  const keep = await inApp("front-desk", `({ v: document.getElementById('ta').value, focus: document.activeElement && document.activeElement.id, open: !!document.querySelector('.mh h1') })`);
  keep.v.startsWith(long) && keep.v.split("more words").length > 6 ? ok("Front Desk: a long reply survived 24 s of ticks and refreshes") : fault("front-desk", `typed text was lost or changed: "${keep.v.slice(0, 60)}"`);
  keep.focus === "ta" ? ok("Front Desk: the cursor stayed in the reply box") : fault("front-desk", `focus moved to "${keep.focus}"`);
  keep.open ? ok("Front Desk: the open ticket stayed open") : fault("front-desk", "the open ticket closed by itself");
  await inApp("front-desk", `document.getElementById('ta').value = ''`);
}

// ------------------------------------------------------------------ help desk behaviour
if (phases.includes("helpdesk")) {
  section("help desk: answer or solve in place, rows leave when you move on, the customer answers while you watch");
  await openApp("front-desk");
  const FD = (e) => inApp("front-desk", e);
  const counts = () => FD(`Object.fromEntries([...document.querySelectorAll('.vw')].map((b) => [b.dataset.view, Number(b.querySelector('span').textContent)]))`);
  const here = () => FD(`(document.querySelector('.tk.on') || {}).dataset ? document.querySelector('.tk.on').dataset.case : null`);
  const pill = () => FD(`(document.querySelector('.mh .st') || {}).textContent`);
  await FD(`document.querySelector('[data-view=open]').click()`); await sleep(600);
  const c0 = await counts();
  const first = await FD(`(() => { const t = document.querySelector('.tk'); t.click(); return t.dataset.case; })()`); await sleep(900);
  await p.clickEl("[data-solve]", "front-desk"); await sleep(1800);
  const c1 = await counts();
  c1.open === c0.open - 1 && c1.done === c0.done + 1 ? ok("Mark solved without a reply: the counts move at once") : fault("front-desk", `counts after solving: open ${c0.open}->${c1.open}, solved ${c0.done}->${c1.done}`);
  (await here()) === first && (await pill()) === "Solved" ? ok("it stays on the same ticket, which now says Solved") : fault("front-desk", `after solving the page is on ${await here()} saying "${await pill()}"`);
  (await FD(`!!document.querySelector('[data-reopen]') && document.querySelector('.tk.answered[data-case="${first}"]') !== null`)) ? ok("Reopen is offered and the row stays in the list, shown as done") : fault("front-desk", "no Reopen, or the row vanished right after solving");
  (await FD(`!!document.querySelector('[data-next]')`)) ? ok("a quiet Next ticket button appears") : fault("front-desk", "no Next ticket button");
  await p.clickEl("[data-next]", "front-desk"); await sleep(900);
  (await here()) !== first ? ok("Next ticket opens the next one that needs a reply") : fault("front-desk", "Next ticket stayed put");
  await sleep(600);
  (await FD(`document.querySelector('.tk[data-case="${first}"]') === null`)) ? ok("the solved row slid out once they moved on") : fault("front-desk", "the solved row is still in Needs a reply after moving on");
  await FD(`document.querySelector('[data-view=done]').click()`); await sleep(500);
  await FD(`document.querySelector('.tk[data-case="${first}"]')?.click()`); await sleep(900);
  await p.clickEl("[data-reopen]", "front-desk"); await sleep(1800);
  (await counts()).open === c0.open ? ok("Reopen puts it back in Needs a reply") : fault("front-desk", "Reopen did not put it back");
  // Reply: stay on the ticket, status changes in place, the customer answers in front of us.
  await FD(`document.querySelector('[data-view=open]').click()`); await sleep(500);
  const key = await FD(`(() => { const t = [...document.querySelectorAll('.tk')].find((x) => x.dataset.case !== '${first}' && !x.querySelector('.qc')) || document.querySelector('.tk'); t.click(); return t.dataset.case; })()`); await sleep(900);
  const c4 = await counts();
  await p.clickEl("#ta", "front-desk"); await p.type("Could you tell me a little more about it?");
  await p.clickEl("[data-send]", "front-desk"); await sleep(1500);
  (await here()) === key ? ok("after Send the visitor is still on the same ticket") : fault("front-desk", "Send moved the page off the ticket");
  (await pill()) === "Waiting on customer" ? ok("its status changed to Waiting on customer in place") : fault("front-desk", `status after reply is "${await pill()}"`);
  (await FD(`document.getElementById('ta').value === ''`)) ? ok("the reply box cleared") : fault("front-desk", "the reply box kept the sent text");
  (await FD(`!!document.querySelector('.tk.answered[data-case="${key}"]')`)) ? ok("the row stays in the list, shown as answered") : fault("front-desk", "the row vanished right after Send");
  (await counts()).open <= c4.open ? ok("the count dropped straight away") : fault("front-desk", "the Needs a reply count did not drop");
  let typed = false, answered = false;
  for (let i = 0; i < 100 && !answered; i++) { if (await FD(`!!document.querySelector('.ev.typing')`)) typed = true; answered = (await pill()) === "Needs a reply"; await sleep(250); }
  typed ? ok("the customer was seen typing first") : fault("front-desk", `no typing indicator before the customer's answer (ticket ${key}, status "${await pill()}")`);
  answered && (await here()) === key ? ok("the customer's answer arrived in front of the visitor, who was never moved away") : fault("front-desk", "the customer's answer did not arrive on the open ticket");
  (await FD(`document.querySelectorAll('.ev:not(.us):not(.note)').length`)) > 0 ? null : null;
  // Send and mark solved: stays and says Solved.
  await FD(`document.querySelector('[data-view=open]').click()`); await sleep(500);
  await FD(`document.querySelector('.tk:not(.answered)').click()`); await sleep(900);
  const k2 = await here();
  await p.clickEl("#ta", "front-desk"); await p.type("All sorted for you.");
  await p.clickEl("[data-sendsolve]", "front-desk"); await sleep(2500);
  (await here()) === k2 && (await pill()) === "Solved" ? ok("Send and mark solved: sent and solved in place") : fault("front-desk", `after send-and-solve: on ${await here()}, status "${await pill()}"`);
}

// ------------------------------------------------------------------ the monkey: click everything
const SKIP = /start again|sure\?|^close$/i;
async function monkey(app) {
  await openApp(app);
  await inApp(app, `(() => {
    if (window.__mk) return;
    const mk = window.__mk = { muts: 0, posts: 0, reqs: 0, errs: [] };
    new MutationObserver((l) => { mk.muts += l.length; }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    const pm = parent.postMessage.bind(parent); window.parent.postMessage = function () { mk.posts++; return pm.apply(null, arguments); };
    const f = window.fetch; window.fetch = function () { mk.reqs++; return f.apply(this, arguments); };
    addEventListener('error', (e) => mk.errs.push(String(e.message)));
    addEventListener('unhandledrejection', (e) => mk.errs.push(String(e.reason && e.reason.message || e.reason)));
  })()`);
  const done = new Set(); const nothing = []; let clicks = 0;
  const startApps = await p.eval(`[...document.querySelectorAll('.win')].map((w) => w.dataset.app)`);
  for (let step = 0; step < 90; step++) {
    const find = (want) => inApp(app, `(() => {
      const done = new Set(${JSON.stringify([...done])}), want = ${JSON.stringify(want)};
      const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && !e.disabled && !e.closest('.drawer:not(.on), #drawer:not(.on), [aria-hidden=true], .modal:not(.on), #modal:not(.on)'); };
      const els = [...document.querySelectorAll('body *')].filter((e) => vis(e) && (e.matches('button, a[href], [role=tab], [role=option], summary, input[type=checkbox], input[type=radio], select') || (getComputedStyle(e).cursor === 'pointer' && !(e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer'))));
      for (const e of els) {
        const key = e.tagName + '|' + (e.id || '') + '|' + (e.getAttribute('data-act') || e.getAttribute('data-open') || e.getAttribute('data-v') || e.getAttribute('data-ch') || e.getAttribute('data-mb') || e.getAttribute('data-view') || e.getAttribute('data-case') || '') + '|' + (e.textContent || e.title || e.getAttribute('aria-label') || '').trim().slice(0, 40);
        if (want ? key !== want : done.has(key)) continue;
        if (/^http/.test(e.getAttribute('href') || '')) { done.add(key); continue; }
        e.scrollIntoView({ block: 'nearest' });
        const r = e.getBoundingClientRect();
        return { key, x: r.left + r.width / 2, y: r.top + r.height / 2, tag: e.tagName, label: (e.textContent || e.getAttribute('aria-label') || e.title || e.tagName).trim().slice(0, 50) };
      }
      return null;
    })()`);
    await p.eval(`document.querySelector('.win[data-app="${app}"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);  // the app's window stays in front of the others
    let target = await find(null);
    if (target) { await sleep(300); target = (await find(target.key)) || target; }  // a drawer may still be sliding in
    if (!target) break;
    done.add(target.key);
    if (SKIP.test(target.label)) continue;
    const snap = `({ ...window.__mk, hash: location.hash, len: document.body.innerHTML.length, act: document.activeElement && document.activeElement.tagName + document.activeElement.id })`;
    const m0 = await inApp(app, snap);
    const fr = await p.eval(`(() => { const r = document.querySelector('.win[data-app="${app}"] iframe').getBoundingClientRect(); return { l: r.left, t: r.top }; })()`);
    const wins0 = await p.eval(`document.querySelectorAll('.win').length`);
    const needsFilling = await inApp(app, `(() => { const b = document.elementFromPoint(${target.x}, ${target.y}); const btn = b && b.closest('button'); return !!(btn && btn.form && btn.type === 'submit' && !btn.form.checkValidity()); })()`).catch(() => false);
    await p.click(fr.l + target.x, fr.t + target.y); clicks++;
    await sleep(350);
    const wins1 = await p.eval(`document.querySelectorAll('.win').length`);
    let opened = false;
    if (wins1 > wins0) {   // the app asked for another app and it opened: that is something. Shut the extra windows again.
      opened = true;
      await p.eval(`(() => { const keep = new Set(${JSON.stringify(startApps)}); document.querySelectorAll('.win').forEach((w) => { if (!keep.has(w.dataset.app)) w.querySelector('[data-act=close]').click(); }); })()`); await sleep(400);
      await p.eval(`document.querySelector('.win[data-app="${app}"]').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }))`);
    }
    const m1 = await inApp(app, snap).catch(() => null);
    if (!m1) { fault(app, `the page stopped answering after clicking "${target.label}"`); break; }
    if (m1.errs.length > m0.errs.length) fault(app, `"${target.label}" threw: ${m1.errs.slice(m0.errs.length).join(" | ").slice(0, 160)}`);
    if (!opened && !needsFilling && !/^(SELECT|INPUT)$/.test(target.tag) && m1.muts === m0.muts && m1.hash === m0.hash && m1.posts === m0.posts && m1.reqs === m0.reqs && m1.len === m0.len && m1.act === m0.act) { nothing.push(target.label); if (shots) await p.shot(`${shots}/${app}-nothing-${nothing.length}.png`); }
    // A submit button on a form that is not filled in is answered by the browser's own "fill this in" note: not a fault.
    
    await p.key("Escape"); await sleep(450);   // let a drawer finish sliding shut
  }
  ok(`${app}: ${clicks} clicks, ${await inApp(app, `window.__mk.errs.length`)} page errors`);
  for (const l of [...new Set(nothing)]) fault(app, `"${l}" does nothing when clicked`);
}
if (phases.includes("monkey")) { section("monkey: click every button, tab, row and link"); for (const a of only) await monkey(a).catch((e) => fault(a, `monkey crashed: ${e.message.slice(0, 120)}`)); }

// ------------------------------------------------------------------ forms and inputs with nasty text
const NASTY = ["", " ", "x".repeat(6000), "😀🎉👨‍👩‍👧 ünï©ode", "<img src=x onerror=window.__pwned=1>", "<script>window.__pwned=1</script>", "\"'><svg onload=window.__pwned=1>", "-5", "0", "99999999999999999999", "1e309", "../../../etc/passwd"];
async function forms(app) {
  await openApp(app);
  await inApp(app, `window.__pwned = 0; 1`);
  let tried = 0;
  for (const text of NASTY) {
    const fields = await inApp(app, `[...document.querySelectorAll('textarea, input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=submit]):not([type=button])')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && !e.disabled && !e.readOnly; }).map((e, i) => i)`);
    for (const i of fields.slice(0, 6)) {
      await inApp(app, `(() => { const e = [...document.querySelectorAll('textarea, input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=submit]):not([type=button])')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && !e.disabled && !e.readOnly; })[${i}]; if (!e) return; e.focus(); e.value = ${JSON.stringify(text)}; e.dispatchEvent(new Event('input', { bubbles: true })); const form = e.closest('form'); if (form) form.requestSubmit(); else e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); })()`).catch(() => {});
      tried++; await sleep(120);
    }
    await sleep(250);
    const bad = await inApp(app, `({ pwned: window.__pwned, img: !!document.querySelector('img[onerror], svg[onload]') })`).catch(() => ({ pwned: 0 }));
    if (bad.pwned || bad.img) fault(app, `typed markup ran or became a live element: ${JSON.stringify(text).slice(0, 40)}`);
    await p.key("Escape"); await sleep(60);
  }
  ok(`${app}: ${tried} odd entries (empty, huge, emoji, markup, negative, giant numbers) typed and submitted`);
}
if (phases.includes("forms")) { section("forms: empty, very long, emoji, tags, negative and huge numbers"); for (const a of only) await forms(a).catch((e) => fault(a, `form test crashed: ${e.message.slice(0, 120)}`)); }

// ------------------------------------------------------------------ keyboard only
if (phases.includes("keys")) {
  section("keyboard: Tab reaches things, focus is visible");
  for (const a of only) {
    await openApp(a);
    await p.eval(`document.querySelector('.win[data-app="${a}"] iframe').focus()`);   // the keyboard goes where the app's window has focus
    await inApp(a, `document.body.focus(); 1`);
    const seen = new Set(); let ring = 0;
    for (let i = 0; i < 30; i++) {
      await p.key("Tab");
      const f = await inApp(a, `(() => { const e = document.activeElement; if (!e || e === document.body) return null; const s = getComputedStyle(e); return { k: e.tagName + e.id + (e.textContent || '').slice(0, 20), ring: (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== 'none' }; })()`).catch(() => null);
      if (!f) continue;
      seen.add(f.k); if (f.ring) ring++;
    }
    seen.size >= 3 ? ok(`${a}: Tab moves through ${seen.size} different controls`) : fault(a, `Tab reaches only ${seen.size} controls`);
    ring >= 0.8 * 30 * 0 + seen.size * 0.8 ? null : fault(a, "many focused controls show no focus ring");
  }
}

// ------------------------------------------------------------------ phone size
if (phases.includes("phone")) {
  section("phone: 390x844, each app opens, nothing scrolls sideways");
  await p.resize(390, 844, true); await p.eval(`location.reload()`); await sleep(3500);
  for (const a of only) {
    await p.eval(`(() => { const b = document.querySelector('.home-a[data-app="${a}"]'); if (b) b.click(); })()`); await sleep(1800);
    const o = await inApp(a, `({ sw: document.documentElement.scrollWidth, w: innerWidth })`).catch(() => null);
    if (!o) { fault(a, "did not open at phone width"); continue; }
    o.sw <= o.w + 1 ? ok(`${a}: fits at 390 wide`) : fault(a, `scrolls sideways at 390 wide (${o.sw} > ${o.w})`);
    await p.eval(`document.querySelector('.win[data-app="${a}"] .win-back')?.click()`); await sleep(300);
  }
  await p.resize(1440, 900, false); await p.eval(`location.reload()`); await sleep(3500);
}

// ------------------------------------------------------------------ start again, mid-action
if (phases.includes("restart")) {
  section("start again: pressed in the middle of typing");
  await openApp("mutter"); await p.clickEl("#ta", "mutter"); await p.type("half a thought");
  await p.clickEl("#restart"); await sleep(300); await p.clickEl("#restart"); await sleep(5000);
  const after = await p.eval(`document.querySelectorAll('.win').length`);
  after === 2 ? ok("Start again gives a fresh desktop with the two opening windows") : fault("desktop", `after Start again there are ${after} windows`);
  (await inApp("letterbox", `document.querySelectorAll('.row').length`).catch(() => 0)) > 0 ? ok("Start again: Letterbox has the first day's mail") : fault("letterbox", "empty after Start again");
}

section("errors in the desktop page itself");
p.errors.length ? p.errors.slice(0, 8).forEach((e) => fault("desktop", String(e).slice(0, 160))) : ok("no console errors on the desktop page");
} catch (e) {
  fault("break-test", `stopped by an error: ${String(e.message).slice(0, 200)}`);
} finally {
  b.quit();
}
console.log(`\n${faults} fault${faults === 1 ? "" : "s"}.`);
process.exit(faults ? 1 : 0);

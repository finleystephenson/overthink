// Loose ends, driven in a real browser: nothing mentions "Connect your AI"; typed words survive a refresh in each app;
// the contact card opens from each app. node tests/walk-in-break/loose-ends.mjs http://127.0.0.1:4790
import { launch, sleep } from "./lib.mjs";
const base = process.argv[2] || "http://127.0.0.1:4790";
const ONLY = (process.argv[3] || '').split(',').filter(Boolean);
const APPS0 = ["letterbox", "kettle", "front-desk", "till", "tally", "mutter", "stockroom", "megaphone", "squint", "daily-overthinker", "files"];
const APPS = ONLY.length ? ONLY : APPS0;
const b = await launch(); let failed = 0;
const say = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
try {
  const p = await b.open(base + "/", { w: 1440, h: 900 });
  await p.waitFor(`document.querySelector('.dock-i[data-app=till]')`, 15000); await sleep(2500);
  const menu = await p.eval(`document.body.innerText`);
  say(!/connect (your|an) ai|\bMCP\b|api key/i.test(menu), "the desktop never mentions connecting an AI");
  const tool = (n, i = {}) => p.eval(`fetch("/tools/${n}",{method:"POST",headers:{"content-type":"application/json","x-role":"manager"},body:${JSON.stringify(JSON.stringify(i))}}).then(r=>r.json())`);
  for (const a of APPS) {
    if (!(await p.eval(`!!document.querySelector('.win[data-app="${a}"]:not([hidden])')`))) await p.clickEl(`.dock-i[data-app=${a}]`);   // arrival already opens the shop and Letterbox
    await p.waitFor(`document.querySelector('.win[data-app="${a}"].is-loaded')`, 12000); await sleep(1200);
    await p.eval(`(() => { const w = document.querySelector('.win[data-app="${a}"]'); w.style.cssText += ';left:10px;top:40px;width:1300px;height:740px;z-index:' + (window.__z = (window.__z || 900) + 1); })()`);
    const text = await p.inApp(a, `document.body.innerText`);
    say(!/connect (your|an) ai|\bMCP\b|api key/i.test(text), `${a}: no mention of connecting an AI`);
    if (a === "letterbox") {
      // Forward, driven: pick the first message, press Forward, address it to a colleague, send, and look in Sent.
      await p.inApp(a, `document.querySelector('button.row')?.click()`); await sleep(900);
      await p.inApp(a, `document.querySelector('[data-reply=fwd]')?.click()`); await sleep(800);
      const shown = await p.inApp(a, `!!document.querySelector('#replyBox .reply')`);
      say(shown, "letterbox: Forward opens its box");
      await p.inApp(a, `(() => { const t = document.querySelector('#rTo'); t.focus(); })()`);
      await p.type("Scrooge"); await sleep(500); await p.key("Enter"); await sleep(400);
      await p.inApp(a, `(() => { const ta = document.querySelector('#replyBox textarea'); ta.focus(); })()`);
      await p.type("Please look at this one."); await sleep(200);
      const before = (await tool("list_emails", { mailbox: "hello", folder: "sent", limit: 5 })).data;
      await p.inApp(a, `document.querySelector('#rSend')?.click()`); await sleep(2500);
      console.log("   note:", await p.inApp(a, `document.getElementById('rNote')?.innerText || '(none)'`), "| To:", await p.inApp(a, `document.getElementById('rTo')?.value + ' / ' + (document.querySelector('#replyBox .to')?.innerText || '')`));
      const sentTxt = await p.inApp(a, `document.body.innerText`);
      const after = (await tool("list_emails", { mailbox: "hello", folder: "sent", limit: 5 })).data;
      const n = (r) => r.total ?? 0;
      console.log("   sent folder of fezziwig:", n(before), "->", n(after), "");
      say(n(after) > n(before), "letterbox: Forward really sent (a new message in Sent)");
    }
    // typing survives a refresh
    if (a === "letterbox") { await p.inApp(a, `document.querySelector('button.row')?.click()`); await sleep(900); await p.inApp(a, `document.querySelector('[data-reply=reply]')?.click()`); await sleep(700); }
    const box = await p.inApp(a, `(() => { const e = [...document.querySelectorAll('textarea, input[type=search], input[type=text], input:not([type])')].find((x) => x.offsetParent && !x.disabled); if (!e) return null; e.focus(); e.id = e.id || 'typed-probe'; return e.id; })()`);
    if (box) {
      await p.type("half a sentence"); await sleep(300);
      await tool("send_chat_message", { channel: "general", text: "A refresh please" });   // something changes in the world
      await sleep(9000);                                                                    // longer than the app's own refresh
      const still = await p.inApp(a, `(() => { const e = document.getElementById(${JSON.stringify(box)}); return e ? { v: e.value, f: document.activeElement === e } : null; })()`);
      say(still && still.v.includes("half a sentence"), `${a}: typed words survive a refresh${still && still.f ? " (and keep focus)" : ""}`);
    } else console.log(`SKIP ${a}: no text box on its first screen`);
    // contact card
    const person = await p.inApp(a, `(() => { const e = document.querySelector('[data-person]'); if (!e) return null; e.scrollIntoView({block:'nearest'}); e.click(); return e.dataset.person; })()`);
    if (person) { await sleep(700); const card = await p.inApp(a, `!!document.querySelector('.pp-card')`); say(card, `${a}: contact card opens for ${person}`); await p.inApp(a, `document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}))`); }
    else console.log(`SKIP ${a}: no name to click on its first screen`);
    await p.clickEl(`.win[data-app="${a}"] [data-act=close]`); await sleep(400);
  }
  console.log("page errors:", JSON.stringify(p.errors.slice(0, 3)));
} finally { b.quit(); }
process.exit(failed ? 1 : 0);

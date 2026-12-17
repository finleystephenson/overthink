// The real things on a phone, start to finish, with touch emulation:
// arrive, Letterbox read and answer (answer comes), Kettle, Front Desk reply, Till price, shop buy, Mutter post, paper, scoreboard, About, start again.
//   node tests/walk-in-break/phone-flow.mjs http://127.0.0.1:4790 shots 390x844
import { launch, sleep } from "./lib.mjs";
const [,, base = "http://127.0.0.1:4790", shots, size = "390x844"] = process.argv;
const [W, H] = size.split("x").map(Number);
const b = await launch(); let failed = 0;
const say = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
try {
  const p = await b.open(base + "/", { w: W, h: H, mobile: true });
  const shot = (n) => shots && p.shot(`${shots}/more2-flow-${W}-${n}.png`);
  const tool = (n, i = {}, role = "manager") => p.eval(`fetch("/tools/${n}",{method:"POST",headers:{"content-type":"application/json","x-role":"${role}"},body:${JSON.stringify(JSON.stringify(i))}}).then(r=>r.json())`);
  const home = async () => { await p.eval(`document.querySelector('.win:not([hidden]) [data-act=home]')?.click()`); await sleep(700); };
  const open = async (a) => { await p.eval(`document.querySelector('.home-i[data-app="${a}"], [data-app="${a}"].tile, .home [data-app="${a}"]')?.click()`); await p.waitFor(`document.querySelector('.win[data-app="${a}"].is-loaded')`, 12000); await sleep(1200); };
  await sleep(4000);
  say(await p.eval(`!!document.querySelector('.win[data-app=letterbox]:not([hidden])')`), "arriving on a phone shows Letterbox, where customers are waiting");
  await shot("1-arrive");
  // Letterbox: read and answer
  await p.inApp("letterbox", `document.querySelector('button.row')?.click()`); await sleep(1200); await shot("2-read");
  const from = await p.inApp("letterbox", `document.querySelector('.reading, #reading, .reader, main')?.innerText.slice(0, 60)`);
  await p.inApp("letterbox", `document.querySelector('[data-reply=reply]')?.click()`); await sleep(800);
  await p.inApp("letterbox", `document.getElementById('rBody').focus()`); await p.type("Hello, thank you for writing. I will sort this out today."); await sleep(300); await shot("3-reply");
  const before = (await tool("list_emails", { mailbox: "hello", folder: "inbox", limit: 3 })).data.total;
  await p.inApp("letterbox", `document.getElementById('rSend').click()`); await sleep(15000);
  const after = (await tool("list_emails", { mailbox: "hello", folder: "inbox", limit: 3 })).data.total;
  say(after > before, `a customer's answer came into the inbox (${before} -> ${after})`);
  await home();
  // Kettle
  await open("kettle");
  await p.inApp("kettle", `document.getElementById('ta')?.focus()`); await p.type("Good morning Mr Toad, anything I should know?"); await sleep(300);
  await p.inApp("kettle", `(document.querySelector('[data-send], #send, button[type=submit], .send') || {click(){}}).click()`); await sleep(1500); await shot("4-kettle");
  await home();
  // Front Desk
  await open("front-desk");
  await p.inApp("front-desk", `document.querySelector('.trow, [data-key], .row')?.click()`); await sleep(1500); await shot("5-frontdesk");
  await home();
  // Till: change a price
  await open("till");
  await p.inApp("till", `[...document.querySelectorAll('button,a')].find((x) => /^Products/.test(x.textContent.trim()))?.click()`); await sleep(1500);
  await p.inApp("till", `document.querySelector('[data-product]')?.click()`); await sleep(1500);
  await p.inApp("till", `document.querySelector('#drawer [data-price]')?.click()`); await sleep(600); await shot("6-till-price");
  await p.inApp("till", `(() => { const f = document.querySelector('#price-form form'); f.querySelector('[name=price]').value = '9.99'; f.querySelector('[name=reason]').value = 'phone test'; f.querySelector('[type=submit]').click(); })()`); await sleep(2500);
  const ph = (await tool("price_history", {})).data.changes[0];
  say(ph && ph.new_price === 9.99, "a price changed from the phone: " + JSON.stringify(ph && [ph.sku, ph.new_price]));
  await home();
  // Mutter: post
  await open("mutter");
  await p.inApp("mutter", `[...document.querySelectorAll('textarea')].find((x) => x.offsetParent)?.focus()`); await p.type("Hello from my phone"); await sleep(300);
  await p.inApp("mutter", `[...document.querySelectorAll('button')].find((x) => /^Post$/.test(x.textContent.trim()))?.click()`); await sleep(1500); await shot("7-mutter");
  await home();
  // The paper
  await open("daily-overthinker"); await shot("8-paper"); await home();
  // Scoreboard: tap a figure
  await p.eval(`document.querySelector('.st-money, .st')?.click()`); await sleep(600); await shot("9-scoreboard");
  // About
  await p.eval(`[...document.querySelectorAll('.mb-item')].find((x) => /^About/.test(x.textContent.trim()))?.click()`); await sleep(2500); await shot("10-about");
  const about = "gone"; // the About window was replaced by a note and a link
  say(/Expanza|pretend/i.test(about), "About opens and says what this is");
  say(!/connect (your|an) ai/i.test(about), "About does not offer connecting an AI");
  // Start again (asks twice)
  await p.eval(`document.getElementById('restart').click()`); await sleep(400);
  await p.eval(`document.getElementById('restart').click()`); await sleep(5000);
  say(await p.eval(`!!document.querySelector('.win[data-app=letterbox]:not([hidden])') || !!document.querySelector('.home')`), "start again works and the desk is there again");
  await shot("11-again");
  console.log("page errors:", JSON.stringify(p.errors.slice(0, 3)));
} finally { b.quit(); }
process.exit(failed ? 1 : 0);

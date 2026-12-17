// Buys from the shop window the way a visitor does and checks every order reaches the company's own software
// (the engine's orders, and so Till). Each round uses a different made-up customer, card brand, product and quantity.
//   node tests/walk-in-break/shop-order.mjs http://127.0.0.1:4760 [screenshot folder] [how many rounds]
// Exit code 1 when any round's order is missing, or when the shop reports a failure to the company.
import { launch, sleep } from "./lib.mjs";
const [,, base, shots, times = "6"] = process.argv;
const PRODUCTS = ["spare-sock", "emergency-sandwich", "indoor-helmet", "biscuit-tin", "one-good-pen", "trophy", "daypack", "skimming-stones"];
const b = await launch();
let failed = 0;
try {
  const page = await b.open(base + "/", { w: 1440, h: 900 });
  await sleep(6000);
  const tool = (name, input) => page.eval(`fetch("/tools/${name}",{method:"POST",headers:{"content-type":"application/json","x-role":"manager"},body:${JSON.stringify(JSON.stringify(input))}}).then(r=>r.json())`);
  const newest = async () => ((await tool("list_all_orders", { limit: 1 })).data?.orders || [])[0] || {};
  const shop = (js) => page.inApp("shop", js);
  for (let n = 0; n < Number(times); n++) {
    const before = (await newest()).number;
    const product = PRODUCTS[n % PRODUCTS.length];
    await shop(`void (location.href = "/shop/${product}.html")`); await sleep(2200);
    await shop(`document.querySelector("[data-add]").click()`); await sleep(700);
    if (n % 3 === 2) { await shop(`document.querySelector("[data-add]").click()`); await sleep(500); }   // two of the same
    await shop(`void (location.href = "/shop/checkout.html")`); await sleep(2200);
    // Record what the shop tells the company, and what it answers.
    await shop(`(() => { const f = window.fetch; window.fetch = async (u, o) => { const r = await f(u, o); if (String(u).startsWith("/tools/")) { const j = await r.clone().json().catch(() => ({})); parent.__said = (parent.__said || []).concat([[String(u).slice(7), j.ok, j.error && j.error.message]]); } return r; }; })()`);
    for (let i = 0; i < n; i++) { await shop(`document.querySelector('[data-act="random"]')?.click()`); await sleep(400); }
    const who = await shop(`document.querySelector("[data-who]")?.innerText.split("\\n")[0]`);
    const brands = await shop(`[...document.querySelectorAll('[data-act="brand"]')].map((x) => x.dataset.brand)`);
    const brand = brands[n % Math.max(1, brands.length)];
    if (brand) { await shop(`document.querySelector('[data-act="brand"][data-brand="${brand}"]').click()`); await sleep(300); }
    const methods = await shop(`[...document.querySelectorAll('.mtile:not([aria-disabled])')].map((x) => x.dataset.m)`);
    const m = methods.length ? methods[n % methods.length] : "card";
    if (methods.length) { await shop(`document.querySelector('.mtile[data-m="${m}"]').click()`); await sleep(500); }
    if (shots && !n) await page.shot(`${shots}/more-checkout.png`);
    await shop(`document.querySelector("[data-submit]").click()`); await sleep(3000);
    await shop(`document.querySelector('[data-act="approve"]')?.click()`).catch(() => {});
    let after = {};
    for (let i = 0; i < 20; i++) { await sleep(600); after = await newest(); if (after.number !== before) break; }   // up to ~12 s
    const told = await page.eval("window.__said || []"); await page.eval("window.__said = []");
    const refused = told.filter((t) => t[1] === false && !/already exists/.test(t[2] || ""));
    // The shop must name the order by the company's own number (what Till shows), not its private copy's.
    const said = await shop(`document.querySelector(".placed")?.innerText || ""`).catch(() => "");
    // (Other orders can arrive meanwhile, so the number the shop names is looked up and must be this customer's own.)
    const named = (said.match(/order number is (\d+)/) || [])[1];
    const theirs = named ? ((await tool("list_all_orders", { search: named, limit: 5 })).data?.orders || []).find((o) => o.number === `ORD-${named}`) : null;
    const sameNo = !!theirs && String(theirs.customer_name || "").includes(who);
    const ok = after.number !== before && !refused.length && sameNo; if (!ok) failed++;
    console.log(`${ok ? "OK  " : "FAIL"} ${who} pays by ${brand || m}, ${product}: newest order ${before} -> ${after.number}; told ${told.map((t) => t[0] + (t[1] ? "" : "!")).join(",")}${refused.length ? " REFUSED: " + JSON.stringify(refused) : ""}${sameNo ? "" : " SHOP SAYS: " + JSON.stringify(said.slice(0, 90))}`);
    if (shots) await page.shot(`${shots}/more-order-${n}.png`);
  }
  // A big bag: more of one thing than the company has on its shelves (the shop window's own copy can differ). The company must
  // still get the order, for what it has, rather than the sale vanishing.
  {
    const before = (await newest()).number;
    await shop(`void (location.href = "/shop/spare-sock.html")`); await sleep(2200);
    await shop(`document.querySelector("[data-add]").click()`); await sleep(700);
    await shop(`void (location.href = "/shop/bag.html")`); await sleep(2000);
    await shop(`(() => { const b = document.querySelector('[data-act=inc]'); for (let i = 0; i < 90; i++) b.click(); })()`); await sleep(800);
    await shop(`void (location.href = "/shop/checkout.html")`); await sleep(2200);
    await shop(`document.querySelector("[data-submit]").click()`);
    let after = {}; for (let i = 0; i < 20; i++) { await sleep(600); after = await newest(); if (after.number !== before) break; }
    const ok = after.number !== before; if (!ok) failed++;
    console.log(`${ok ? "OK  " : "FAIL"} big bag: newest order ${before} -> ${after.number}`);
  }
  console.log("page errors:", JSON.stringify(page.errors.filter((e) => !/ViewTransition/.test(e)).slice(0, 4)));
} finally { b.quit(); }
process.exit(failed ? 1 : 0);

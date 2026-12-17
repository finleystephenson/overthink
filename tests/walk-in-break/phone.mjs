// A phone visit, start to finish, in a real browser with touch emulation.
//   node tests/walk-in-break/phone.mjs http://127.0.0.1:4790 shots [390x844|360x740]
import { launch, sleep } from "./lib.mjs";
const [,, base = "http://127.0.0.1:4790", shots, size = "390x844"] = process.argv;
const [W, H] = size.split("x").map(Number);
const b = await launch(); let failed = 0;
const say = (ok, what) => { console.log(`${ok ? "OK  " : "FAIL"} ${what}`); if (!ok) failed++; };
try {
  const p = await b.open(base + "/", { w: W, h: H, mobile: true });
  const shot = (n) => shots && p.shot(`${shots}/more2-phone-${W}-${n}.png`);
  await sleep(3500);
  await shot("1-arrive");
  // Sideways scroll, small tap targets, small text boxes, in the page now showing (top page and the open app).
  const audit = (where) => `(() => { const out = { overflow: document.documentElement.scrollWidth > innerWidth + 1, small: [], zoom: [] };
    for (const e of document.querySelectorAll('button, a[href], [role=button], select, input, textarea, summary, [data-act], .dock-i')) {
      const r = e.getBoundingClientRect(); if (!r.width || !r.height || getComputedStyle(e).visibility === 'hidden') continue;
      if ((r.width < 44 || r.height < 44) && !(e.tagName === 'A' && e.closest('p, li') && e.textContent.trim().length > 10)) out.small.push((e.id || e.className || e.tagName).toString().slice(0, 30) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' "' + (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 16) + '"');
    }
    for (const e of document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea')) { const r = e.getBoundingClientRect(); if (r.width && parseFloat(getComputedStyle(e).fontSize) < 16) out.zoom.push((e.id || e.name || e.className || e.tagName).toString().slice(0, 24) + ' ' + getComputedStyle(e).fontSize); }
    out.small = [...new Set(out.small)].slice(0, 10); out.zoom = [...new Set(out.zoom)].slice(0, 6); return out; })()`;
  const top = await p.eval(audit());
  console.log("first screen:", JSON.stringify(await p.eval(`({ text: document.body.innerText.replace(/\\n+/g, ' | ').slice(0, 300), apps: document.querySelectorAll('.home-i, .dock-i, [data-app]').length })`)));
  console.log("  audit top:", JSON.stringify(top));
  say(!top.overflow, "no sideways scroll on the first screen");
  const apps = ["letterbox", "kettle", "front-desk", "till", "mutter", "daily-overthinker", "shop"];
  for (const a of apps) {
    const tile = await p.eval(`(() => { const e = document.querySelector('.home-i[data-app="${a}"], .dock-i[data-app="${a}"], [data-open-app="${a}"]'); if (!e) return null; const r = e.getBoundingClientRect(); e.click(); return { w: Math.round(r.width), h: Math.round(r.height) }; })()`);
    if (!tile) { say(false, `${a}: no way to open it from the first screen`); continue; }
    await sleep(2500);
    const inApp = await p.inApp(a, audit()).catch((e) => ({ error: String(e) }));
    console.log(`  ${a}: tile ${tile.w}x${tile.h}; audit ${JSON.stringify(inApp)}`);
    if (!inApp.error) say(!inApp.overflow, `${a}: no sideways scroll`);
    await shot(`2-${a}`);
    await p.eval(`(document.querySelector('[data-home], .home-btn, [data-act=home]') || {click(){}}).click()`); await sleep(700);
  }
  console.log("page errors:", JSON.stringify(p.errors.slice(0, 3)));
} finally { b.quit(); }
process.exit(failed ? 1 : 0);

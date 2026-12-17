// First-visit cost: time until the desktop is usable, and requests and bytes (page and every app window).
//   node tests/walk-in-break/measure.mjs http://127.0.0.1:4790
import { launch, sleep } from "./lib.mjs";
const base = process.argv[2] || "http://127.0.0.1:4790";
const b = await launch();
try {
  const t0 = Date.now();
  const p = await b.open(base + "/", { w: 1440, h: 900 });
  await p.waitFor(`document.querySelector('.win[data-app=letterbox].is-loaded') && document.querySelector('.win[data-app=shop]')`, 30000);
  const usable = Date.now() - t0;
  await sleep(2500);
  const stat = `(() => { const r = performance.getEntriesByType('resource'); return { n: r.length, bytes: r.reduce((a, x) => a + (x.transferSize || 0), 0), body: r.reduce((a, x) => a + (x.decodedBodySize || 0), 0), tools: r.filter((x) => x.name.includes('/tools/')).length }; })()`;
  const top = await p.eval(stat);
  const apps = {};
  for (const a of ["letterbox", "shop"]) apps[a] = await p.inApp(a, stat);
  const sum = (k) => top[k] + apps.letterbox[k] + apps.shop[k];
  console.log(`first visit: usable after ${usable} ms (desktop, shop and Letterbox loaded); requests ${sum("n")} (top ${top.n}, Letterbox ${apps.letterbox.n}, shop ${apps.shop.n}); on the wire ${(sum("bytes") / 1024).toFixed(0)} KB; decoded ${(sum("body") / 1024).toFixed(0)} KB; tool calls ${sum("tools")}`);
  for (const a of ["till", "stockroom"]) {
    await p.clickEl(`.dock-i[data-app=${a}]`); await p.waitFor(`document.querySelector('.win[data-app="${a}"].is-loaded')`, 20000); await sleep(4000);
    const s = await p.inApp(a, stat);
    if (process.argv[3] === "top") console.log((await p.inApp(a, `performance.getEntriesByType('resource').sort((x, y) => y.decodedBodySize - x.decodedBodySize).slice(0, 8).map((x) => Math.round(x.decodedBodySize / 1024) + 'KB(' + Math.round(x.transferSize / 1024) + ') ' + x.name.replace(location.origin, '')).join('\\n')`)));
    if (process.argv[3] === "top") { const names = await p.inApp(a, `Object.entries(performance.getEntriesByType('resource').filter((x) => x.name.includes('/tools/')).reduce((m, x) => { const k = x.name.split('/tools/')[1]; m[k] = (m[k] || 0) + 1; return m; }, {})).sort((x, y) => y[1] - x[1]).slice(0, 12).map((x) => x.join(' x')).join(', ')`); console.log("   tool calls by name:", names); }
    console.log(`${a} opened: requests ${s.n}, tool calls ${s.tools}, on the wire ${(s.bytes / 1024).toFixed(0)} KB, decoded ${(s.body / 1024).toFixed(0)} KB`);
  }
} finally { b.quit(); }

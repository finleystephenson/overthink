// A tiny driver for the walk-in break-test: headless Chrome over the DevTools protocol, no packages.
// open(url, {w,h}) -> page with: eval(expr), click(x,y), clickEl(selector, frame?), type(text), key(name), shot(path),
// errors (console errors and uncaught exceptions), frames(). Real pointer and key events, so hover/focus/pressed states are real.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const CHROME = process.env.CHROME || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function launch() {
  const profile = mkdtempSync(join(tmpdir(), "ot-break-"));
  const chrome = spawn(CHROME, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", "--force-color-profile=srgb", "about:blank"], { stdio: "ignore" });
  // Chrome must die with this script, however it ends (done, failed, Ctrl-C, killed): a headless Chrome left running
  // can stop the person's own Chrome from opening on macOS. Its profile folder is unique to this run.
  const stop = () => { try { chrome.kill("SIGKILL"); } catch { /* already gone */ } };
  process.on("exit", stop);
  for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(sig, () => { stop(); process.exit(130); });
  process.on("uncaughtException", (e) => { console.error(e); stop(); process.exit(1); });
  let port;
  for (let i = 0; i < 100 && !port; i++) { await sleep(100); try { port = readFileSync(join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]; } catch {} }
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const ws = new WebSocket(webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let next = 0; const waiting = new Map(), listeners = [];
  ws.addEventListener("message", (e) => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) { const { ok, bad } = waiting.get(m.id); waiting.delete(m.id); m.error ? bad(new Error(m.error.message)) : ok(m.result); }
    else listeners.forEach((f) => f(m));
  });
  const send = (method, params = {}, sessionId) => new Promise((ok, bad) => { const id = ++next; waiting.set(id, { ok, bad }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
  return {
    async open(url, { w = 1440, h = 900, mobile = false } = {}) {
      const { targetId } = await send("Target.createTarget", { url: "about:blank" });
      const { sessionId: S } = await send("Target.attachToTarget", { targetId, flatten: true });
      const cmd = (m, p) => send(m, p, S);
      await cmd("Page.enable"); await cmd("Runtime.enable"); await cmd("Log.enable");
      await cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
      if (mobile) await cmd("Emulation.setTouchEmulationEnabled", { enabled: true });
      const errors = [], contexts = new Map();  // frameId -> main-world execution context
      listeners.push((m) => {
        if (m.sessionId !== S) return;
        if (m.method === "Runtime.executionContextCreated" && m.params.context.auxData?.isDefault) contexts.set(m.params.context.auxData.frameId, m.params.context.id);
        if (m.method === "Runtime.executionContextDestroyed") for (const [k, v] of contexts) if (v === m.params.executionContextId) contexts.delete(k);
        if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
        if (m.method === "Log.entryAdded" && m.params.entry.level === "error" && !/favicon/.test(m.params.entry.url || "")) errors.push(`${m.params.entry.text} ${m.params.entry.url || ""}`);
      });
      const loaded = new Promise((r) => { const f = (m) => { if (m.sessionId === S && m.method === "Page.loadEventFired") { listeners.splice(listeners.indexOf(f), 1); r(); } }; listeners.push(f); });
      await cmd("Page.navigate", { url });
      await loaded;
      const page = {
        errors,
        cmd,
        async eval(expr) {
          const r = await cmd("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
          return r.result.value;
        },
        /** Evaluate inside the iframe of an app window (the page's CSP forbids eval, so this uses the frame's own context). */
        async inApp(app, expr) {
          const url = await page.eval(`(document.querySelector('.win[data-app="${app}"] iframe') || {}).src || ''`);
          if (!url) throw new Error(`no window ${app}`);
          const { frameTree } = await cmd("Page.getFrameTree");
          const kids = (frameTree.childFrames || []).map((c) => c.frame);
          const kid = kids.find((f) => f.name === app) || kids.find((f) => new URL(f.url).pathname === new URL(url).pathname) || kids[0];
          const ctx = contexts.get(kid.id);
          const r = await cmd("Runtime.evaluate", { expression: expr, contextId: ctx, awaitPromise: true, returnByValue: true });
          if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
          return r.result.value;
        },
        frames: () => page.eval("new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))"),
        async mouse(type, x, y, extra = {}) { await cmd("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, ...extra }); },
        async move(x, y) { await cmd("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); },
        async click(x, y, n = 1) {
          await page.move(x, y);
          for (let i = 1; i <= n; i++) { await page.mouse("mousePressed", x, y, { clickCount: i }); await page.mouse("mouseReleased", x, y, { clickCount: i }); }
        },
        /** Centre of an element in top-page coordinates; `app` means look inside that app's iframe. */
        async centre(sel, app) {
          const js = `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; el.scrollIntoView({block:'nearest'}); const r = el.getBoundingClientRect(); return {x:r.left+r.width/2, y:r.top+r.height/2, w:r.width, h:r.height}; })()`;
          if (!app) return page.eval(js);
          const r = await page.inApp(app, js);
          const fr = await page.eval(`(() => { const r = document.querySelector('.win[data-app="${app}"] iframe').getBoundingClientRect(); return {l:r.left,t:r.top}; })()`);
          return r && { x: r.x + fr.l, y: r.y + fr.t, w: r.w, h: r.h };
        },
        async clickEl(sel, app, n = 1) {
          const c = await page.centre(sel, app);
          if (!c) throw new Error(`no element ${sel}${app ? ` in ${app}` : ""}`);
          await page.click(c.x, c.y, n);
          return c;
        },
        async type(text) { await cmd("Input.insertText", { text }); },
        async key(name, mods = 0) {
          const k = { Enter: [13, "\r"], Escape: [27], Tab: [9], Backspace: [8], ArrowDown: [40], ArrowUp: [38], ArrowLeft: [37], ArrowRight: [39], " ": [32, " "] }[name] || [name.toUpperCase().charCodeAt(0), name];
          const base = { key: name, code: name.length === 1 ? `Key${name.toUpperCase()}` : name, windowsVirtualKeyCode: k[0], modifiers: mods };
          await cmd("Input.dispatchKeyEvent", { type: k[1] ? "keyDown" : "rawKeyDown", text: k[1], ...base });
          await cmd("Input.dispatchKeyEvent", { type: "keyUp", ...base });
        },
        async shot(path) { const r = await cmd("Page.captureScreenshot", { format: "png" }); writeFileSync(path, Buffer.from(r.data, "base64")); },
        async resize(w, h, mobile = false) { await cmd("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile }); await page.frames(); },
        async waitFor(expr, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { try { const v = await page.eval(expr); if (v) return v; } catch {} await sleep(150); } throw new Error(`timed out waiting for ${expr}`); },
        async close() { await send("Target.closeTarget", { targetId }); },
      };
      return page;
    },
    quit() { try { ws.close(); } catch { /* closed */ } stop(); },
  };
}

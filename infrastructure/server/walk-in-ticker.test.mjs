// Walk-in: time moves on by itself. A file of its own because each desk that moves on holds a live world and its
// comparison twin in memory, and the main walk-in tests already hold many desks.
// Run with: node --test infrastructure/server/walk-in-ticker.test.mjs  (also part of npm test).
import { test } from "node:test";
import assert from "node:assert/strict";
import { SandboxStore } from "./sandboxes.mjs";
import { createApp } from "./http.mjs";
import { createWalkIn } from "./walk-in.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** A server with walk-in on and one browser that keeps its own cookie. */
async function start(walk) {
  const store = new SandboxStore({ maxAgeMs: 86400000 });
  const walkIn = createWalkIn({ store, replyDelayMs: () => 0, perAddressPerHour: 100, ...walk });
  const server = createApp({ store, walkIn, rateLimit: 100000 });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = null;
  const req = async (method, path, { body, headers = {} } = {}) => {
    const res = await fetch(base + path, { method, redirect: "manual", body: body === undefined ? undefined : JSON.stringify(body), headers: { ...(cookie ? { cookie } : {}), "content-type": "application/json", ...headers } });
    const set = res.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
    const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch { /* a page */ }
    return { status: res.status, headers: res.headers, body: json };
  };
  const arrive = async () => /sandbox=([0-9a-f]{16})/.exec((await req("GET", "/walk-in", { headers: { accept: "text/html" } })).headers.get("location"))[1];
  const tool = (name, input = {}, role = "manager") => req("POST", `/tools/${name}`, { body: input, headers: { "x-role": role } });
  const close = () => new Promise((r) => { walkIn.stop(); server.closeAllConnections(); server.close(r); });
  return { req, arrive, tool, close };
}

// ---- time moves on by itself

test("a working day passes on its own while the visitor is doing things, stops when they are idle, and stops at the cap", async () => {
  const hh = await start({ tickMs: 120, maxTicks: 2, activeMs: 20000 });
  try {
    const b = hh;
    const id = await b.arrive();
    const day = async () => (await b.req("GET", `/sandboxes/${id}/clock`)).body.data;
    const start = await day();
    assert.equal(start.tick.max, 2);
    await b.tool("send_chat_message", { channel: "general", text: "Good morning", as: "S-01" });   // doing something
    for (let i = 0; i < 80 && (await day()).tick.ticks < 2; i++) await sleep(100);   // the first day builds the comparison twin, so it takes a moment
    const moved = await day();
    assert.equal(moved.tick.ticks, 2, "two days passed with nobody pressing anything");
    assert.ok(moved.now > start.now, "the clock moved");
    await sleep(600);
    assert.equal((await day()).tick.ticks, 2, "it stops at the cap");
  } finally { await hh.close(); }
  // an open tab that is only looking does not keep the days coming
  const idle = await start({ tickMs: 100, maxTicks: 50, activeMs: 350 });
  try {
    const c = idle; const id2 = await c.arrive();
    for (let i = 0; i < 15; i++) { await c.tool("list_mailboxes", {}); await sleep(100); }
    const t = (await c.req("GET", `/sandboxes/${id2}/clock`)).body.data.tick;
    assert.ok(t.ticks <= 3 && !t.running, `reading only: ${t.ticks} days passed, then it stopped`);
  } finally { await idle.close(); }
});

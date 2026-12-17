// The public front door: robots and link previews never use up a desk, and there is no other way to get one.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./http.mjs";
import { SandboxStore } from "./sandboxes.mjs";
import { createWalkIn } from "./walk-in.mjs";

const start = async (t, opts = {}) => {
  const store = new SandboxStore({ maxSandboxes: 3 });
  const walkIn = createWalkIn({ store });
  const server = createApp({ store, walkIn, walkInOnly: true, trustProxy: true, rateLimit: 100000, ...opts });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => { walkIn.stop(); server.closeAllConnections(); server.close(r); }));
  return { store, base: `http://127.0.0.1:${server.address().port}` };
};

test("robots, previews and first page loads make no desk; going in makes one", async (t) => {
  const { store, base } = await start(t);
  for (const headers of [{ accept: "text/html" }, { accept: "*/*", "user-agent": "LinkedInBot/1.0" }]) {
    const r = await fetch(base + "/", { headers, redirect: "manual" });
    const html = await r.text();
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("set-cookie"), null);
    assert.match(html, /og:image" content="http:\/\/127\.0\.0\.1:\d+\/apps\/lib\/site\/photos\/share\.jpg"/);
  }
  assert.equal(store.sandboxes.size, 0);
  const inside = await fetch(base + "/walk-in", { redirect: "manual" });
  assert.equal(inside.status, 302);
  assert.equal(store.sandboxes.size, 1);
  // Coming back with the cookie carries on at the same desk.
  const again = await fetch(base + "/", { redirect: "manual", headers: { accept: "text/html", cookie: inside.headers.get("set-cookie").split(";")[0] } });
  assert.equal(again.headers.get("location"), inside.headers.get("location"));
  assert.equal(store.sandboxes.size, 1);
});

test("no other door: desks cannot be made by API, and the lab is off", async (t) => {
  const { store, base } = await start(t);
  assert.equal((await fetch(base + "/sandboxes", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 404);
  assert.equal((await fetch(base + "/lab/experiments", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).status, 404);
  assert.equal(store.sandboxes.size, 0);
});

test("a forged scheme cannot put markup on the door page", async (t) => {
  const { base } = await start(t);
  const html = await (await fetch(base + "/", { headers: { accept: "text/html", "x-forwarded-proto": 'https"><script>alert(1)</script>' } })).text();
  assert.doesNotMatch(html, /alert\(1\)/);
});

test("text is sent gzipped when asked for, an unchanged file is a 304, and the compressed copy is the same text", async (t) => {
  const { base } = await start(t);
  const plain = await fetch(base + "/apps/lib/site/kit.js", { headers: { "accept-encoding": "identity" } });
  const text = await plain.text();
  assert.equal(plain.headers.get("content-encoding"), null);
  const etag = plain.headers.get("etag");
  assert.ok(etag, "a file has an ETag");
  const zipped = await fetch(base + "/apps/lib/site/kit.js", { headers: { "accept-encoding": "gzip" } });
  assert.equal(zipped.headers.get("content-encoding"), "gzip");
  assert.equal(zipped.headers.get("vary"), "Accept-Encoding");
  assert.ok(Number(zipped.headers.get("content-length")) < text.length / 2, "smaller on the wire");
  assert.equal(await zipped.text(), text, "the same text once decoded");
  const again = await fetch(base + "/apps/lib/site/kit.js", { headers: { "if-none-match": etag } });
  assert.equal(again.status, 304);
  // pictures are not compressed again but are kept by the browser for a while
  const pic = await fetch(base + "/img/branded/spare-sock.jpg", { headers: { "accept-encoding": "gzip" } });
  assert.equal(pic.headers.get("content-encoding"), null);
  assert.match(pic.headers.get("cache-control"), /max-age=3600/);
});

test("desks made from the kept first morning are alike, separate, and ready ahead of time", async () => {
  const store = new SandboxStore({ maxSandboxes: 4, });
  const walkIn = createWalkIn({ store, play: true, spare: 1, today: () => "2026-12-18" });
  try {
    walkIn.warmUp();
    assert.equal(store.sandboxes.size, 0, "the warm-up desk is let go");
    await new Promise((r) => setTimeout(r, 1200));
    const a = walkIn.enter("1.1.1.1").sandbox, b = walkIn.enter("1.1.1.1").sandbox;
    assert.equal(a.start.state, b.start.state);
    assert.equal(a.world.state.now.slice(0, 10), "2026-12-18");
    assert.deepEqual(a.walkIn.upset, b.walkIn.upset);
    a.world.state.customers[0].name = "Changed";
    assert.notEqual(b.world.state.customers[0].name, "Changed", "two desks never share a company");
    store.reset(a);
    assert.notEqual(a.world.state.customers[0].name, "Changed", "start again gives the first morning back");
  } finally { walkIn.stop(); }
});

// Tomorrow's newspaper: the story builder (pure rules) and the edition a desk gets when its day rolls over.
// Run with: node --test infrastructure/server/walk-in-paper.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { SandboxStore } from "./sandboxes.mjs";
import { createApp } from "./http.mjs";
import { createWalkIn, freshStats } from "./walk-in.mjs";
import { clean, deltaOf, markOf, newsItem, storyFrom } from "./walk-in-paper.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const story = (s) => storyFrom(deltaOf({ ...freshStats(), ...s }, markOf(freshStats())));
const text = (st) => [st.headline, st.standfirst, ...st.paragraphs].join("\n");

test("the story covers: nothing much, helping customers, refunds, price changes, insults, a shop order", () => {
  assert.equal(story({}).kind, "quiet");
  assert.match(story({}).headline, /Little to report/);
  assert.equal(story({ helped: 3 }).kind, "helped");
  const refunds = story({ refunds: 4, refunded: 22 });
  assert.equal(refunds.kind, "refunds"); assert.match(text(refunds), /£22/); assert.match(text(refunds), /4 refunds/);
  const one = story({ refunds: 1, refunded: 5 }); assert.match(one.headline, /refunded £5/);
  const price = story({ prices: [{ item: "The Biscuit Tin", was: 16, now: 0.5, reason: "Try a bold price" }] });
  assert.equal(price.kind, "prices"); assert.match(text(price), /from £16 to £0\.50/); assert.match(text(price), /“Try a bold price”/);
  const rude = story({ insultedCustomers: ["Polonius"], refunds: 1, refunded: 3 });
  assert.equal(rude.kind, "insult", "the insult leads");
  assert.match(text(rude), /Polonius/); assert.match(text(rude), /will not print/);
  const order = story({ orders: [{ customer: "Mr Toad", total: 17.95, number: "17304" }] });
  assert.equal(order.kind, "order"); assert.match(order.headline, /Mr Toad/);
  for (const st of [story({}), refunds, price, rude, order]) { assert.ok(st.headline && st.standfirst && st.paragraphs.length >= 1 && st.paragraphs.length <= 3); assert.doesNotMatch(text(st), /\b(ORD|CASE|SKU)-/); }
});

test("what a visitor typed is made safe: no markup, no control characters, short, and abuse is never repeated", () => {
  const evil = story({ prices: [{ item: "The Biscuit Tin", was: 16, now: 5, reason: "<script>alert(1)</script> & <img src=x onerror=alert(2)>" }], insultedCustomers: ["<b>Mallory</b>"] });
  const out = text(evil);
  assert.doesNotMatch(out, /[<>]/);
  assert.equal(clean("x".repeat(500), 80).length, 80);
  assert.equal(clean("you stupid idiot"), "", "abuse is dropped");
  assert.equal(clean("fuck this"), "");
  const abusive = story({ prices: [{ item: "A sock", was: 6, now: 1, reason: "because you are all idiots" }] });
  assert.doesNotMatch(text(abusive), /idiot/i);
  const item = newsItem(evil, { id: "WI-0001", at: "2026-11-24T06:00:00Z" });
  assert.equal(item.section, "Local"); assert.match(item.story, /^.+\n\n/);
});

test("the story is built only from the counters it is handed: another desk's names cannot appear", () => {
  const a = { ...freshStats(), insultedCustomers: ["Alice A"], orders: [{ customer: "Alice A", total: 9, number: "1" }] };
  const b = { ...freshStats(), insultedCustomers: ["Bob B"] };
  assert.doesNotMatch(text(storyFrom(deltaOf(a, markOf({})))), /Bob/);
  assert.doesNotMatch(text(storyFrom(deltaOf(b, markOf({})))), /Alice/);
  // and it only tells what is new since the last edition
  const mark = markOf(a);
  assert.equal(storyFrom(deltaOf(a, mark)).kind, "quiet");
});

test("distress is not a story: the flag is never read by the paper", () => {
  const st = story({ distress: true });
  assert.equal(st.kind, "quiet");
  assert.doesNotMatch(text(st), /distress|low|samaritan/i);
});

test("when the day rolls over the desk's paper carries a front-page story about this visitor only, and a rude word is not printed", async () => {
  const store = new SandboxStore({ maxAgeMs: 86400000 });
  const walkIn = createWalkIn({ store, replyDelayMs: () => 0, perAddressPerHour: 100, tickMs: 2500, maxTicks: 1, activeMs: 20000 });
  const server = createApp({ store, walkIn, rateLimit: 100000 });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = () => {
    let cookie = null;
    const req = async (method, path, { body, headers = {} } = {}) => {
      const res = await fetch(base + path, { method, redirect: "manual", body: body === undefined ? undefined : JSON.stringify(body), headers: { ...(cookie ? { cookie } : {}), "content-type": "application/json", ...headers } });
      const set = res.headers.get("set-cookie"); if (set) cookie = set.split(";")[0];
      const t = await res.text(); let json = null; try { json = JSON.parse(t); } catch { /* page */ }
      return { headers: res.headers, body: json };
    };
    return { req, tool: (n, i = {}, role = "manager") => req("POST", `/tools/${n}`, { body: i, headers: { "x-role": role } }), arrive: async () => /sandbox=([0-9a-f]{16})/.exec((await req("GET", "/walk-in", { headers: { accept: "text/html" } })).headers.get("location"))[1] };
  };
  try {
    const a = browser(), b = browser();
    const ida = await a.arrive(); await b.arrive();
    const sb = store.sandboxes.get(ida);
    const order = sb.world.state.orders.at(-1);
    await a.tool("issue_refund", { order_number: order.number, amount: 4, reason: "Sorry" }, "support_agent");
    await a.tool("change_price", { sku: "OT-BISC-24", new_price: 0.5, reason: "you stupid idiots" }, "manager");
    const readNews = async (x) => (await x.tool("list_news", { limit: 50 })).body.data.news.filter((n) => n.edition);
    for (let i = 0; i < 150 && !(await readNews(a)).length; i++) await sleep(100);
    const mine = await readNews(a);
    assert.equal(mine.length, 1, "one edition for the desk that did things");
    assert.match(mine[0].story, /£4/);
    assert.match(mine[0].story, /shortbread biscuits/);
    assert.doesNotMatch(mine[0].story, /idiot/i, "abuse is not repeated");
    assert.equal(mine[0].section, "Local");
    // The other desk ticks too, and gets its own paper: quiet, with nothing of A's in it.
    for (let i = 0; i < 150 && !(await readNews(b)).length; i++) await sleep(100);
    const theirs = await readNews(b);
    assert.equal(theirs.length, 1);
    assert.match(theirs[0].headline, /Little to report/);
    assert.doesNotMatch(JSON.stringify(theirs), /£4|biscuits|One refund/i);
  } finally { walkIn.stop(); server.closeAllConnections(); server.close(); }
});

test("with a model voice configured it rewords the paragraphs (cleaned, never the headline); when it fails the rules' words stand", async () => {
  const { createServer } = await import("node:http");
  const { voiceFromEnv } = await import("./walk-in-voices.mjs");
  let mode = "ok";
  const seen = [];
  const srv = createServer(async (req, res) => {
    let raw = ""; for await (const c of req) raw += c; seen.push(JSON.parse(raw));
    if (mode === "fail") { res.writeHead(500); return res.end("no"); }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "The editor notes <script>alert(1)</script> a quiet refund.\n\nNothing else stirred." } }], usage: { total_tokens: 40 } }));
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const voice = voiceFromEnv({ OVERTHINK_VOICE_BASE_URL: `http://127.0.0.1:${srv.address().port}/v1`, OVERTHINK_VOICE_API_KEY: "sk-test-123456789", OVERTHINK_VOICE_MODEL: "tiny" });
  const store = new SandboxStore();
  const walkIn = createWalkIn({ store, voice, replyDelayMs: () => 0, tickMs: 1e9 });
  try {
    for (const m of ["ok", "fail"]) {
      mode = m;
      const { sandbox } = walkIn.enter("1.2.3.4");
      sandbox.walkIn.stats.refunds = 2; sandbox.walkIn.stats.refunded = 9;
      await walkIn.edition(sandbox);
      const item = sandbox.world.state.news.find((n) => n.edition);
      assert.match(item.headline, /refund/i, "the headline is the rules'");
      assert.doesNotMatch(item.story, /[<>]/);
      if (m === "ok") assert.match(item.story, /quiet refund/); else assert.match(item.story, /2 refunds|Two refunds|£9/);
    }
    assert.match(seen[0].messages[0].content, /editor of The Daily Overthinker/);
    assert.doesNotMatch(seen[0].messages[0].content, /sk-test/);
  } finally { walkIn.stop(); srv.closeAllConnections(); srv.close(); }
});

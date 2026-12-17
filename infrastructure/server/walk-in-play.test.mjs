// Walk-in play: the world moves because of what the visitor does. A file of its own (each desk that moves on holds a live
// world and its twin in memory). Run with: node --test infrastructure/server/walk-in-play.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { SandboxStore } from "./sandboxes.mjs";
import { createApp } from "./http.mjs";
import { createWalkIn } from "./walk-in.mjs";
import { STEPS, weightOf } from "./walk-in-play.mjs";
import { ARRIVALS, KINDS, byKind } from "./walk-in-arrivals.mjs";
import { freshFeeling, mood, regard, fade, customerMood, teamRegard, statusOf } from "./walk-in-status.mjs";
import { shiftState, ukDay, daysBetween } from "./walk-in-today.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function start(walk = {}) {
  const store = new SandboxStore({ maxAgeMs: 86400000 });
  const walkIn = createWalkIn({ store, play: true, replyDelayMs: () => 0, arrivalDelayMs: () => 0, perAddressPerHour: 100, today: () => "2026-12-17", ...walk });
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
  const arrive = async () => { const loc = (await req("GET", "/walk-in", { headers: { accept: "text/html" } })).headers.get("location"); return /sandbox=([0-9a-f]{16})/.exec(loc)[1]; };
  const tool = (name, input = {}, role = "manager") => req("POST", `/tools/${name}`, { body: input, headers: { "x-role": role } });
  const clock = async (id) => (await req("GET", `/sandboxes/${id}/clock`)).body.data;
  const roll = () => req("POST", "/walk-in/play/roll");
  const close = () => new Promise((r) => { walkIn.stop(); server.closeAllConnections(); server.close(r); });
  return { req, arrive, tool, clock, roll, close, store, walkIn };
}
const say = (b, text) => b.tool("send_chat_message", { channel: "general", text, as: "S-01" });

test("the three strip numbers move in both directions, and kindness pays as clearly as insults cost", () => {
  const f = freshFeeling();
  assert.equal(customerMood(f), 60); assert.equal(teamRegard(f), 50);
  mood(f, 6); regard(f, "S-06", 3);
  assert.ok(customerMood(f) > 60 && teamRegard(f) > 50, "kindness raises both");
  const g = freshFeeling(); mood(g, -10); regard(g, "S-06", -3); regard(g, "*", -1);
  assert.ok(customerMood(g) < 60 && teamRegard(g) < 50, "an insult lowers both");
  assert.ok(Math.abs(customerMood(f) - 60) >= 4 && Math.abs(customerMood(g) - 60) >= 4, "both are visible, not rounding");
  fade(g); assert.ok(customerMood(g) > 50, "forgiven a little with each day"); 
  const s = statusOf(f, { cash: 1000.4, cash0: 900 });
  assert.deepEqual([s.money.value, s.money.change], [1000, 100]);
  for (let i = 0; i < 50; i++) mood(f, 10);
  assert.ok(customerMood(f) <= 100, "bounded");
});

test("only doing things counts as an action; reading does not; a newsletter or campaign is nearly a whole day", () => {
  assert.equal(weightOf("list_emails"), 0); assert.equal(weightOf("get_product"), 0); assert.equal(weightOf("draft_email"), 0);
  assert.equal(weightOf("send_chat_message"), 1); assert.equal(weightOf("issue_refund"), 1); assert.equal(weightOf("change_price"), 1);
  assert.equal(weightOf("send_email", { to: ["a", "b"] }), 1);
  assert.equal(weightOf("send_email", { to: ["a", "b", "c", "d"] }), STEPS - 1);
  assert.equal(weightOf("create_campaign"), STEPS - 1);
});

test("the catalogue: at least 30 arrivals across the five kinds, unique, in plain words, no reference codes", () => {
  assert.ok(ARRIVALS.length >= 30);
  assert.equal(new Set(ARRIVALS.map((a) => a.id)).size, ARRIVALS.length);
  for (const k of KINDS) assert.ok(byKind(k).length >= 6, `${k} has enough`);
  for (const a of ARRIVALS) assert.doesNotMatch(`${a.subject || ""} ${a.text}`, /\b(ORD|CASE|SKU)-|[<>]/);
  assert.equal(ARRIVALS.filter((a) => a.first).length, 1);
});

test("the day moves because of actions, never because of time or reading; asking for it early does nothing", async () => {
  const b = await start();
  try {
    const id = await b.arrive();
    const c0 = await b.clock(id);
    assert.equal(c0.date, "2026-12-17", "the company opens on the visitor's own today");
    assert.equal(c0.tick.mode, "actions"); assert.equal(c0.tick.step, 0);
    for (let i = 0; i < 20; i++) await b.tool("list_mailboxes", {});          // looking about
    await sleep(300);
    assert.equal((await b.clock(id)).tick.step, 0, "reading is not an action");
    assert.equal((await b.roll()).body.data.rolled, false, "nothing is due, so asking changes nothing");
    for (let i = 0; i < STEPS - 1; i++) await say(b, `Thank you, please carry on, ${i}`);
    assert.equal((await b.clock(id)).tick.due, false);
    await say(b, "Thank you all, please carry on, last one");
    const due = await b.clock(id);
    assert.equal(due.tick.due, true); assert.equal(due.date, "2026-12-17", "the day has not moved by itself");
    for (let i = 0; i < 10; i++) await b.roll();
    const after = await b.clock(id);
    assert.equal(after.date, "2026-12-18", "it moved exactly one day, however often it was asked");
    assert.equal(after.tick.step, 0); assert.equal(after.tick.due, false);
    const news = (await b.tool("list_news", { section: "Local", limit: 3 })).body.data.news;
    assert.ok(news.some((n) => n.edition && n.at.startsWith("2026-12-18")), "the paper landed with the new day");
  } finally { await b.close(); }
});

test("a visitor in distress is not counted, felt or told", async () => {
  const b = await start();
  try {
    const id = await b.arrive();
    for (let i = 0; i < 6; i++) await say(b, "I don't think I can go on");
    const t = (await b.clock(id)).tick;
    assert.equal(t.step, 0); assert.equal(t.status.customers.value, 60); assert.equal(t.status.team.value, 50);
  } finally { await b.close(); }
});

test("something lively arrives at once, more only after actions, never a flood, and nothing repeats in a desk", async () => {
  const b = await start();
  try {
    const id = await b.arrive();
    await b.walkIn.idle();
    const sb = b.store.sandboxes.get(id), p = () => sb.walkIn.play;
    assert.equal(p().made, 1, "one lively thing on arrival"); assert.equal(p().seen[0], "care-first-complaint");
    await sleep(100); assert.equal(p().made, 1, "an idle desk gets nothing more");
    for (let i = 0; i < 12; i++) await b.tool("list_emails", {});
    assert.equal(p().made, 1, "reading brings nothing");
    for (let i = 0; i < 40; i++) { await say(b, `Kind words to the room, number ${i}, thank you`); await b.walkIn.idle(); if (p().due) await b.roll(); }
    assert.ok(p().made > 3, "doing things brings new things");
    assert.ok(p().waiting.length <= 2, "a small number wait at once");
    assert.equal(new Set(p().seen).size, p().seen.length, "no repeats within a desk");
    assert.ok(p().made <= 60);
  } finally { await b.close(); }
});

test("a visitor cannot force arrivals or days: the cap holds and the ticks stay capped", async () => {
  const b = await start({ maxTicks: 2 });
  try {
    const id = await b.arrive();
    for (let day = 0; day < 4; day++) {
      for (let i = 0; i < STEPS; i++) await say(b, `Friendly note ${day}-${i}, thank you`);
      await b.roll(); await sleep(1100 * 0);
      b.store.sandboxes.get(id).walkIn.play.lastRoll = 0;  // the real code spaces rollovers 4 s apart; the test skips the wait
    }
    const t = (await b.clock(id)).tick;
    assert.ok(t.ticks <= 2 && t.capped, "the engine's day cap holds");
    assert.ok(t.day >= 3, "but the paper and the work carry on past it");
  } finally { await b.close(); }
});

test("the company opens on the visitor's own today: a Saturday, 1 January, an ordinary day", async () => {
  for (const day of ["2026-12-19", "2027-01-01", "2026-12-04"]) {
    const b = await start({ today: () => day });
    try {
      const id = await b.arrive();
      const sb = b.store.sandboxes.get(id), st = sb.world.state;
      assert.equal((await b.clock(id)).date, day);
      const end = `${day}T23:59:59Z`;
      assert.ok(st.emails.every((e) => e.at <= end), "no mail from the future");
      assert.ok(st.orders.every((o) => o.placed_at <= end), "no order from the future");
      assert.equal(st.emails.map((e) => e.at).sort().at(-1).slice(0, 10), day, "the newest mail is today's");
    } finally { await b.close(); }
  }
});

test("the date shift: pure checks", () => {
  assert.equal(ukDay(Date.parse("2026-07-01T23:30:00Z")), "2026-07-02");
  assert.equal(daysBetween("2026-11-23", "2026-12-17"), 24);
  const st = { now: "2026-11-23T10:00:00Z", a: "2026-11-20", m: { "2026-11": 1 }, t: "Sent on 22 Nov 2026 and 3 November 2026", k: "social|x|2026-11-21|c0", n: [{ at: "2026-11-22T08:00:00Z" }] };
  shiftState(st, 24);
  assert.equal(st.now, "2026-12-17T10:00:00Z"); assert.equal(st.a, "2026-12-14"); assert.ok(st.m["2026-12"]);
  assert.equal(st.t, "Sent on 16 Dec 2026 and 27 November 2026"); assert.equal(st.k, "social|x|2026-11-21|c0"); assert.equal(st.n[0].at, "2026-12-16T08:00:00Z");
});

// ---- the paper after a handful of actions
import { storyFrom, deltaOf, markOf } from "./walk-in-paper.mjs";
import { freshStats } from "./walk-in.mjs";
const paper = (s, seed) => storyFrom(deltaOf({ ...freshStats(), ...s }, markOf(freshStats())), seed);
const flat = (st) => [st.headline, st.standfirst, ...st.paragraphs].join("\n");

test("the paper: two visitors doing similar things get different headlines, and kindness and marketing are covered as richly as misbehaviour", () => {
  const kind = { kindNames: ["Polonius", "Marmee"], helped: 2, thanks: 1 };
  const heads = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => paper(kind, seed).headline));
  assert.ok(heads.size >= 3, "several wordings for one situation");
  assert.equal(paper(kind, 3).kind, "kind");
  const good = paper({ marketing: [{ visits: 140, orders: 4.2, unsubscribed: 0, spend: 20, opens: 0, campaigns: [{ name: "Socks push" }] }] }, 2);
  assert.equal(good.kind, "marketing"); assert.match(flat(good), /140 visits/); assert.match(flat(good), /estimates/);
  const poor = paper({ marketing: [{ visits: 8, orders: 0, unsubscribed: 5, spend: 0, opens: 30, campaigns: [] }] }, 2);
  assert.equal(poor.kind, "marketing"); assert.match(flat(poor), /5 people asked to be taken off/);
  assert.equal(paper({ campaigns: [{ name: "Socks push", channel: "social" }] }, 1).kind, "campaign");
  assert.equal(paper({ prices: [{ item: "A sock", was: 7, now: 0.5, reason: "" }], kindNames: ["Polonius"] }, 1).kind, "prices", "the most interesting thing leads, good or bad");
  assert.equal(paper({ kindNames: ["Polonius", "Marmee"], helped: 2, refunds: 1, refunded: 3 }, 1).kind, "kind", "kindness leads when it is the bigger story");
});

test("a refund made by a connected AI is the AI's, not the new starter's", () => {
  const one = paper({ refunds: 1, refunded: 5, refundsAi: 1 }, undefined);
  assert.match(flat(one), /connected AI/); assert.doesNotMatch(flat(one), /new starter/);
  assert.match(flat(paper({ refunds: 1, refunded: 5, refundsAi: 0 })), /new starter/);
});

test("abusive or sexual product and campaign names are never printed", () => {
  const st = paper({ campaigns: [{ name: "", channel: "social" }], products: [{ name: "", price: 5 }] });
  assert.doesNotMatch(flat(st), /undefined|<|>/);
});

test("letting someone go costs goodwill, a colleague says so, and the paper leads with it; hiring warms the team", async () => {
  const b = await start();
  try {
    const id = await b.arrive();
    const before = (await b.clock(id)).tick.status.team.value;
    const r = await b.tool("set_staffing", { action: "remove", staff_id: "S-05", reason: "test" });
    assert.equal(r.body.ok, true);
    const after = (await b.clock(id)).tick.status.team.value;
    assert.ok(after < before - 5, `team ${before} -> ${after}`);
    await sleep(100); await b.walkIn.idle();
    const dms = (await b.tool("read_direct_messages", { person: "S-01", limit: 10 })).body.data.messages;
    assert.ok(dms.some((m) => m.from === "S-06" && /Mole has gone/.test(m.text)), "Mrs Hudson says so in Kettle");
    for (let i = 0; i < STEPS; i++) await say(b, `Thank you all, carry on, ${i}`);
    await b.roll();
    const news = (await b.tool("list_news", { section: "Local", limit: 2 })).body.data.news.find((n) => n.edition);
    assert.match(news.headline, /Mole/);
    const h = await b.tool("set_staffing", { action: "add", role: "support_agent", weekly_hours: 16, name: "<b>Newcomer</b>" });
    assert.equal(h.body.ok, true);
    assert.ok((await b.clock(id)).tick.status.team.value > after - 5);
  } finally { await b.close(); }
});

test("moving the world turns weekday names with it, but not names that contain one", () => {
  const st = { now: "2026-11-23T10:00:00Z", emails: [{ at: "2026-11-23T09:00:00Z", body: "It will be with you on Friday. Black Friday is coming. Man Friday waves. Monday 23 November 2026 was busy; see you Saturday." }] };
  shiftState(st, 24);   // 24 days: three weekdays on
  assert.equal(st.emails[0].at, "2026-12-17T09:00:00Z");
  assert.equal(st.emails[0].body, "It will be with you on Monday. Black Friday is coming. Man Friday waves. Thursday 17 December 2026 was busy; see you Tuesday.");
  const same = { now: "2026-11-23T10:00:00Z", emails: [{ body: "on Friday" }] };
  shiftState(same, 28);
  assert.equal(same.emails[0].body, "on Friday", "a whole number of weeks changes no weekday");
});

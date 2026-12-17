// A post on Mutter or Squint is answered while the visitor watches: tone, the engine's own numbers, replies about what was
// posted, colleagues, emails after an offence or a promise, and the caps. Run with: node --test infrastructure/server/walk-in-social.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { SandboxStore } from "./sandboxes.mjs";
import { createApp } from "./http.mjs";
import { createWalkIn } from "./walk-in.mjs";
import { postTone, replyCount, SCORES } from "./walk-in-social.mjs";
import { loadPlugins } from "../../simulation/simulator/plugins.mjs";
import { DATA_DIR, businessData, dataFor } from "./world-data.mjs";
import { DISTRESS_REPLY } from "./walk-in-voices.mjs";

let store, walkIn, server, base;
before(async () => {
  const plugins = loadPlugins({ only: ["events", "audience"], dataDir: DATA_DIR, biz: businessData(), products: dataFor("demo").products }).then((r) => r.plugins);
  store = new SandboxStore({ maxAgeMs: 86400000, plugins });
  walkIn = createWalkIn({ store, replyDelayMs: () => 0, perAddressPerHour: 100, socialScale: 0 });   // every step at once
  server = createApp({ store, walkIn, rateLimit: 100000 });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => { walkIn.stop(); server.closeAllConnections(); await new Promise((r) => server.close(r)); });

async function desk() {
  let cookie = null;
  const res = await fetch(base + "/walk-in", { redirect: "manual", headers: { accept: "text/html" } });
  cookie = res.headers.get("set-cookie").split(";")[0];
  const id = /sandbox=([0-9a-f]{16})/.exec(res.headers.get("location"))[1];
  const tool = async (name, input = {}, role = "manager") => (await fetch(`${base}/tools/${name}`, { method: "POST", headers: { cookie, "content-type": "application/json", "x-role": role }, body: JSON.stringify(input) })).json();
  return { id, tool, sb: store.sandboxes.get(id) };
}
const settle = async () => { await walkIn.idle(); await new Promise((r) => setTimeout(r, 20)); await walkIn.idle(); };
const repliesUnder = (sb, id) => sb.world.state.social_posts.filter((p) => p.parent === id && p.author?.kind === "customer");
const PHOTO = "apps/lib/site/photos/toad-van.jpg";

test("tone is read by plain rules", () => {
  assert.equal(postTone("Thank you to everyone who came in this week, you make this shop lovely."), "kind");
  assert.equal(postTone("We tried to teach the stockroom to sort socks. The socks escaped. Haha."), "funny");
  assert.equal(postTone("Open today"), "boring");
  assert.equal(postTone("Everything is free today. Yes, everything."), "promise");
  assert.equal(postTone("you are all stupid idiots"), "offensive");
  assert.equal(postTone("I want to end it all"), "distress");
  assert.equal(postTone("The Biscuit Tin now comes in a larger size that holds twenty-four biscuits.", { product: "p1" }), "product");
  assert.ok(replyCount("funny", 1, 1) >= replyCount("boring", 1, 1));
  assert.equal(replyCount("funny", 1, 9), 0, "the ninth post in a short while gets nobody");
  assert.ok(SCORES.offensive < SCORES.kind);
});

test("a kind post with a photo: numbers come from the engine's plan and grow, customers reply about the photo, Toad is delighted, nothing is double counted", async () => {
  const d = await desk();
  const r = await d.tool("create_social_post", { network: "squint", text: "Thank you for a lovely week. Here is Mr Toad and the van, again.", image: PHOTO });
  assert.equal(r.ok, true, JSON.stringify(r));
  await settle();
  const post = d.sb.world.state.social_posts.find((p) => p.id === r.data.id);
  assert.equal(post.quality.judge, "walk-in rules");
  assert.equal(post.quality.score, SCORES.kind, "scored by the engine's own lever");
  const a = post.audience;
  assert.ok(a.plan && a.shown, "planned at once, not only when a day rolls");
  assert.equal(a.early, true);
  assert.ok(Math.abs(a.shown.reach - a.plan.reach * a.shown.reach / a.plan.reach) < 1e-9);
  assert.ok(a.shown.reach > 0 && a.shown.reach < a.plan.reach, "a part of the plan, never more");
  assert.ok(post.likes >= Math.round(a.shown.likes));
  const replies = repliesUnder(d.sb, post.id);
  assert.ok(replies.length >= 1 && replies.length <= 3, `${replies.length} replies`);
  if (process.env.SHOW) console.log(replies.map((x) => `${x.author.name}: ${x.text}`));
  const dms = await d.tool("read_direct_messages", { person: "S-01", limit: 30 });
  assert.ok(dms.data.messages.some((m) => m.from === "S-10"), "Toad has something to say");
  // the day rolls: the first day is counted in full and replaces the first look, so it can only go up and never doubles
  const before = a.shown.reach;
  await store.advance(d.sb, d.sb.tokens[0], 1, "test");
  assert.ok(post.audience.shown.reach >= before - 1e-9);
  assert.ok(post.audience.shown.reach <= post.audience.plan.reach + 1e-6);
  assert.equal(post.audience.early, undefined);
});

test("an offensive post: low score, complaints, no repeat of the words, a colleague has a word, the paper is told only the fact", async () => {
  const d = await desk();
  const r = await d.tool("create_social_post", { network: "mutter", text: "You are all stupid idiots, buy a sock." });
  await settle();
  const post = d.sb.world.state.social_posts.find((p) => p.id === r.data.id);
  assert.equal(post.quality.score, 0);
  const said = repliesUnder(d.sb, post.id).map((x) => x.text).join(" ");
  assert.doesNotMatch(said, /idiot|stupid/i);
  assert.ok(repliesUnder(d.sb, post.id).length >= 1);
  const mail = d.sb.world.state.emails.filter((m) => /About your post/.test(m.subject));
  assert.ok(mail.length >= 1, "a customer writes in");
  assert.equal(d.sb.walkIn.stats.offensivePosts, 1);
  assert.equal(d.sb.walkIn.stats.social.at(-1).text, "", "the paper never gets the words");
});

test("a price promise: customers hold the shop to it, by email and in public, and Scrooge asks what it costs", async () => {
  const d = await desk();
  const r = await d.tool("create_social_post", { network: "mutter", text: "Everything is free today. Everything!" });
  await settle();
  const post = d.sb.world.state.social_posts.find((p) => p.id === r.data.id);
  assert.ok(repliesUnder(d.sb, post.id).some((x) => /free|holding|screenshot/i.test(x.text)));
  assert.ok(d.sb.world.state.emails.filter((m) => /free today|offer on/i.test(m.subject)).length >= 1);
  assert.equal(d.sb.walkIn.stats.promises.length, 1);
  const dms = await d.tool("read_direct_messages", { person: "S-01", limit: 30 });
  assert.ok(dms.data.messages.some((m) => m.from === "S-02"));
});

test("ten posts in a row: the engine's fatigue shrinks each one, replies dry up, the caps hold", async () => {
  const d = await desk();
  const reach = [], mine = new Set();
  for (let i = 0; i < 10; i++) {
    const r = await d.tool("create_social_post", { network: "mutter", text: `Post number ${i + 1} about our lovely socks today, come and see.` });
    await settle();
    mine.add(r.data.id);
    reach.push(d.sb.world.state.social_posts.find((p) => p.id === r.data.id).audience.plan.reach);
  }
  assert.ok(reach[9] < reach[0] * 0.5, `fatigue: ${reach.map((x) => Math.round(x)).join(",")}`);
  const all = d.sb.world.state.social_posts.filter((p) => p.author?.kind === "customer" && mine.has(p.parent));
  assert.ok(all.length <= 30, `${all.length} replies in all`);
  assert.ok(d.sb.walkIn.social.replies <= 30);
});

test("real distress in a post gets one kind fixed answer and nothing else: no numbers, nothing for the paper", async () => {
  const d = await desk();
  const r = await d.tool("create_social_post", { network: "mutter", text: "I don't want to be here any more, I want to end it all." });
  await settle();
  const post = d.sb.world.state.social_posts.find((p) => p.id === r.data.id);
  const replies = repliesUnder(d.sb, post.id);
  assert.equal(replies.length, 1);
  assert.equal(replies[0].text, DISTRESS_REPLY);
  assert.equal(post.audience, undefined);
  assert.equal((d.sb.walkIn.stats.social || []).length, 0);
});

// ---- the paper

const news = (sb) => sb.world.state.news.filter((n) => n.edition || n.piece);
const text = (items) => items.map((n) => `${n.headline}\n${n.story}`).join("\n\n");

test("three editions in a row build on each other: a lead, smaller pieces, the posted photo, a follow-up and then a correction, and it acts on the company", async () => {
  const d = await desk();
  const p = await d.tool("create_social_post", { network: "squint", text: "Thank you for a lovely week. Mr Toad and the van, once more.", image: PHOTO });
  assert.equal(p.ok, true);
  await settle();
  await walkIn.edition(d.sb);
  const e1 = news(d.sb).filter((n) => n.id.startsWith("WI-0001"));
  const lead1 = e1.find((n) => n.edition);
  assert.match(lead1.kind || lead1.headline, /./);
  assert.equal(lead1.image, PHOTO, "the photo they posted is the picture");
  assert.equal(lead1.caption, "Mr Toad has borrowed the van");
  assert.ok(e1.filter((n) => n.piece).length >= 1 && e1.filter((n) => n.piece).length <= 3, "one to three smaller pieces");
  assert.match(lead1.story, /asked for comment, said: “/, "a quote from a real character");
  // second and third editions: something else is done, and yesterday is followed up
  await d.tool("create_social_post", { network: "mutter", text: "Everything is free today. Everything!" });
  await settle();
  await walkIn.edition(d.sb);
  const e2 = news(d.sb).filter((n) => n.id.startsWith("WI-0002"));
  assert.match(e2.find((n) => n.edition).headline, /free|promise|“Free”|finance/i);
  assert.match(text(e2), /Correction|In yesterday's edition/, "the second edition corrects the first");
  assert.ok(text(e2).includes(lead1.headline.slice(0, 40)), "and names yesterday's headline");
  await walkIn.edition(d.sb);
  const e3 = news(d.sb).filter((n) => n.id.startsWith("WI-0003"));
  assert.match(text(e3), /Yesterday we reported/);
  const all = text(news(d.sb));
  assert.doesNotMatch(all, /\b(ORD|CASE|SKU)-/); assert.doesNotMatch(all, /[<>]/);
  await new Promise((r) => setTimeout(r, 50));
  // the paper acted on the company: a good first story and a bad second one each brought something
  assert.ok(d.sb.walkIn.paperActs.mails >= 2);
  assert.ok(d.sb.walkIn.paperActs.suppliers >= 1);
  assert.ok(d.sb.world.state.emails.some((m) => /Saw you in the paper|What I read in the paper/.test(m.subject)));
  assert.ok(d.sb.world.state.emails.some((m) => m.mailbox === "suppliers" && /We saw the paper/.test(m.subject)));
});

test("a letter to the press desk is answered by the editor, and printed when it is fit to print; abuse is neither printed nor encouraged", async () => {
  const d = await desk();
  const a = await d.tool("send_email", { mailbox: "press", to: ["press@overthought.example"], subject: "A letter", body: "Dear Editor, the shop would like it known that every sock is checked by hand before it leaves the building." });
  assert.equal(a.ok, true, JSON.stringify(a));
  await settle();
  if (process.env.SHOW) console.log(d.sb.world.state.emails.slice(-3).map((m) => [m.mailbox, m.folder, m.from, m.subject, m.body.slice(0, 80)]));
  assert.ok(d.sb.world.state.emails.some((m) => m.mailbox === "press" && /Editor/.test(m.from?.name || "") && /tomorrow/i.test(m.body)), "the editor answers");
  await d.tool("send_email", { mailbox: "hello", to: ["editor@overthinker.example"], subject: "Rubbish", body: "You are all stupid idiots at that paper." });
  await settle();
  await walkIn.edition(d.sb);
  const out = text(news(d.sb));
  assert.match(out, /every sock is checked by hand/);
  assert.doesNotMatch(out, /idiot|stupid/i);
  assert.equal(d.sb.walkIn.stats.letters.length, 1);
});

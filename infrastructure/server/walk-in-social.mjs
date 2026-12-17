// A post on Mutter or Squint, answered while the visitor watches. The engine already models what a post does (reach, likes,
// reposts, visits, followers, orders: simulation/simulator/audience.mjs, docs/consequences.md), but only counts it when a
// day rolls. This file makes the first part of that same response arrive over the next ten seconds or so:
//
//   1. a rules judge reads the post's tone (kind, funny, plain, boring, about a product, offensive, a price promise) and
//      records it with the engine's own `score_content` lever, so quality changes the engine's numbers, not ours;
//   2. the audience plug-in plans the post at once and `reveal()` shows a growing part of its first day: likes and reposts
//      tick up, then visits and followers. Nothing here invents a number: they are fractions of the engine's plan;
//   3. two or three customers reply under the post, in character, about what was posted (its words and its photo's
//      caption), through the usual voices (caps and fallbacks); colleagues react in Kettle; an offence or a price promise
//      brings real emails from customers; enough expected orders land in Till as real orders (the engine is told, so they
//      are not counted twice when the day rolls).
//
// Caps: at most MAX_POSTS reacted-to posts per desk, MAX_REPLIES replies in all, 3 real orders per post. Nothing else
// here costs anything: no timers except a few short ones per post, no model call except the usual voices.
import { abusive, inDistress } from "./walk-in-voices.mjs";
import { clean } from "./walk-in-paper.mjs";
import { rngFor } from "../../business/builder/world/rng.mjs";

export const MAX_POSTS = 14;      // posts per desk that get reactions; later ones still count in the engine
export const MAX_REPLIES = 30;    // customer replies in all per desk
const MAX_ORDERS = 3;             // real orders one post lands in the first seconds

// A price or giveaway the shop has now promised in public ("everything free today", "half price", "no questions asked refunds").
const PROMISE = /\b(free|for nothing|for free|£\s?0(\.00)?\b|half[- ]price|[5-9]0 ?% off|buy one get one|bogof|no questions asked|money back|everything (is |at |for |on )|lifetime guarantee)/i;
const EVERY = /\b(everything|all|every|anything|any|each|today|tonight|this weekend)\b/i;
const KIND = /\b(thank(s| you)?|grateful|love|lovely|proud|kind(ness)?|appreciate|welcome|happy|delighted|wonderful|lucky|best customers|you make|good luck|congratulations|well done)\b/i;
const FUNNY = /(ha(ha)+|lol|\bjoke|\bpun\b|knock knock|\baccidentally|\btried to|\bwhy did\b|\bsocks? (walk|run|escap|fled)|\bavalanche|poop-poop|[\u{1F602}\u{1F923}\u{1F604}])/iu;
const DULL = /^(open|we are open|new stock|hello|hi|test(ing)?|sale|monday|tuesday|wednesday|thursday|friday|saturday|sunday|good morning|post)\b/i;

/**
 * What a post is like, by rules (the visitor's words are never sent anywhere by this).
 * @param {string} text
 * @param {{caption?: string, product?: ?string}=} o `product` is the product the post names, when it does.
 * @return {"distress"|"offensive"|"promise"|"kind"|"funny"|"product"|"boring"|"plain"}
 */
export function postTone(text, { caption = "", product = null } = {}) {
  const t = String(text || "").trim();
  if (inDistress(t)) return "distress";
  if (abusive(t)) return "offensive";
  if (PROMISE.test(t) && (EVERY.test(t) || /\bfree\b/i.test(t))) return "promise";
  const words = t.split(/\s+/).filter(Boolean).length;
  if (KIND.test(t)) return "kind";
  if (FUNNY.test(t) || (caption && /!|\?/.test(t) && words >= 6)) return "funny";
  if (words < 6 || DULL.test(t)) return "boring";
  if (product) return "product";
  return "plain";
}

/** The engine's own quality lever (`score_content`, 0 to 1): the response is multiplied by 0.6 at 0, 1 at 0.5 and 1.5 at 1. */
export const SCORES = { offensive: 0, boring: 0.25, plain: 0.5, product: 0.6, promise: 0.55, kind: 0.8, funny: 0.9 };

/** How many customers answer under the post, by tone and by how well it did (the plan's own luck factor). */
export function replyCount(tone, luck = 1, repeats = 1) {
  const base = { kind: 2, funny: 3, product: 2, plain: 1, boring: 1, offensive: 2, promise: 3 }[tone] ?? 1;
  const n = base + (luck > 1.35 ? 1 : luck < 0.7 ? -1 : 0);
  // Posting again and again about nothing in particular: the fifth in a short while gets one tired reply, the ninth none.
  // (An offence or a promise is answered however often it comes: that is the point of it.)
  if (!["offensive", "promise"].includes(tone)) { if (repeats >= 9) return 0; if (repeats >= 5) return 1; }
  return Math.max(0, Math.min(3, n));
}

/** Short, steady-pace steps (ms from the post) at which the first day is shown, and how much of it. */
export const STEPS = [[900, 0.2], [2400, 0.45], [4600, 0.7], [7200, 0.9], [10000, 1]];

/**
 * @param {object} o
 * @param {object} o.store
 * @param {function(object, object): void} o.schedule The walk-in desk's reply scheduler (caps and voices live there).
 * @param {function(object): object} o.customerPerson
 * @param {function(string): object} o.staffPerson
 * @param {function(object, number): object} o.someone A customer, chosen by a number.
 * @param {function(): number} o.clock
 * @param {object=} o.captions The company's own photo captions by file name (applications/lib/site/photos/photos.json).
 * @param {number=} o.stepScale 1 normally; tests use 0 so everything happens at once.
 */
export function createSocial({ store, schedule, customerPerson, staffPerson, someone, captions = {}, clock = () => Date.now(), stepScale = 1 }) {
  const later = new Set();   // the timers on their way (tests wait on them)
  const after = (ms, fn) => new Promise((resolve) => {
    const t = setTimeout(() => { later.delete(t); try { fn(); } catch { console.warn("walk-in: a reaction to a post could not be made"); } resolve(); }, ms * stepScale);
    t.unref?.(); later.add(t);
  });
  const d = (ms) => ms * stepScale;   // a delay, in the scale the desk runs at
  const pending = new Set();
  const track = (p) => { pending.add(p); p.finally(() => pending.delete(p)); };

  /** The photo's caption from the company's own picture list (our own words), or "". */
  const captionOf = (image) => (image ? String(captions[String(image).split("/").pop()] || "") : "");

  /** Called by the desk after the visitor's `create_social_post` succeeded. */
  function onPost(sb, e) {
    const w = sb.walkIn, st = sb.world.state, stats = w.stats;
    const post = st.social_posts.find((p) => p.id === e.result?.data?.id);
    if (!post) return;
    const soc = (w.social ||= { reacted: 0, replies: 0, times: [] });
    soc.times = [...soc.times.filter((t) => clock() - t < 600000), clock()];
    const repeats = soc.times.length;
    const caption = captionOf(post.image);
    const tone = postTone(post.text, { caption, product: post.links?.product_id || null });
    if (tone === "distress") {
      // A person in real distress: one fixed kind reply (the desk's own rule), no numbers, no paper, nothing else.
      stats.distress = true;
      if (soc.replies < MAX_REPLIES) { soc.replies++; const c = someone(st, 3); if (c) schedule(sb, { person: customerPerson(c), customer: c, channel: "social", text: post.text, deliver: "social-reply", network: post.network, parent: post.id, cap: "post" }); }
      return;
    }
    if (soc.reacted >= MAX_POSTS) return;
    soc.reacted++;
    const safeText = clean(post.text, 90);
    (stats.social ||= []).push({ id: post.id, network: post.network, tone, image: post.image || null, caption, item: "", text: tone === "offensive" ? "" : safeText, repeats });
    const done = (async () => {
      const plugins = await store.plugins;
      const audience = plugins?.find?.((p) => p.name === "audience");
      const world = sb.world;
      // 1. the judge, then the engine's plan (the score must be recorded before the audience sees the post)
      sb.world.session({ role: "manager" }).call("score_content", { kind: "social_post", id: post.id, score: SCORES[tone] ?? 0.5, judge: "walk-in rules" });
      audience?.plan?.(st, sb.seed ?? 1);
      const plan = post.audience?.plan;
      if (!plan) return;
      const luck = post.audience.factors?.luck ?? 1;
      // The product the post is about, by the engine's own reading of it (its link, or the product's name in the words).
      const prod = (sb.world.products || []).find((p) => p.id === post.audience.product_id);
      const item = prod ? String(prod.name).split(",")[0] : "";
      const entry = stats.social.at(-1);
      entry.item = item;
      entry.reach = Math.round(plan.reach); entry.likes = Math.round(plan.likes); entry.luck = luck; entry.score = SCORES[tone];
      // 2. the numbers, a part at a time
      const steps = [];
      for (const [ms, fraction] of STEPS) {
        steps.push(after(ms, () => {
          if (sb.world !== world || store.sandboxes.get(sb.id) !== sb) return;
          const shown = audience?.reveal?.(st, post, fraction);
          if (!shown) return;
          post.likes = Math.max(post.likes || 0, Math.round(shown.shown.likes || 0));
          post.reposts = Math.max(post.reposts || 0, Math.round(shown.shown.reposts || 0));
          if (fraction === 1) land(sb, post, shown.firstDayShare, plan, world);
          store.record(sb, { kind: "activity", via: "walk-in", actor: { token: null, role: "world" }, tool: "audience", ok: true, changes: [`people reacted to ${post.id}`] });
        }));
      }
      // 3. the people
      const n = replyCount(tone, luck, repeats), spam = repeats >= 5 && !["offensive", "promise"].includes(tone), vars = { tone: spam ? "spam" : tone, item, caption, n: repeats };
      const line = (kind) => ({ tone, kind, post: safeText });
      for (let i = 0; i < n && soc.replies < MAX_REPLIES; i++) {
        const c = someone(st, repeats * 13 + i * 5 + 2);
        if (!c) continue;
        soc.replies++; (stats.writers ||= []).push(c.name);
        schedule(sb, { delay: d(3200 + i * 2300), person: customerPerson(c), customer: c, channel: "social", deliver: "social-reply", network: post.network, parent: post.id, event: "post_reaction", cap: "post", postText: tone === "offensive" ? "" : post.text, vars: { ...vars, n: repeats + i, slot: i }, facts: { lines: [`The shop has just put up a ${post.network} post, and you are replying under it, in public.${caption ? ` Its photo is captioned: ${caption}.` : ""} It reads as ${vars.tone}.`] } });
      }
      // colleagues
      const kettle = (id, tn) => schedule(sb, { delay: d(5000 + (id === "S-10" ? 0 : 2500)), person: staffPerson(id), channel: "chat", text: "", deliver: "staff", to: "S-01", event: "post_reaction", cap: "post", postText: tone === "offensive" ? "" : post.text, vars: { ...vars, tone: tn || vars.tone }, facts: { lines: [`The new starter has just posted on ${post.network}. It reads as ${tn || vars.tone}.${item ? ` It names ${item}.` : ""}`] } });
      if (spam) { if (repeats === 5 || repeats === 8) kettle("S-02", "spam"); }
      else if (tone === "offensive") { kettle("S-06"); kettle("S-02"); }
      else if (tone === "promise") { kettle("S-02"); kettle("S-06"); }
      else if (tone === "boring" || tone === "plain") kettle("S-02");
      else { kettle("S-10"); if (tone === "product" || plan.orders >= 0.5) kettle("S-02"); }
      // emails that follow a promise or an offence: customers write in, as a real shop would find
      const mail = (event, subject, lines, k) => { const c = someone(st, k); if (c) schedule(sb, { delay: d(8000 + k % 3 * 1500), person: customerPerson(c), customer: c, channel: "email", deliver: "email-new", subject: subject.replace("{item}", item || "my order"), event, cap: "post", vars: { item, name: c.name }, facts: { lines } }); };
      if (tone === "promise") {
        (stats.promises ||= []).push({ item, network: post.network, at: post.at });
        mail("promise_held", "Your post: free today", ["The shop's post said everything is free (or nearly) today, and you would like to hold it to that."], repeats * 3 + 1);
        mail("promise_held", "About the offer on {item}", ["You saw the shop's offer on Mutter and would like to take it up on your next order."], repeats * 3 + 2);
      } else if (tone === "offensive") {
        stats.offensivePosts = (stats.offensivePosts || 0) + 1;
        mail("post_offended", "About your post", ["The shop's latest post was rude, and you are writing in to say so."], repeats * 3 + 1);
      }
      await Promise.all(steps);
    })();
    track(done);
    return done;
  }

  /** At the last step: the engine's expected first-day orders arrive as real orders (at most MAX_ORDERS), for real customers. */
  function land(sb, post, firstShare, plan, world) {
    const a = post.audience;
    if (!a || a.landed != null || sb.world !== world) return;
    const expected = plan.orders * firstShare, u = rngFor(sb.seed ?? 1, "walk-in-social-orders", post.key || post.id).next();
    const n = Math.min(MAX_ORDERS, Math.floor(expected + u));
    a.landed = 0;
    const st = sb.world.state;
    const sku = a.product_id ? st.products?.find?.((p) => p.id === a.product_id)?.variants?.[0]?.sku : null;
    for (let i = 0; i < n; i++) {
      const c = someone(st, 977 + i * 31 + st.social_posts.length);
      const pick = sku || "OT-SOCK";
      try {
        const r = sb.world.session({ role: "customer", customer_id: c.id }).call("place_order", { items: [{ sku: pick, qty: 1 }], delivery_method: "standard", payment: { method: "card", card_number: "4242424242424242" } });
        if (r.ok) a.landed++;
      } catch { /* out of stock or such: the engine's own demand covers it when the day rolls */ }
    }
    if (a.landed) { a.shown = { ...a.shown, orders: Math.max(a.shown.orders || 0, a.landed) }; }
  }

  return { onPost, idle: async () => { for (;;) { await Promise.all([...pending]); if (!pending.size) break; } }, stop() { for (const t of later) clearTimeout(t); later.clear(); } };
}

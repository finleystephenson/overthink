// Walk-in "play": the desk moves because of what the visitor DOES, not because of the clock.
//
//   1. Days. A working day ends after a handful of meaningful actions (STEPS, default 5): replies, refunds, price changes,
//      posts, orders, stock, campaigns, messages. Reading and clicking about do not count. A newsletter or a campaign
//      counts for almost a whole day, so its results show soon after. When the day is due the page rolls it over a moment
//      after the action finished and only when nobody is part-way through typing (POST /walk-in/play/roll); if the page
//      does not (a connected AI, a closed tab) the server does it itself after FALLBACK_MS. An idle desk costs nothing:
//      there is no timer except those one-shot ones.
//   2. Things to do. One lively thing arrives within about 10 seconds; after that a few fresh things wait, and when the visitor
//      deals with one another arrives a little later. What arrives is chosen silently from what they have been doing.
//      Caps: WANT waiting at once, MAX_ARRIVALS per desk, LAPSE_AFTER actions before a matter lapses.
//   3. Feelings. Customers and colleagues react to what was done (walk-in-status.mjs holds the documented formulas).
//
// The visitor cannot fake any of it: every number is worked out here from tool results the engine accepted, and the
// only thing the page may ask for is "roll the day", which does nothing unless the server already says it is due.
import { push } from "./inbox.mjs";
import { ARRIVALS, KINDS, words } from "./walk-in-arrivals.mjs";
import { classify, inDistress } from "./walk-in-voices.mjs";
import { clean } from "./walk-in-paper.mjs";
import { freshFeeling, mood, regard, fade, statusOf } from "./walk-in-status.mjs";

export const STEPS = 5;              // meaningful actions that end a working day
const WANT = 2;                      // fresh things kept waiting
const LAPSE_AFTER = 6;               // actions after which an unanswered matter lapses (and counts a little against you)
const MAX_ARRIVALS = 60;             // per desk, for ever
const MAX_EDITIONS = 60;             // papers per desk (rollovers past the engine's cap still print one)
const FALLBACK_MS = 20000;           // the server rolls a due day itself after this
const MIN_DAY_MS = 4000;             // two rollovers are never closer than this
const READ = /^(list|get|read|search|check|compare|payment|delivery|verify)_/;
// Tools that write something but are not "doing the job": drafts, reactions, the world's own plumbing, card edits.
const NOT_AN_ACTION = /^(draft_email|update_draft|delete_draft|delete_email|forward_email|mark_email|react_to_chat_message|like_social_post|repost_social_post|score_content|advance_day|advance_time|add_world_event|edit_world_event|cancel_world_event|set_world_settings|deliver_\w+|add_synthetic_person|note_synthetic_person|stock_history|ledger_search|web_sessions|price_history|social_stats|business_snapshot|receive_meeting_request|update_contact_card|create_customer)$/;
const PRAISE = ["Overthought & Co sorted my problem before I had finished being annoyed about it. I am telling everyone I know. All four of them.", "A shop that apologised properly. I did not know they still made those.", "Somebody at Overthought & Co wrote back like they meant it. Five stars, and a small tear.", "Best customer service I have had this year, and I include the dentist."];
const CHANNEL_OWNER = { general: "S-06", orders: "S-04", stockroom: "S-05", customers: "S-06", money: "S-02" };

export const freshPlay = (seed = 1) => ({ seed, steps: 0, actions: 0, reads: 0, day: 0, due: false, dueAt: 0, lastRoll: 0, mix: Object.fromEntries(KINDS.map((k) => [k, 0])), seen: [], waiting: [], made: 0, inflight: 0, lastKind: null, feel: freshFeeling(), cash0: null, mailsToday: 0, results: null, editions: 0, lowPrice: null });

// A small seeded generator (mulberry32) so two visitors get different things and one visitor's desk is repeatable.
function rnd(p) { p.seed = (p.seed + 0x6D2B79F5) >>> 0; let t = p.seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const seedOf = (id) => { let h = 2166136261; for (const ch of String(id)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };

/** How many of a day's steps one action is worth. Reading and clicking about: none. */
export function weightOf(tool, input = {}) {
  if (!tool || READ.test(tool) || NOT_AN_ACTION.test(tool)) return 0;
  if (tool === "create_campaign" || (tool === "send_email" && Array.isArray(input.to) && input.to.length > 3)) return STEPS - 1;
  return 1;
}

/**
 * @param {object} k
 * @param {object} k.store The SandboxStore.
 * @param {function(): number} k.clock
 * @param {function(): number} k.replyDelayMs How long a person takes (tests use 0).
 * @param {function(object): Promise<void>} k.edition Writes the day's paper (walk-in.mjs).
 * @param {function(object, number): object} k.someone A customer picked by number (walk-in.mjs).
 * @param {number=} k.steps @param {number=} k.maxTicks
 */
export function createPlay({ store, clock, replyDelayMs, edition, someone, steps = STEPS, maxTicks = 20, arrivalDelayMs = () => 4000 + Math.random() * 5000 }) {
  const timers = new Map();   // sandbox id -> one-shot fallback timer
  const later = new Set();    // arrivals on their way (tests wait on them)

  const live = (sb, world) => sb.world === world && store.sandboxes.get(sb.id) === sb;
  const as = (sb, role, tool, input) => sb.world.session({ role }).call(tool, input);
  const cashOf = (sb) => Number(as(sb, "manager", "business_snapshot", {}).data?.cash ?? 0);

  function init(sb) {
    const w = sb.walkIn;
    w.play = freshPlay(seedOf(sb.id)); w.play.seed0 = w.play.seed;
    w.play.cash0 = cashOf(sb);
    rosterNotes(sb);
    schedule(sb, true);
  }
  /** Who works here and for how many hours (from the engine), so a change of staffing can be told in names and compared. */
  function rosterNotes(sb) {
    const p = sb.walkIn.play, r = as(sb, "manager", "list_staff", {});
    p.names = {}; p.hours = {};
    for (const x of r.data?.team || []) { p.names[x.id] = x.name; p.hours[x.id] = x.plan_weekly_hours; }
  }
  /** "Start again": a new play record; the first lively thing comes again. */
  function reset(sb) {
    clearTimeout(timers.get(sb.id));
    const keep = sb.walkIn.play;
    sb.walkIn.play = freshPlay(seedOf(sb.id) ^ ((keep?.day || 0) + 1)); sb.walkIn.play.seed0 = sb.walkIn.play.seed;
    sb.walkIn.play.cash0 = cashOf(sb);
    rosterNotes(sb);
    schedule(sb, true);
  }

  // ---- what to send ------------------------------------------------------------------------------------------------
  /** Which kind arrives next: what the visitor has been doing, plus a floor so nothing ever dries up; never the same twice in a row if another is near. */
  function chooseKind(p) {
    const base = 0.35;
    const weights = KINDS.map((k) => (p.mix[k] + base) * (k === p.lastKind ? 0.45 : 1));
    let r = rnd(p) * weights.reduce((a, b) => a + b, 0);
    for (let i = 0; i < KINDS.length; i++) { r -= weights[i]; if (r <= 0) return KINDS[i]; }
    return KINDS[0];
  }
  function chooseArrival(sb, first) {
    const p = sb.walkIn.play;
    const stats = sb.walkIn.stats || {};
    const usable = (a) => !(a.needsLowPrice && !p.lowPrice) && !(a.needs === "refunds" && !(stats.refunds > 0)) && !(a.needs === "rude" && !((stats.insultedCustomers || []).length || (stats.insultedStaff || []).length));
    if (first) return ARRIVALS.find((a) => a.first);
    const kind = chooseKind(p);
    let pool = ARRIVALS.filter((a) => a.kind === kind && !p.seen.includes(a.id) && usable(a) && !a.first);
    if (!pool.length) pool = ARRIVALS.filter((a) => !p.seen.includes(a.id) && usable(a) && !a.first);   // this kind is used up: anything fresh
    if (!pool.length) { p.seen = []; pool = ARRIVALS.filter((a) => a.kind === kind && usable(a) && !a.first); }   // everything seen: start the list again
    return pool[Math.floor(rnd(p) * pool.length)];
  }
  /** The desk's own names for the {braces}. */
  function varsFor(sb) {
    const st = sb.world.state, p = sb.walkIn.play;
    const c = someone(st, Math.floor(rnd(p) * 1000)), c2 = someone(st, Math.floor(rnd(p) * 1000) + 3);
    const skus = Object.values(sb.world.index?.skus || {}).filter((x) => x.item?.price && x.product?.status !== "discontinued");
    const pick = skus.length ? skus[Math.floor(rnd(p) * skus.length)] : null;
    const sup = st.suppliers?.[Math.floor(rnd(p) * (st.suppliers?.length || 1))];
    const low = p.lowPrice;
    return {
      customer: c, name: c?.name || "A customer", name2: c2?.name || "Another customer",
      item: String(pick?.item?.name || pick?.product?.name || "a sock").split(",")[0], price: pick?.item?.price ?? "",
      supplier: sup?.name || "Hollin Bakehouse", supplierslug: String(sup?.name || "hollin").toLowerCase().replace(/[^a-z]+/g, "-"),
      cash: Math.round(cashOf(sb)).toLocaleString("en-GB"), list: String(st.customers.filter((x) => x.marketing_opt_in !== false).length),
      lowitem: low?.item || "a product", lowprice: low ? Number(low.now).toFixed(2) : "", lowsku: low?.sku || null,
    };
  }

  /** Puts an arrival where a person would find it. Returns what to track, or null. */
  function deliver(sb, a) {
    const st = sb.world.state, p = sb.walkIn.play, v = varsFor(sb), t = words(a, v);
    const cust = a.to === "customer" ? v.customer : null;
    if (a.to === "customer" && !cust) return null;
    let r;
    if (a.via === "mail") r = as(sb, "world", "deliver_email", { customer_id: cust.id, subject: t.subject, body: t.text, topic: "arrival" });
    else if (a.via === "ext") r = as(sb, "world", "deliver_email", { from_name: t.from.name, from_address: t.from.address, mailbox: t.from.mailbox, subject: t.subject, body: t.text });
    else if (a.via === "chat") r = as(sb, "manager", "send_chat_message", { as: a.from, to: "S-01", text: t.text });
    else if (a.via === "mutter") r = as(sb, "world", "deliver_social_post", { network: "mutter", kind: "post", customer_id: cust.id, mentions_shop: true, text: t.text.slice(0, 1900) });
    else if (a.via === "web") {
      const m = push(st, sb.inbox, { text: t.text, channel: "web", customer_id: cust.id });
      store.record(sb, { kind: "inbox.message", actor: { token: null, role: null }, via: "walk-in", message: { id: m.id, text: m.text, channel: m.channel } });
      r = { ok: true };
    }
    if (!r?.ok) return null;
    if (a.event) as(sb, "manager", "add_world_event", { template: a.event, duration_days: 7 });   // a decision with a real trade-off
    if (a.buys && v.lowsku) buy(sb, cust, v.lowsku, a.buys);   // they really do order: the engine prices it at today's price
    p.made++; p.seen.push(a.id); p.lastKind = a.kind; p.lastArrivalAt = clock(); p.readsAt = p.reads;
    const item = { id: a.id, kind: a.kind, customer: cust?.id || null, staff: a.to !== "customer" ? a.to : null, tools: a.tools || [], at: p.actions, reward: !!a.reward };
    p.waiting.push(item);
    store.record(sb, { kind: "activity", via: "walk-in", actor: { token: null, role: "world" }, tool: "arrival", ok: true, changes: [`something arrived: ${a.id}`] });
    store.save(sb);
    return item;
  }
  /** A customer places a small real order (the engine prices it): money coming in because they were looked after. */
  function buy(sb, cust, sku, qty) {
    try {
      const s = sb.world.session({ role: "customer", customer_id: cust.id });
      return s.call("place_order", { items: [{ sku, qty }], delivery_method: "standard", payment: { method: "card", card_number: "4242424242424242" } });
    } catch { return null; }
  }

  /** Arranges the next arrival after a short while, if the desk wants one. Triggered by action, never by the clock. */
  function schedule(sb, first = false) {
    const p = sb.walkIn.play;
    if (!p || p.inflight || p.made >= MAX_ARRIVALS || (!first && p.waiting.length >= WANT)) return;
    p.inflight++;
    const world = sb.world;
    const done = new Promise((resolve) => {
      setTimeout(() => {
        try {
          if (live(sb, world)) { const a = chooseArrival(sb, first); if (a) deliver(sb, a); }
        } catch { console.warn("walk-in: something could not arrive"); } finally { if (sb.world === world) p.inflight = Math.max(0, p.inflight - 1); resolve(); }
      }, first ? Math.min(arrivalDelayMs(), 9000) : Math.min(7000, replyDelayMs() + 1500));
    });
    later.add(done);
    done.finally(() => later.delete(done));
  }

  // ---- what an action does -----------------------------------------------------------------------------------------
  const bump = (p, kind, n = 1) => { for (const k of KINDS) p.mix[k] *= 0.93; p.mix[kind] += n; };

  /** Who an action was for, by what the engine recorded: customers and colleagues touched. */
  function touched(sb, e, plan) {
    const out = { customers: new Set(), staff: new Set() };
    if (plan?.customer) out.customers.add(plan.customer.id);
    if (plan?.person?.kind === "staff") out.staff.add(plan.person.id);
    if (e.message?.customer_id) out.customers.add(e.message.customer_id);
    return out;
  }

  /**
   * Called for every tool the visitor runs (after the fallout rules) and for every answer they give in Front Desk.
   * @param {object} e { tool, input, result } | { message, text } (an inbox reply)
   * @param {?object} plan The walk-in's plan for who answers, when there is one.
   */
  function afterAction(sb, e, plan) {
    const p = sb.walkIn.play;
    if (!p) return;
    const tool = e.tool || "inbox_reply";
    if (e.tool && READ.test(e.tool)) {
      // Looking about: not an action, but it says what sort of visitor this is. A nosy visitor who has run out of things to look at
      // is given an odd discovery (never faster than one every 10 s, and only when nothing is waiting).
      p.reads++; if (sb.walkIn.stats) sb.walkIn.stats.reads = (sb.walkIn.stats.reads || 0) + 1;
      bump(p, "nosy", 0.04);
      if (!p.waiting.length && p.reads - (p.readsAt || 0) >= 14 && clock() - (p.lastArrivalAt || 0) > 10000) { p.readsAt = p.reads; bump(p, "nosy", 1.5); schedule(sb); }
      return;
    }
    const weight = e.tool ? (e.result?.ok ? weightOf(e.tool, e.input) : 0) : 1;
    if (!weight) return;
    const text = String(plan?.text || e.input?.text || e.input?.body || "");
    if (text && inDistress(text)) return;      // a person in distress is not a data point: nothing is counted, felt or told
    effects(sb, e, plan, text);
    p.actions++;
    resolve(sb, e, plan);
    lapse(sb);
    p.steps += weight;
    if (p.steps >= steps && !p.due) { p.due = true; p.dueAt = clock(); fallback(sb); }
    schedule(sb);
    store.save(sb);
  }

  /** Mood, regard and what the visitor seems to be about, all from the action. */
  function effects(sb, e, plan, text) {
    const p = sb.walkIn.play, f = p.feel, d = e.result?.data || {}, i = text ? classify(text) : null, tool = e.tool || "inbox_reply";
    const custAnswer = plan?.person?.kind === "customer" && !plan.facts?.refunded && plan.deliver !== "social-reply" || (plan?.person?.kind === "customer" && plan.deliver === "social-reply");
    if (custAnswer && i) {
      if (i.rude) { mood(f, -10); regard(f, "S-06", -3); regard(f, "*", -1); bump(p, "trouble", 2); }
      else if (i.curt) { mood(f, -1); bump(p, "trouble", 0.3); }
      else {
        mood(f, 4 + (i.apology || i.offers ? 2 : 0)); regard(f, "S-06", 1); bump(p, "care", 1.5);
        const nm = clean(plan.customer?.name, 40), kn = sb.walkIn.stats.kindNames;
        if (nm && !kn.includes(nm) && kn.length < 20) kn.push(nm);   // names only, for the paper; never the visitor's words
      }
    } else if (plan?.person?.kind === "staff" && i && tool === "send_chat_message") {
      const polite = !i.curt || /\b(thanks?|please|sorry|cheers)\b/i.test(text);
      if (i.rude) { regard(f, plan.person.id, -3); regard(f, "*", -1); bump(p, "trouble", 2); }
      else if (polite) { regard(f, plan.person.id, 2); bump(p, "care", 0.6); }
      if (plan.person.id === "S-10") bump(p, "marketing", 0.4);
      if (plan.person.id === "S-02" || plan.person.id === "S-09") bump(p, "boss", 0.5);
    }
    if (tool === "issue_refund" || tool === "add_goodwill_credit") {
      f.refundsToday++;
      if (f.refundsToday <= 4) { mood(f, 3); bump(p, "care", 1.2); } else bump(p, "trouble", 0.8);
      if (f.refundsToday === 6) regard(f, "S-02", -3);
    } else if (tool === "change_price" && Number(d.new_price) > 0) {
      const was = Number(d.old_price), now = Number(d.new_price), low = now < was * 0.5 || now < 1, high = now >= was * 2;
      if (low) { mood(f, 2); regard(f, "S-02", -3); regard(f, "S-09", -1); bump(p, "trouble", 1.5); bump(p, "boss", 0.5); p.lowPrice = { item: String(e.input?.item || sbItem(sb, d.sku)), sku: d.sku, now, was }; }
      else if (high) { mood(f, -5); regard(f, "S-02", 1); regard(f, "S-06", -1); bump(p, "boss", 1.5); bump(p, "trouble", 0.6); }
      else bump(p, "boss", 1);
      if (!low && p.lowPrice?.sku === d.sku) p.lowPrice = null;      // put right: nobody holds you to it
    } else if (tool === "create_purchase_order" || tool === "approve_purchase_order") { regard(f, "S-09", 2); regard(f, "S-05", 1); bump(p, "boss", 1.5); sb.walkIn.stats.restocks = (sb.walkIn.stats.restocks || 0) + 1; }
    else if (tool === "create_campaign") { (sb.walkIn.stats.campaigns ||= []).push({ name: clean(e.input?.name, 50) || "A campaign", channel: String(e.input?.channel || "") }); regard(f, "S-10", 2); if (Number(e.input?.monthly_spend) > 1500) regard(f, "S-02", -2); bump(p, "marketing", 3); }
    else if (tool === "update_campaign" || tool === "end_campaign" || tool === "set_marketing_budget" || tool === "create_social_post" || tool === "send_outreach") bump(p, "marketing", 1.2);
    else if (tool === "send_email" && Array.isArray(e.input?.to) && e.input.to.length > 3) { bump(p, "marketing", 3); p.mailsToday++; if (p.mailsToday > 2) { mood(f, -3); } regard(f, "S-10", 1); }
    else if (["launch_product", "create_product", "discontinue_product", "create_task", "adjust_stock", "apply_supplier_change", "receive_purchase_order", "approve_large_refund"].includes(tool)) bump(p, "boss", 1);
    else if (tool === "set_staffing") staffing(sb, e, f, p);
    else if (tool === "cancel_order" || tool === "escalate") bump(p, "trouble", 0.8);
  }
  /**
   * Who works here is a big decision. The engine changes the rota (workload, how fast customers are answered); here the
   * team's feelings follow, a colleague says so in Kettle, and the paper tells it. Pay cannot be changed in this engine,
   * so there is no pay control anywhere.
   */
  function staffing(sb, e, f, p) {
    const act = e.input?.action, id = e.input?.staff_id, stats = sb.walkIn.stats, name = clean(p.names?.[id] || e.input?.name, 40) || "a colleague";
    bump(p, "boss", 2);
    let line = null;
    if (act === "remove" && id in f.team) {
      regard(f, id, -10); regard(f, "*", -2); regard(f, "S-06", -2); mood(f, -2);
      (stats.staffing ||= []).push({ action: "let_go", name });
      line = `${name} has gone. I would like you to know that people noticed, and that the rota did not.`;
    } else if (act === "add") {
      regard(f, "*", 1); mood(f, 1);
      (stats.staffing ||= []).push({ action: "hired", name: clean(e.input?.name, 40) || "a new colleague" });
      line = `I hear we have somebody new. The phones will be glad, and so shall I, once I have found them a chair.`;
    } else if (act === "hours" && id in f.team) {
      const was = p.hours?.[id], now = Number(e.input?.weekly_hours);
      if (Number.isFinite(now)) { p.hours[id] = now; if (was && now < was) { regard(f, id, -2); regard(f, "*", -1); line = `${name}'s hours are down. I shall say nothing, loudly.`; } else if (was && now > was) regard(f, id, 1); }
      (stats.staffing ||= []).push({ action: "hours", name });
    }
    if (line) { const who = id === "S-06" ? "S-07" : "S-06"; const world = sb.world; setTimeout(() => { if (live(sb, world)) as(sb, "manager", "send_chat_message", { as: who, to: "S-01", text: line }); }, Math.min(2500, replyDelayMs() + 700)); }
  }
  const sbItem = (sb, sku) => String(sb.world.index?.skus?.[sku]?.item?.name || "a product").split(",")[0];

  /** An arrival is dealt with when the visitor writes to who it was for, or uses a tool that settles it. */
  function resolve(sb, e, plan) {
    const p = sb.walkIn.play, who = touched(sb, e, plan);
    const done = p.waiting.filter((w) => (w.customer && who.customers.has(w.customer)) || (w.staff && who.staff.has(w.staff)) || (e.tool && w.tools.includes(e.tool)));
    for (const w of done) {
      p.waiting.splice(p.waiting.indexOf(w), 1);
      if (w.staff) regard(p.feel, w.staff, 1);
      if (w.customer && w.kind === "care") reward(sb, w, e, plan);
      if (w.customer && w.kind === "trouble" && plan?.text && !classify(plan.text).rude && !classify(plan.text).curt) mood(p.feel, 2);
    }
    p.dealt = (p.dealt || 0) + done.length;
  }
  /** Kindness pays: a tricky customer answered well may say so in public, and may order again. Never when they were treated badly. */
  function reward(sb, w, e, plan) {
    const p = sb.walkIn.play, i = classify(String(plan?.text || e.input?.text || e.input?.body || ""));
    if (i.rude || i.curt) return;
    mood(p.feel, 2); regard(p.feel, "S-06", 1);
    const world = sb.world, c = sb.world.state.customers.find((x) => x.id === w.customer);
    if (!c) return;
    const r = rnd(p);
    setTimeout(() => {
      if (!live(sb, world)) return;
      try {
        if (r < 0.55) sb.walkIn.stats.thanks = (sb.walkIn.stats.thanks || 0) + 1;
        if (r < 0.55) as(sb, "world", "deliver_social_post", { network: "mutter", kind: "post", customer_id: c.id, mentions_shop: true, text: PRAISE[Math.floor(rnd(p) * PRAISE.length)] });
        else { const sku = Object.keys(sb.world.index?.skus || {}).find((k) => (sb.world.index.skus[k].item?.price || 99) <= 20 && (sb.world.index.skus[k].item?.stock || 0) > 5); if (sku) buy(sb, c, sku, 1); }
        store.save(sb);
      } catch { /* a kindness that cannot be rewarded is still a kindness */ }
    }, Math.min(2500, replyDelayMs() + 600));
  }
  /** Matters nobody dealt with for a while lapse; a customer left waiting costs a little. */
  function lapse(sb) {
    const p = sb.walkIn.play;
    for (const w of p.waiting.slice()) {
      if (p.actions - w.at < LAPSE_AFTER) continue;
      p.waiting.splice(p.waiting.indexOf(w), 1);
      if (w.customer && p.feel.lapsedToday < 3) { p.feel.lapsedToday++; mood(p.feel, -1); }
    }
  }

  // ---- the day rolls over --------------------------------------------------------------------------------------------
  function fallback(sb) {
    clearTimeout(timers.get(sb.id));
    const t = setTimeout(() => { roll(sb).catch(() => {}); }, FALLBACK_MS);
    t.unref?.();
    timers.set(sb.id, t);
  }
  /** Moves the day on if (and only if) the server says it is due. Safe to call from the page as often as it likes. */
  async function roll(sb) {
    const w = sb.walkIn, p = w?.play;
    if (!p || !p.due || w.ticking || clock() - p.lastRoll < MIN_DAY_MS) return { rolled: false };
    w.ticking = true;
    clearTimeout(timers.get(sb.id));
    try {
      const before = markResults(sb);
      if (w.ticks < maxTicks) { await store.advance(sb, sb.tokens[0], 1, "walk-in"); w.ticks++; }
      if (store.sandboxes.get(sb.id) !== sb) return { rolled: false };
      p.results = collectResults(sb, before);
      if (p.results) (sb.walkIn.stats.marketing ||= []).push({ visits: p.results.visits, orders: p.results.orders, unsubscribed: p.results.unsubscribed, spend: p.results.spend, opens: p.results.opens, campaigns: p.results.campaigns.map((c) => ({ name: clean(c.name, 50) })) });
      if (p.results && (p.results.unsubscribed || 0) > 0) mood(p.feel, -Math.min(4, p.results.unsubscribed));
      if (p.editions < MAX_EDITIONS) { p.editions++; await edition(sb); }
      fade(p.feel); p.mailsToday = 0;
      p.day++; p.steps = 0; p.due = false; p.lastRoll = clock();
      if (p.results?.toadLine) as(sb, "manager", "send_chat_message", { as: "S-10", to: "S-01", text: p.results.toadLine });
      schedule(sb);
      store.save(sb);
      return { rolled: true };
    } catch { console.warn("walk-in: a day could not be rolled over"); return { rolled: false }; } finally { w.ticking = false; }
  }

  /** What the visitor's marketing had produced before this day moved (so the day's own results are the difference). */
  function markResults(sb) {
    const st = sb.world.state;
    return { camps: Object.fromEntries((st.campaigns || []).filter((c) => c.source === "tool").map((c) => [c.id, { v: c.visits || 0, o: c.orders_attributed || 0, s: c.spend_to_date || 0 }])), items: Object.fromEntries([...st.emails, ...st.social_posts].filter((x) => x.audience?.shown).map((x) => [x.id, { ...x.audience.shown }])) };
  }
  /** Visits, orders, money, unsubscribes that this day's rules produced from the visitor's own marketing: read from the engine's own records. */
  function collectResults(sb, before) {
    const st = sb.world.state;
    const out = { visits: 0, orders: 0, revenue: 0, spend: 0, opens: 0, unsubscribed: 0, campaigns: [], mails: 0, posts: 0 };
    for (const c of (st.campaigns || []).filter((x) => x.source === "tool")) {
      const b = before.camps[c.id] || { v: 0, o: 0, s: 0 };
      const row = { name: c.name, channel: c.channel, visits: (c.visits || 0) - b.v, orders: (c.orders_attributed || 0) - b.o, spend: Math.round(((c.spend_to_date || 0) - b.s) * 100) / 100, code: c.code || null };
      if (row.visits || row.orders || row.spend) { out.campaigns.push(row); out.visits += row.visits; out.orders += row.orders; out.spend += row.spend; }
    }
    for (const x of [...st.emails, ...st.social_posts]) {
      const a = x.audience?.shown;
      if (!a || !mine(x)) continue;
      const b = before.items[x.id] || {};
      const dv = (a.visits || 0) - (b.visits || 0), dord = (a.orders || 0) - (b.orders || 0), dr = (a.revenue || 0) - (b.revenue || 0);
      out.visits += dv; out.orders += dord; out.revenue += dr;
      if (x.audience.kind === "marketing_email") { out.mails++; out.fatigue = Math.max(out.fatigue || 0, x.audience.fatigue_extra_mails || 0); out.opens += (a.opens || 0) - (b.opens || 0); if (!b.recipients) out.unsubscribed += x.audience.unsubscribed || 0; } else out.posts++;
    }
    out.visits = Math.round(out.visits); out.orders = Math.round(out.orders * 10) / 10; out.revenue = Math.round(out.revenue + out.orders * 0); out.spend = Math.round(out.spend);
    out.opens = Math.round(out.opens);
    if (!out.visits && !out.spend && !out.mails && !out.posts) return null;
    const bits = [];
    if (out.campaigns.length) bits.push(`${out.campaigns.map((c) => c.name).slice(0, 2).join(" and ")} cost £${out.spend} and brought ${out.visits} visits`);
    else bits.push(`yesterday's sending brought ${out.visits} visits`);
    if (out.opens) bits.push(`${out.opens} people opened the email`);
    if (out.unsubscribed) bits.push(`${out.unsubscribed} asked to come off the list`);
    bits.push(out.orders >= 1 ? `about ${Math.round(out.orders)} order${Math.round(out.orders) === 1 ? "" : "s"}` : "not an order yet");
    // What the engine's own rules say about it (docs/consequences.md): mailing more than twice a fortnight tires readers; each extra pound
    // of spend buys less than the one before. Said only when it applies.
    const live = (st.campaigns || []).filter((c) => c.source === "tool" && !c.ended).reduce((n, c) => n + (c.monthly_spend || 0), 0);
    if (out.fatigue > 0) bits.push("that is more mail than readers like in a fortnight, and fewer opened it");
    if (live >= 1000) bits.push(`at £${Math.round(live)} a month each extra pound buys less than the last`);
    out.toadLine = `The figures are in. ${bits.join("; ")}. ${out.orders >= 1 && !out.unsubscribed ? "I take it all as a personal compliment." : "I have taken it quite well."}`;
    return out;
  }
  /** Marketing the visitor made themselves: an email from the marketing or any box that went to several people, or a post by the shop. */
  const mine = (x) => x.audience?.kind === "marketing_email" ? (x.to || []).length > 3 : x.audience?.kind === "social_post";

  // ---- what the page reads ------------------------------------------------------------------------------------------
  /** Everything the strip and the menu-bar day need, in one small object. */
  function info(sb) {
    const w = sb.walkIn, p = w?.play;
    if (!p) return null;
    return { mode: "actions", step: Math.min(p.steps, steps), steps, due: p.due, day: p.day, ticks: w.ticks, max: maxTicks, capped: w.ticks >= maxTicks, running: false, status: statusOf(p.feel, { cash: cashOf(sb), cash0: p.cash0 }), waiting: p.waiting.length };
  }

  return {
    init, reset, afterAction, roll, info, weightOf,
    stop() { for (const t of timers.values()) clearTimeout(t); timers.clear(); },
    idle: async () => { while (later.size) await Promise.all([...later]); },
  };
}

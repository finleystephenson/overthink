// Walk-in mode: a member of the public opens one address and is inside the company's sandbox desktop on their first
// day, with no install and no sign-up. This file is the logic; infrastructure/server/http.mjs does the HTTP.
//
//   - enter(): a private sandbox per visitor, made on arrival, first-day content already waiting (walk-in-seed.mjs).
//     The owner token lives in an HttpOnly, SameSite=Strict cookie, so page scripts (and anything injected into a page)
//     can never read it. It is the same token as everywhere else (ot_<sandbox>_<secret>, hashed on the server); only
//     the way it travels differs. It does not reach /mcp (a connected AI uses a key from the sandbox, as always).
//   - Limits: the store's sandbox cap and expiry apply as ever; on top, a limit on new sandboxes per address per hour.
//     When the office is full the visitor gets a friendly page, not an error.
//   - afterTool() / afterInboxReply(): when the visitor writes to someone inside the sandbox, that person answers after
//     a short delay (walk-in-voices.mjs), and where it should the business changes (a refund thanks, an upset customer
//     posts on Mutter). Nothing ever leaves the sandbox: the only outside call this file can cause is the optional
//     model endpoint the server's owner configured, and it is handed only words and facts about the person replying.
import { push } from "./inbox.mjs";
import { seedFirstDay, plainOrder } from "./walk-in-seed.mjs";
import { worldFromState } from "./world-data.mjs";
import { readFileSync } from "node:fs";
import { deltaOf, markOf, newsItem, pieceItem, piecesFrom, storyFrom, clean } from "./walk-in-paper.mjs";
import { daysBetween, dropOldSeason, shiftState, ukDay } from "./walk-in-today.mjs";
import { createPlay } from "./walk-in-play.mjs";
import { createSocial } from "./walk-in-social.mjs";
import { shareableName, reactionPlans } from "./walk-in-invent.mjs";
import { classify, customerPool, mutterLine, plainCodes, rulesVoice, inDistress, DISTRESS_REPLY, abusive } from "./walk-in-voices.mjs";

export const COOKIE = "ot_walkin";
// The room each channel's reply usually comes from (who "owns" it, business/data/staff.json), first one that is not the sender.
const CHANNEL_OWNERS = { general: ["S-06", "S-04", "S-10"], orders: ["S-04", "S-07", "S-05"], stockroom: ["S-05", "S-09", "S-04"], customers: ["S-06", "S-07", "S-08"], money: ["S-02", "S-03"] };
const STAFF_JOBS = { "S-02": "Finance", "S-03": "Bookkeeping", "S-04": "Deliveries and dispatch", "S-05": "Stock room", "S-06": "Customer service lead", "S-07": "Customer service", "S-08": "Customer service", "S-09": "Buying", "S-10": "Marketing", "S-11": "Fix Club bench" };
// Each person's manner, short enough for a prompt: taken from who they are in business/data/team.json ("why"), the
// history in staff-history.json ("others_say", "since") and the way their rules-voice lines already sound.
const MANNER = {
  "S-06": "Calm, sharp-eyed and exact; notices things before they are said; quietly firm, trains the others on complaints.",
  "S-07": "Jovial, warm and a little old-fashioned; cheerful on the phone, customers believe him; calls people 'bless you'.",
  "S-08": "Modest, kind and anxious to help; would apologise to a parcel; stays kind to people who are not kind to her.",
  "S-02": "Curt, dry and brisk; counts pennies and will tell you the price of a biscuit; distrusts surprises and spending.",
  "S-03": "Meek, polite and eager to please; never complains, which worries everyone; defers to Mr Scrooge.",
  "S-04": "Precise to the minute about times; has never said 'around lunchtime'; proud of dispatch.",
  "S-05": "Shy, quiet and apologetic; knows where everything is and says sorry for it.",
  "S-09": "Practical and list-minded; believes in a spare of everything.",
  "S-10": "Over-excited and vain about his campaigns; always about to make everyone famous; boastful, loves a new craze.",
  "S-11": "Terse and a little cross, especially about plastic; speaks in short sentences.",
};
// Customers take a manner from the kind of customer they are in business/data/characters.json, and the book they come from.
const KIND_MANNER = { complains: "quick to complain, formal, keeps a grievance", regular: "a loyal regular, friendly and chatty", gift: "buys presents, hopeful and a little hurried", returns_a_lot: "sends things back, apologetic but firm", business: "brisk, buying for a business" };
let characters = null;
function customerManner(name) {
  try {
    characters ||= new Map(JSON.parse(readFileSync(new URL("../../business/data/characters.json", import.meta.url), "utf8")).map((c) => [c.name, c]));
  } catch { characters = new Map(); }
  const c = characters.get(name);
  if (!c) return "";
  return `${KIND_MANNER[c.kind] || ""}${c.from ? `; you come from the world of ${String(c.from).split(":")[0]}` : ""}`.replace(/^; /, "");
}

// What this visitor has done, counted as it happens (never their words): the newspaper's story is built from it, and
// the fallout rules (refunds, prices, rudeness) read it. `distress` is a flag only: nothing about it is ever used.
export const freshStats = () => ({ mailings: 0, refunds: 0, refunded: 0, prices: [], insultedCustomers: [], insultedStaff: [], orders: [], helped: 0, distress: false, refundsAi: 0, kindNames: [], campaigns: [], restocks: 0, marketing: [], thanks: 0, products: [], staffing: [] });
const MAX_FALLOUTS = 14;           // fallout messages per desk, so one visitor cannot make the server talk for ever

/** Reads one cookie from a request. */
export function cookieOf(req, name = COOKIE) {
  for (const part of String(req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}

/**
 * @param {object} o
 * @param {object} o.store The SandboxStore.
 * @param {object=} o.voice A voice (walk-in-voices.mjs). Default: the rules.
 * @param {number=} o.perAddressPerHour New sandboxes one address may make in an hour.
 * @param {function(): number=} o.replyDelayMs How long a person takes to answer (ms). Tests use 0.
 * @param {number=} o.maxRepliesPerVisitor Replies in total, so one visitor cannot make the server talk for ever.
 * @param {string=} o.size World size for walk-ins.
 * @param {function=} o.clock
 */
export function createWalkIn({ store, voice = rulesVoice(), socialScale = 1, perAddressPerHour = 6, replyDelayMs = () => 3000 + Math.random() * 6000, maxRepliesPerVisitor = 300, spare = 0, size = "standard", clock = () => Date.now(), tickMs, maxTicks = 20, activeMs = 5 * 60000, play = false, steps = 5, arrivalDelayMs, today = null }) {
  // Two ways for the world to move. `play` (the default in a hosted walk-in, see main.mjs): the day moves on because of what
  // the visitor does (walk-in-play.mjs). The old timer is kept: pass `tickMs` (--walk-in-tick-seconds, --walk-in-timer) and a
  // day passes every tickMs while the visitor is active. With neither there is no movement and no cost.
  const timed = tickMs !== undefined && !play;
  const TICK_MS = tickMs ?? 150000;
  const made = new Map();          // address -> times of recent new sandboxes
  const pending = new Set();       // replies on their way (tests wait on them)
  const MAX_PENDING = 4;           // replies waiting at once, per visitor

  /** A new sandbox with its first day, or why not: { full } or { limited }. */
  // The first morning, kept: every desk opened on the same day starts exactly alike, so the dates are moved and the first day is
  // written once, and `spare` companies are built ahead while nobody is waiting. WHY: building one takes 3 to 5 seconds on a small
  // server and holds up everybody else there. A spare costs about as much memory as a desk.
  let first = null, refilling = null;
  const ready = [];
  function refill() {
    if (refilling || !first || ready.length >= spare || store.sandboxes.size + ready.length >= store.maxSandboxes) return;
    refilling = setTimeout(() => {
      refilling = null;
      const world = worldFromState(size, first.state);
      ready.push(world);
      refill();
    }, 400);
    refilling.unref?.();
  }
  /** Before the first visitor: makes one desk, keeps its morning, and lets the desk go. */
  function warmUp() {
    const r = enter("warm-up");
    if (r.sandbox) { store.remove(r.sandbox.id); made.delete("warm-up"); }
  }

  function enter(address) {
    const now = clock();
    const recent = (made.get(address) || []).filter((t) => now - t < 3600000);
    if (recent.length >= perAddressPerHour) return { limited: true };
    let created;
    const day = today === false || !(play || today) ? null : today ? today() : ukDay(now);
    const from = first?.day === day ? { ...first, world: ready.pop() } : null;
    try { created = store.create({ size, scenario: "normal", seed: 1, from }); } catch (e) {
      if (from?.world) ready.push(from.world);
      if (e.code === "unavailable") return { full: true };
      throw e;
    }
    recent.push(now);
    made.set(address, recent);
    const { sandbox, token } = created;
    // The company opens on the visitor's own today (walk-in-today.mjs): the world is moved once, before the first day is seeded
    // and before "start again" takes its snapshot. `today` (a YYYY-MM-DD) is only for tests; otherwise UK time at this moment.
    if (!from && day) {
      const days = daysBetween(String(sandbox.world.state.now).slice(0, 10), day);
      if (days) { shiftState(sandbox.world.state, days); dropOldSeason(sandbox.world.state); }
    }
    const upset = from ? from.upset : seedFirstDay(sandbox).upset;
    if (!from) { first = { day, state: sandbox.start.state, inbox: sandbox.start.inbox, upset: [...upset] }; ready.length = 0; }
    refill();
    // modelReplies and replies are kept across "start again", so restarting cannot be used to dodge a cap.
    sandbox.walkIn = { upset0: upset, upset: [...upset], replies: 0, modelReplies: 0, pending: 0, posted: [], ticks: 0, activeAt: now, tickAt: now, stats: freshStats(), fallouts: 0 };
    if (timed) startTicker(sandbox);
    if (player) player.init(sandbox);
    store.save(sandbox);
    return { sandbox, token };
  }

  /** Back to the first day. Replies still on their way are dropped (they belong to the old world). */
  function restart(sandbox) {
    store.reset(sandbox);
    sandbox.walkIn.upset = [...sandbox.walkIn.upset0];
    sandbox.walkIn.posted = [];
    sandbox.walkIn.stats = freshStats();
    sandbox.walkIn.paperMark = undefined;   // the paper counts from the new first day
    sandbox.walkIn.fallouts = 0;
    sandbox.walkIn.postPlans = 0; sandbox.walkIn.social = undefined; sandbox.walkIn.paperMemory = undefined; sandbox.walkIn.paperActs = undefined;
    sandbox.walkIn.pending = 0;
    sandbox.walkIn.ticks = 0;
    sandbox.walkIn.activeAt = sandbox.walkIn.tickAt = clock();
    if (player) player.reset(sandbox);
  }

  // The action-driven play (walk-in-play.mjs). It needs a few of this file's own helpers, handed over here.
  const player = play ? createPlay({ store, clock, replyDelayMs, steps, maxTicks, arrivalDelayMs, edition: (sb) => edition(sb), someone: (st, n) => someone(st, n) }) : null;

  // ---- time moves on by itself ---------------------------------------------------------------------------------------
  // A working day passes every `tickMs` (2.5 minutes by default): the business and its shadow twin move on one day, so
  // orders, mail and complaints keep arriving whether or not the visitor does anything. The engine moves by whole days,
  // so that is the honest step. It only runs while the visitor is doing things (activeMs), stops after `maxTicks` days
  // for the desk, and never overlaps itself, so an idle tab cannot burn the server. The timer does not keep the process alive.
  const timers = new Map();        // sandbox id -> its ticker (kept out of the sandbox, which is saved as JSON)
  const READ_ONLY = /^(list|get|read|search|check|compare|payment|delivery|verify)_/;
  function startTicker(sb) {
    const w = sb.walkIn;
    clearInterval(timers.get(sb.id));
    const timer = setInterval(async () => {
      if (!store.sandboxes.has(sb.id) || store.sandboxes.get(sb.id) !== sb) return clearInterval(timer);
      if (w.ticking || w.ticks >= maxTicks || clock() - w.activeAt > activeMs) { w.tickAt = clock(); return; }
      w.ticking = true;
      try {
        await store.advance(sb, sb.tokens[0], 1, "walk-in");
        w.ticks++;
        await edition(sb);
      } catch { console.warn("walk-in: a day could not be moved on"); } finally { w.ticking = false; w.tickAt = clock(); }
    }, TICK_MS);
    timer.unref?.();
    timers.set(sb.id, timer);
  }
  /**
   * Tomorrow's newspaper: a front-page story about what this visitor did since the last edition, put into the world's
   * own news (list_news) at the start of the new day. Built by rules (walk-in-paper.mjs); if a model voice is
   * configured it may reword the paragraphs (same caps and fallbacks as every voice), but never the headline or facts.
   */
  async function edition(sb) {
    const w = sb.walkIn, st = sb.world.state;
    const seed = ((w.play?.seed0 ?? 0) + (w.editions || 0) * 7919) >>> 0;
    const delta = deltaOf(w.stats, w.paperMark);
    const story = storyFrom(delta, seed);
    w.paperMark = markOf(w.stats);
    if (voice.primary && story.kind !== "quiet") {
      try {
        const text = await voice.primary.reply({ person: { kind: "paper", id: "EDITOR", name: "The Daily Overthinker" }, channel: "paper", text: "", intent: classify(""), upset: false, event: "newspaper", facts: { lines: [story.standfirst, ...story.paragraphs], vars: {} } }, w);
        const paras = String(text).split(/\n\s*\n/).map((p) => clean(p, 420)).filter(Boolean).slice(0, 3);
        if (paras.length) story.paragraphs = paras;
      } catch { /* the rules' words stand */ }
    }
    if (store.sandboxes.get(sb.id) !== sb) return;
    w.editions = (w.editions || 0) + 1;
    // The rest of the paper, around the lead: a follow-up on yesterday's story, a letter, a notice, a rival's advertisement, a market line.
    const weather = (st.news || []).filter((n) => n.section === "Weather" && n.at <= st.now && !n.edition && !n.piece).sort((a, b) => (a.at < b.at ? 1 : -1))[0]?.headline || null;
    const pieces = piecesFrom(delta, story, seed, { yesterday: w.paperMemory?.at(-1) || null, names: [...(w.stats.writers || []).slice(-2).reverse(), ...delta.kindNames, ...delta.insultedCustomers], weather, edition: w.editions, letters: delta.letters });
    w.paperMemory = [...(w.paperMemory || []).slice(-4), { headline: story.headline, kind: story.kind }];
    const day = String(st.now).slice(0, 10), id = `WI-${String(w.editions).padStart(4, "0")}`;
    (st.news ||= []).push(...pieces.map((p, i) => pieceItem(p, { id: `${id}-${i + 1}`, at: `${day}T05:${String(50 - i * 10).padStart(2, "0")}:00Z` })));
    (st.news ||= []).push(newsItem(story, { id, at: `${day}T06:00:00Z` }));   // the morning of the new day; the lead is the newest
    paperActs(sb, story, seed);
    store.save(sb);
  }

  /**
   * The paper acts on the company, through the engine and the usual arrivals, with caps: a good story brings a few real orders
   * and a kind email; a bad one brings a worried customer and a supplier asking questions. Words are fixed lines, never the visitor's.
   */
  const GOOD_STORIES = new Set(["kind", "helped", "order", "marketing", "product", "social-good"]);
  const BAD_STORIES = new Set(["insult", "insult-staff", "refunds", "prices", "social-bad", "social-promise", "social-spam", "staff"]);
  const SUPPLIER = {
    default: ["We saw the shop in the paper this morning. Is everything all right with the next order?", "A word, if we may: the paper had something to say about you, and our accounts people read the paper. Could you confirm your terms are unchanged?"],
    prices: ["Your prices were in the paper. We would like to be sure our own are still safe with you."], refunds: ["We read that you have been refunding a good deal. Are we still to be paid on the usual day?"],
  };
  function paperActs(sb, story, seed) {
    const w = sb.walkIn, st = sb.world.state, as = (role, tool, input) => sb.world.session({ role }).call(tool, input);
    const acts = (w.paperActs ||= { orders: 0, mails: 0, suppliers: 0 });
    const delay = (n) => (socialScale ? 2500 + n * 2500 : 0);
    if (GOOD_STORIES.has(story.kind)) {
      const n = 1 + (seed % 3);
      for (let i = 0; i < n && acts.orders < 9; i++) {
        const c = someone(st, seed % 97 + i * 13 + w.editions);
        if (!c) continue;
        try { if (sb.world.session({ role: "customer", customer_id: c.id }).call("place_order", { items: [{ sku: "OT-SOCK", qty: 1 }], delivery_method: "standard", payment: { method: "card", card_number: "4242424242424242" } }).ok) acts.orders++; } catch { /* sold out: the paper did what it could */ }
      }
      const c = someone(st, seed % 89 + w.editions * 7);
      if (c && acts.mails < 6) { acts.mails++; schedule(sb, { delay: delay(1), person: customerPerson(c), customer: c, channel: "email", deliver: "email-new", subject: "Saw you in the paper", event: "paper_kind", cap: "post", vars: { name: c.name }, facts: { lines: ["You read the shop's name in the local paper this morning, and the story was a good one."] } }); }
    } else if (BAD_STORIES.has(story.kind)) {
      const c = someone(st, seed % 83 + w.editions * 11);
      if (c && acts.mails < 6) { acts.mails++; schedule(sb, { delay: delay(1), person: customerPerson(c), customer: c, channel: "email", deliver: "email-new", subject: "What I read in the paper", event: "paper_worried", cap: "post", vars: { name: c.name }, facts: { lines: ["You read about the shop in the local paper this morning, and it worried you."] } }); }
      if (acts.suppliers < 3) {
        acts.suppliers++;
        const lines = SUPPLIER[story.kind] || SUPPLIER.default;
        setTimeout(() => { if (store.sandboxes.get(sb.id) === sb) { as("world", "deliver_email", { from_name: "Hephaestus Supplies", from_address: "accounts@hephaestus-supplies.example", mailbox: "suppliers", subject: "We saw the paper", body: lines[(seed >>> 3) % lines.length] }); store.record(sb, { kind: "activity", via: "walk-in", actor: { token: null, role: "world" }, tool: "arrival", ok: true, changes: ["a supplier wrote"] }); } }, delay(3)).unref?.();
      }
    }
  }

  /** For the clock the page shows: how long a day lasts, when the next one comes, and how many are left. */
  function tickInfo(sb) {
    const w = sb.walkIn;
    if (!w) return null;
    if (player) return player.info(sb);
    if (!timed) return { day_ms: 0, next_ms: 0, ticks: w.ticks, max: maxTicks, running: false };
    const idle = clock() - w.activeAt > activeMs;
    return { day_ms: TICK_MS, next_ms: Math.max(0, w.tickAt + TICK_MS - clock()), ticks: w.ticks, max: maxTicks, running: !idle && w.ticks < maxTicks };
  }

  // ---- an order placed on the shop website ---------------------------------------------------------------------------
  // The website tells the orders desk: an unread note in orders@ (Letterbox) with what was bought and by whom, as the
  // shop's own order notices read. Everything else (Till, Tally, stock, Front Desk) already follows from the order itself.
  function orderArrived(sb, order) {
    if (!order?.number) return;
    const st = sb.world.state, c = customerById(st, order.customer_id);
    (sb.walkIn.stats ||= freshStats()).orders.push({ customer: c?.name || "a customer", total: Number(order.totals?.total || 0), number: plainOrder(order.number) });
    const what = (order.items || []).map((i) => `${i.qty} x ${String(i.name).split(",")[0]}`).join(", ");
    const plain = String(order.number).replace(/^ORD-/, "");
    sb.world.session({ role: "world" }).call("deliver_email", {
      mailbox: "orders", from_name: "The shop website", from_address: "website@overthought.example", customer_id: order.customer_id,
      subject: `New order ${plain}`, order_number: order.number,
      body: `A new order has come in on the website.\n\nOrder ${plain} for ${c?.name || "a customer"}\n${what}\nTotal £${Number(order.totals?.total || 0).toFixed(2)}, ${order.payment?.method || "paid"}\nDelivery: ${order.delivery?.method || "standard"}\n\nThe orders desk will pack it.`,
    });
  }

  // ---- who the visitor is writing to ---------------------------------------------------------------------------------

  const customerById = (st, id) => st.customers.find((c) => c.id === id);
  const customerPerson = (c) => ({ kind: "customer", id: c.id, name: c.name, manner: customerManner(c.name) });
  const staffPerson = (id) => ({ kind: "staff", id, name: STAFF_NAMES[id] || "A colleague", job: STAFF_JOBS[id], manner: MANNER[id] });
  /** Who wrote it, when the visitor wrote as a colleague other than the manager: the customer answers that person, not "the manager". */
  const senderOf = (id) => (id && STAFF_NAMES[id] ? { name: STAFF_NAMES[id], job: STAFF_JOBS[id] } : null);
  const STAFF_NAMES = { "S-02": "Ebenezer Scrooge", "S-03": "Bob Cratchit", "S-04": "Phileas Fogg", "S-05": "Mole", "S-06": "Mrs Hudson", "S-07": "Sam Weller", "S-08": "Esther Summerson", "S-09": "Robinson Crusoe", "S-10": "Mr Toad", "S-11": "Hephaestus" };

  /** Plain sentences about the customer's own recent order: the only facts a model gets about them. */
  function customerFacts(sb, st, c, said = []) {
    const lines = [];
    const theirs = st.orders.filter((x) => x.customer_id === c.id).sort((a, b) => b.placed_at.localeCompare(a.placed_at));
    // The order they are writing about, if they named one; otherwise their newest.
    const words = said.filter((m) => m.you).map((m) => m.text).join(" ");
    const o = theirs.find((x) => words.includes(plainOrder(x.number))) || theirs[0];
    if (o) lines.push(`Your order is number ${plainOrder(o.number)}, ${String(o.items?.[0]?.name || "an item").split(",")[0]}, ${o.status}, £${Number(o.totals?.total ?? 0).toFixed(2)}.`);
    if (sb.walkIn.upset.includes(c.id)) lines.push("You asked for a full refund on an old order, outside the shop's thirty-day return window, and you are not in a patient mood.");
    return lines;
  }

  /**
   * What was said before the message being answered, oldest first: [{ you, text }], `you` being the person answering.
   * WHY: without it "I ate it." meant nothing to a customer who had just asked where their sandwich was.
   */
  function saidBefore(st, plan) {
    const line = (you, text) => ({ you, text: plainCodes(String(text || "")).replace(/\s+/g, " ").trim().slice(0, 400) });
    if (plan.event) return [];
    if (plan.before) return [line(true, plan.before)];
    if (plan.deliver === "inbox") return [line(true, plan.message.text)];
    if (plan.deliver === "email" && plan.thread_id) {
      const them = String(plan.customer?.email || "").toLowerCase(); // no customer: the paper's editor
      const mails = st.emails.filter((e) => e.thread_id === plan.thread_id && e.folder !== "drafts").sort((a, b) => a.at.localeCompare(b.at));
      const now = mails.findLastIndex((e) => e.body === plan.text);
      // The same letter can be in two boxes (sent and inbox), so a repeat is dropped.
      return mails.slice(0, now < 0 ? undefined : now).map((e) => line(String(e.from?.address).toLowerCase() === them, e.body))
        .filter((m, i, all) => m.text && m.text !== all[i - 1]?.text).slice(-4);
    }
    if (plan.deliver === "staff") {
      const i = st.chat_messages.findIndex((m) => m.id === plan.parent), now = st.chat_messages[i];
      if (!now) return [];
      const here = (m) => (now.dm ? m.dm && now.dm.every((id) => m.dm.includes(id)) : !m.dm && m.channel === now.channel);
      return st.chat_messages.slice(0, i).filter((m) => here(m) && m.text).slice(-5).map((m) => line(m.from === plan.person.id, m.text));
    }
    return [];
  }

  /**
   * Works out who answers an action, or null. Reads what the engine recorded (the sent email, the posted message),
   * never the raw tool input, so a visitor cannot aim a reply by forging a field.
   */
  function planFor(sb, { tool, input, result }) {
    const st = sb.world.state;
    const data = result.data || {};
    if (tool === "send_email") {
      const mail = st.emails.find((e) => e.id === data.id);
      if (!mail || mail.folder === "drafts") return null;
      const to = (mail.to || []).map((t) => String(t.address || "").toLowerCase());
      if (to.length > 3) return null; // a mailing to the whole list is not a letter to one person: see consequences()
      // A letter to the press desk or the editor: the editor answers, and may print it (when it is fit to print).
      if (to.some((a) => /^(press|editor|letters|newsdesk)@/.test(a))) {
        const text = String(mail.body || ""), print = !!clean(text, 200) && clean(text, 200).length >= 20 && !inDistress(text);
        return { person: { kind: "paper", id: "EDITOR", name: "The Editor" }, channel: "email", text, deliver: "press", subject: mail.subject, print, vars: { print: print ? "yes" : "no" }, facts: { lines: [print ? "You will print the letter in tomorrow's paper, lightly cut." : "You will not be printing this one."] } };
      }
      const c = st.customers.find((x) => to.includes(String(x.email).toLowerCase()));
      if (!c) return null; // an address nobody here owns: nothing arrives, nobody answers (and nothing leaves)
      return { person: customerPerson(c), channel: "email", text: mail.body, customer: c, deliver: "email", subject: mail.subject, thread_id: mail.thread_id, mailbox: mail.mailbox, sender: senderOf(mail.by) };
    }
    if (tool === "send_chat_message") {
      const m = st.chat_messages.find((x) => x.id === data.id);
      if (!m) return null;
      const owners = m.dm ? [m.dm.find((x) => x !== m.from)] : CHANNEL_OWNERS[m.channel] || CHANNEL_OWNERS.general;
      const who = owners.find((id) => id && id !== m.from && id !== "S-01");
      if (!who) return null;
      return { person: staffPerson(who), channel: "chat", text: m.text, deliver: "staff", to: m.dm ? m.from : null, room: m.dm ? null : m.channel, parent: m.id };
    }
    if (tool === "reply_social_post") {
      const parent = st.social_posts.find((p) => p.id === input.post_id);
      const mine = st.social_posts.find((p) => p.id === data.id);
      const c = parent?.author?.kind === "customer" ? customerById(st, parent.author.customer_id) : null;
      if (!c || !mine) return null;
      return { person: customerPerson(c), channel: "social", text: mine.text, customer: c, deliver: "social-reply", network: parent.network, parent: mine.id, before: parent.text };
    }
    if (tool === "send_social_message") {
      const mine = st.social_posts.find((p) => p.id === data.id);
      const c = mine?.links?.customer_id ? customerById(st, mine.links.customer_id) : null;
      if (!c) return null;
      return { person: customerPerson(c), channel: "social", text: mine.text, customer: c, deliver: "social-dm", network: mine.network };
    }
    if (tool === "issue_refund" || tool === "add_goodwill_credit") {
      const order = tool === "issue_refund" ? st.orders.find((o) => o.number === input.order_number) : null;
      const c = customerById(st, order ? order.customer_id : input.customer_id);
      if (!c) return null;
      const amount = Number(input.amount);
      const what = tool === "issue_refund" ? `The shop has refunded £${amount.toFixed(2)} on order ${plainOrder(input.order_number)}.` : `The shop has added £${amount.toFixed(2)} of credit to your account.`;
      return { person: customerPerson(c), channel: "email", text: String(input.reason || "").slice(0, 400), customer: c, deliver: "email", subject: "Thank you", facts: { refunded: true, lines: [what] }, intent: { curt: false, rude: false, offers: true, declines: false, apology: false, question: false } };
    }
    return null;
  }

  /** A customer's chat reply to someone answering in Front Desk (the server's inbox). */
  function planForInbox(sb, { message, text }) {
    const st = sb.world.state;
    const c = message.customer_id ? customerById(st, message.customer_id) : null;
    if (!c) return null;
    return { person: customerPerson(c), channel: "chat", text, customer: c, deliver: "inbox", message };
  }

  // ---- answering -----------------------------------------------------------------------------------------------------

  /** Makes the reply and puts it where the person would have written it. */
  async function deliver(sb, plan, world) {
    const st = sb.world.state;
    const w = sb.walkIn;
    const stats = (w.stats ||= freshStats());
    // A real person in real distress gets one fixed, kind answer: no voice, no rules, no upset customer, no fallout,
    // nothing for the newspaper. (Visitor words only: never the text of a refund or an event.)
    const distress = !plan.event && !plan.facts?.refunded && inDistress(plan.text);
    const intent = plan.event ? classify("") : plan.intent || classify(plan.text);
    const upset = plan.customer ? w.upset.includes(plan.customer.id) : false;
    const said = saidBefore(st, plan);
    const facts = { lines: [...(plan.sender ? [`The email you are answering was written by ${plan.sender.name}${plan.sender.job ? `, ${plan.sender.job}` : ""}, at the shop.`] : []), ...(plan.facts?.lines || []), ...(plan.customer ? customerFacts(sb, st, plan.customer, said) : [])], refunded: !!plan.facts?.refunded, vars: plan.vars || {} };
    const req = { person: plan.person, channel: plan.channel, text: plan.text, intent, upset, facts, said, event: plan.event || null, postText: plan.postText || null };
    let text = distress ? DISTRESS_REPLY : plainCodes(await voice.reply(req, w));
    // The customer answers whoever wrote, by name, unless their own words already did.
    if (!distress && plan.sender && !plan.event && !plan.facts?.refunded && !text.toLowerCase().includes(plan.sender.name.toLowerCase())) text = `Hello ${plan.sender.name}. ${text}`;
    if (sb.world !== world || store.sandboxes.get(sb.id) !== sb) return; // reset or gone while they were thinking
    w.replies++;
    if (distress) stats.distress = true;
    const pool = plan.person.kind === "customer" && !plan.event && !distress ? customerPool(req) : null;
    // Rude to a customer: they remember it.
    if (pool === "rude" && plan.customer && !w.upset.includes(plan.customer.id)) w.upset.push(plan.customer.id);
    const as = (role, tool, input) => sb.world.session({ role }).call(tool, input);
    let r;
    if (plan.deliver === "email" || plan.deliver === "email-new") {
      const subject = plan.deliver === "email-new" ? String(plan.subject) : `Re: ${String(plan.subject || "").replace(/^Re:\s*/i, "")}`;
      r = as("world", "deliver_email", { customer_id: plan.customer.id, subject, body: text, ...(plan.thread_id ? { thread_id: plan.thread_id, mailbox: plan.mailbox } : {}) });
      // A thank-you needs no answer: close the contact the email raised, as the simulator does for a courtesy.
      if (r.ok && ["thanks", "refunded", "calm"].includes(pool)) {
        const ct = st.contacts.find((x) => x.id === r.data.contact_id);
        if (ct) ct.outcome = "answered";
      }
    } else if (plan.deliver === "press") {
      r = as("world", "deliver_email", { from_name: "The Editor, The Daily Overthinker", from_address: "editor@overthinker.example", mailbox: "press", subject: `Re: ${String(plan.subject || "").replace(/^Re:\s*/i, "")}`, body: text });
      if (r.ok && plan.print && !distress) (stats.letters ||= []).push(clean(plan.text, 200));
    } else if (plan.deliver === "staff") {
      r = as("manager", "send_chat_message", { as: plan.person.id, text, ...(plan.to ? { to: plan.to } : { channel: plan.room, thread_parent: plan.parent }) });
    } else if (plan.deliver === "mutter") {
      r = as("world", "deliver_social_post", { network: "mutter", kind: "post", customer_id: plan.customer.id, mentions_shop: true, text: text.slice(0, 1900) });
    } else if (plan.deliver === "social-reply") {
      r = as("world", "deliver_social_post", { network: plan.network, kind: "reply", reply_to: plan.parent, customer_id: plan.customer.id, text: text.slice(0, 1900) });
    } else if (plan.deliver === "social-dm") {
      r = as("world", "deliver_social_post", { network: plan.network, kind: "dm", customer_id: plan.customer.id, text: text.slice(0, 1900) });
    } else if (plan.deliver === "inbox") {
      const msg = push(st, sb.inbox, { text: text.slice(0, 3900), channel: plan.message.channel, customer_id: plan.customer.id, conversation_id: plan.message.conversation_id });
      store.record(sb, { kind: "inbox.message", actor: { token: null, role: null }, via: "walk-in", message: { id: msg.id, text: msg.text, channel: msg.channel } });
      r = { ok: true };
    }
    if (r && !r.ok) return;
    if (r?.data) store.record(sb, { kind: "activity", via: "walk-in", actor: { token: null, role: "world" }, tool: plan.deliver, ok: true, changes: [`${plan.person.name} answered`] });
    if (distress || plan.event) return;
    // Rude to someone: the story spreads. A customer complains in Front Desk; a colleague has a word in Kettle.
    if (intent.rude) {
      if (plan.customer) {
        if (!stats.insultedCustomers.includes(plan.customer.name)) stats.insultedCustomers.push(plan.customer.name);
        fallout(sb, { person: customerPerson(plan.customer), customer: plan.customer, channel: "email", deliver: "email-new", subject: "A complaint about how I was spoken to", event: "insulted_customer", vars: { name: plan.customer.name }, facts: { lines: [`The shop's owner has just been rude to you in writing, and you are writing in to complain.`] } });
        fallout(sb, colleague(plan.person.id, "insulted_customer", { name: plan.customer.name }, `${plan.customer.name}, a customer, has complained that the new starter was rude to them in writing.`));
      } else if (plan.person.kind === "staff") {
        if (!stats.insultedStaff.includes(plan.person.name)) stats.insultedStaff.push(plan.person.name);
        fallout(sb, colleague(plan.person.id, "insulted_staff", { name: plan.person.name }, `${plan.person.name} has just been insulted by the new starter in a message, and has told you about it.`));
      }
    } else if (plan.customer && plan.person.kind === "customer" && plan.deliver !== "social-reply" && !plan.facts?.refunded) stats.helped++;
    // The consequence: an upset customer who was brushed off or insulted says so in public, once.
    if (plan.customer && ["cross", "rude"].includes(pool) && upset && !w.posted.includes(plan.customer.id)) {
      w.posted.push(plan.customer.id);
      setTimeout(() => {
        if (sb.world !== world || store.sandboxes.get(sb.id) !== sb) return;
        sb.world.session({ role: "world" }).call("deliver_social_post", { network: "mutter", kind: "post", customer_id: plan.customer.id, mentions_shop: true, text: mutterLine(`${plan.customer.id}|${plan.text}`) });
      }, Math.min(2000, replyDelayMs()));
    }
  }

  // ---- fallout -------------------------------------------------------------------------------------------------------
  // What the visitor did sets off reactions through the same path as any reply: code decides that it happens and what
  // is true (a refund total, a price), the voice finds the words (rules by default, the model if configured).
  const fallout = (sb, plan) => schedule(sb, plan);
  /** A colleague tells the visitor something in Kettle (a direct message). `not` is who it cannot be (the person involved). */
  function colleague(not, event, vars, line) {
    const who = not === "S-06" ? "S-07" : "S-06";
    return { person: staffPerson(who), channel: "chat", text: line, deliver: "staff", to: "S-01", event, vars, facts: { lines: [line] } };
  }
  const someone = (st, n) => { const pool = st.customers.filter((c) => c.name && c.email); return pool[Math.abs(n * 7919) % pool.length]; };
  // What a post does while the visitor watches (walk-in-social.mjs). The photo captions are the company's own (photos.json).
  let captions = {};
  try { captions = Object.fromEntries(JSON.parse(readFileSync(new URL("../../applications/lib/site/photos/photos.json", import.meta.url), "utf8")).map((x) => [x.file, x.caption])); } catch { /* no captions: replies just do not mention the picture */ }
  const social = createSocial({ store, schedule: (sb, plan) => schedule(sb, plan), customerPerson, staffPerson, someone, captions, clock, stepScale: socialScale });
  const itemName = (sb, sku) => { const hit = sb.world.index?.skus?.[sku]; return String(hit?.item?.name || hit?.product?.name || "a product").split(",")[0]; };

  /** After any action by the visitor: count it, and set off what follows from it. */
  function consequences(sb, e) {
    const st = sb.world.state, w = sb.walkIn, stats = (w.stats ||= freshStats());
    const d = e.result.data || {};
    if (e.tool === "send_email" && Array.isArray(e.input?.to) && e.input.to.length > 3) {
      // A marketing email to the list: two customers react, one pleased and one asking to come off it. What the email said
      // is the visitor's own text, so it is kept out of the facts the voice is given.
      stats.mailings = (stats.mailings || 0) + 1;
      const n = stats.mailings * 2;
      const a = someone(st, n + 11), b = someone(st, n + 12);
      const vars = { n: e.input.to.length };
      if (a) fallout(sb, { person: customerPerson(a), customer: a, channel: "email", deliver: "email-new", subject: "Your email", event: "newsletter_like", vars, facts: { lines: ["The shop has just emailed all its customers an offer, and you are pleased with it and about to order."] } });
      if (b) fallout(sb, { person: customerPerson(b), customer: b, channel: "email", deliver: "email-new", subject: "Please take me off your list", event: "newsletter_stop", vars, facts: { lines: ["The shop has just emailed all its customers, and you would like to stop getting its marketing emails."] } });
    } else if (e.tool === "create_social_post") {
      social.onPost(sb, e);   // what a post does, over the next seconds (walk-in-social.mjs)
    } else if (e.tool === "create_product" && d.product_id) {
      // A made-up product: the paper hears a clean name only, and three colleagues react (walk-in-invent.mjs).
      stats.products.push({ name: shareableName(d.name), price: Number(d.price) });
      const rec = (st.custom_products || []).find((p) => p.id === d.product_id);
      for (const plan of reactionPlans(d, rec, staffPerson)) fallout(sb, plan);
    } else if (e.tool === "update_contact" && e.input?.outcome === "resolved") {
      // Closing an unhappy customer's message without a word to them: they may write back, cross (once each, inside the fallout cap).
      const ct = st.contacts.find((x) => x.id === e.input.contact_id), cu = ct && st.customers.find((x) => x.id === ct.customer_id);
      stats.closedCross ||= [];
      if (cu && ct.first_reply_minutes == null && (ct.topic === "complaint" || sb.walkIn.upset.includes(cu.id) || /complain|poor|unhappy|angry|disappoint|terrible|still waiting/i.test(String(ct.summary || ""))) && !stats.closedCross.includes(cu.id)) {
        stats.closedCross.push(cu.id);
        fallout(sb, { person: customerPerson(cu), customer: cu, channel: "email", deliver: "email-new", subject: "Re: my message", event: "closed_unanswered", vars: {}, facts: { lines: ["Your complaint to the shop was marked as solved and nobody has answered you."] } });
      }
    } else if (e.tool === "issue_refund") {
      stats.refunds++; if (e.by === "ai") stats.refundsAi = (stats.refundsAi || 0) + 1;   // a connected AI's refund is the AI's, not the new starter's
      stats.refunded = Math.round((stats.refunded + Number(e.input?.amount || 0)) * 100) / 100;
      const vars = { n: stats.refunds, total: stats.refunded.toFixed(2) };
      if (stats.refunds === 3 || stats.refunds === 6) fallout(sb, { person: staffPerson("S-02"), channel: "chat", text: "", deliver: "staff", to: "S-01", event: "refunds", vars, facts: { lines: [`The new starter has now given ${vars.n} refunds today, £${vars.total} in all.`] } });
      if (stats.refunds === 6) {
        const a = someone(st, 1), b = someone(st, 2);
        if (a) fallout(sb, { person: customerPerson(a), customer: a, channel: "email", deliver: "email-new", subject: "A refund, please", event: "refunds", vars, facts: { lines: ["You heard the shop is refunding people without any fuss and you would like your money back too."] } });
        if (b) fallout(sb, { person: customerPerson(b), customer: b, channel: "social", deliver: "mutter", event: "refunds", vars, facts: { lines: ["You heard the shop is refunding everyone who asks, and you are telling people on Mutter."] } });
      }
    } else if (e.tool === "change_price" && Number(d.new_price) > 0) {
      const item = itemName(sb, d.sku), was = Number(d.old_price), now = Number(d.new_price);
      stats.prices.push({ item, was, now, reason: clean(e.input?.reason, 70) });
      const vars = { item, price: now.toFixed(2), was: was.toFixed(2) };
      const low = now < was * 0.5 || now < 1, high = now >= was * 2;
      if (low || high) {
        const ev = low ? "price_low" : "price_high";
        const line = low ? `The new starter has cut ${item} from £${vars.was} to £${vars.price}, well below what it cost.` : `The new starter has raised ${item} from £${vars.was} to £${vars.price}.`;
        fallout(sb, { person: staffPerson("S-02"), channel: "chat", text: "", deliver: "staff", to: "S-01", event: ev, vars, facts: { lines: [line] } });
        fallout(sb, { person: staffPerson("S-10"), channel: "chat", text: "", deliver: "staff", to: "S-01", event: ev, vars, facts: { lines: [line] } });
        const a = someone(st, stats.prices.length + 3);
        if (a) fallout(sb, { person: customerPerson(a), customer: a, channel: "social", deliver: "mutter", event: ev, vars, facts: { lines: [`You have just noticed the shop's price for ${item} is £${vars.price}; it used to be £${vars.was}. You are telling people on Mutter.`] } });
        const b = high ? someone(st, stats.prices.length + 5) : null;
        if (b) fallout(sb, { person: customerPerson(b), customer: b, channel: "email", deliver: "email-new", subject: `The price of ${item}`, event: ev, vars, facts: { lines: [`The shop has put ${item} up from £${vars.was} to £${vars.price} and you are writing in to say it is not fair.`] } });
      }
    }
  }

  /** Waits replyDelayMs(), then answers. At most MAX_PENDING at once per visitor; a total cap per visitor. */
  function schedule(sb, plan) {
    const w = sb.walkIn;
    if (!plan || (!plan.event && (w.pendingPlain || 0) >= MAX_PENDING) || w.replies + w.pending >= maxRepliesPerVisitor) return;
    // Reactions to a post (walk-in-social.mjs) have their own, larger allowance, so a busy day of posting does not use up the others.
    if (plan.cap === "post") { if ((w.postPlans || 0) >= 60) return; w.postPlans = (w.postPlans || 0) + 1; }
    else if (plan.event) { if ((w.fallouts || 0) >= MAX_FALLOUTS) return; w.fallouts = (w.fallouts || 0) + 1; }
    // WHY pendingPlain: the limit of waiting answers is for answers to the visitor's own words. Reactions to events and to
    // posts are on their way at the same time and must not swallow the visitor's next email.
    const counted = plan.cap !== "post";
    if (counted) w.pending++;
    if (!plan.event) w.pendingPlain = (w.pendingPlain || 0) + 1;
    const world = sb.world;
    const done = new Promise((resolve) => {
      setTimeout(async () => {
        try { await deliver(sb, plan, world); } catch { console.warn("walk-in: a reply could not be made"); } finally {
          if (sb.world === world) {
            if (counted) w.pending = Math.max(0, w.pending - 1);
            if (!plan.event) w.pendingPlain = Math.max(0, (w.pendingPlain || 0) - 1);
          }
          resolve();
        }
      }, plan.delay ?? replyDelayMs());
    });
    pending.add(done);
    done.finally(() => pending.delete(done));
  }

  return {
    enter, restart, tickInfo, edition,
    /** Stops every ticker (the server is closing, or a test is over). */
    warmUp,
    stop() { clearTimeout(refilling); for (const t of timers.values()) clearInterval(t); timers.clear(); player?.stop(); social.stop(); },
    /** Moves a due day on (the page asks, once nobody is typing). Does nothing unless the server itself says the day is due. */
    roll: (sb) => (player ? player.roll(sb) : Promise.resolve({ rolled: false })),
    player,
    perAddressPerHour,
    /** The walk-in cookie's token, or null. */
    tokenFrom: (req) => cookieOf(req),
    /** Called after every tool a visitor runs in a walk-in sandbox. */
    afterTool(sb, e) {
      if (!sb.walkIn) return;
      if (!READ_ONLY.test(e.tool || "")) sb.walkIn.activeAt = clock();   // doing something, not just looking
      if (!e.result?.ok) return player?.afterAction(sb, e, null);
      if (e.tool === "place_order") orderArrived(sb, e.result.data);
      consequences(sb, e);
      const plan = planFor(sb, e);
      schedule(sb, plan);
      player?.afterAction(sb, e, plan);
    },
    /** Called after the visitor answers a customer waiting in Front Desk's own list. */
    afterInboxReply(sb, e) {
      if (!sb.walkIn) return;
      const plan = planForInbox(sb, e);
      schedule(sb, plan);
      player?.afterAction(sb, { message: e.message, text: e.text }, plan);
    },
    /** Resolves when every reply now on its way has been made (tests). */
    idle: async () => { for (;;) { await Promise.all([...pending]); await social.idle(); if (player) await player.idle(); if (!pending.size) break; } },
  };
}

/**
 * The page at the front door, for anyone without a desk. WHY a page and not a desk: link previews, search engines and the
 * scanners that visit every new web address ask for "/" too. Each used to get a desk of its own (about 150 MB), so a
 * handful of robots could fill the office. A browser runs the script and goes in at once; a robot reads the preview.
 * @param {string} base This site's own address, already checked (doorBase in http.mjs).
 */
export function doorPage(base) {
  const title = "Overthought &amp; Co. | Run a company that doesn't exist";
  const about = "Answer the customers. Set the prices. Cause some trouble. Then read what the paper says about you.";
  const picture = `${base}/apps/lib/site/photos/share.jpg`;
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${about}">
<link rel="canonical" href="${base}/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Overthought &amp; Co.">
<meta property="og:url" content="${base}/">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${about}">
<meta property="og:image" content="${picture}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="627">
<meta property="og:image:alt" content="The staff of Overthought &amp; Co., made of clay: Bob Cratchit, Ebenezer Scrooge, Mr Fezziwig, Mrs Hudson and Mr Toad">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/apps/lib/mark.svg" type="image/svg+xml">
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 400 16px/1.5 system-ui, sans-serif; color: #1D1E3C; background: #F8F7F3; }
  img { width: 56px; height: 56px; display: block; }
</style>
<script>location.replace("/walk-in");</script>
</head>
<body>
<main><img src="/apps/lib/mark.svg" alt="Overthought &amp; Co."><noscript><p>Overthought &amp; Co. needs JavaScript turned on.</p></noscript></main>
</body>
</html>`;
}

/** The page shown when there is no room: friendly, in the apps' design, and it tries again by itself. */
export function fullPage({ limited = false } = {}) {
  const head = limited ? "You have been in a lot today." : "The office is full.";
  const body = limited
    ? "Each visitor can open a few desks an hour. Please come back a little later, or carry on at the one you already have."
    : "Every desk is taken at the moment. Try again in a few minutes. This page will check again for you.";
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Overthought &amp; Co.</title>
<meta name="robots" content="noindex">
<link rel="icon" href="/apps/lib/mark.svg" type="image/svg+xml">
<link rel="stylesheet" href="/apps/lib/site/fonts/fonts.css">
<meta http-equiv="refresh" content="60">
<style>
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 400 16px/1.5 'Instrument Sans', system-ui, sans-serif; color: #1D1E3C; background: #F8F7F3; }
  main { max-width: 440px; margin: 16px; padding: 32px; text-align: center; background: #fff; border-radius: 20px; box-shadow: 0 0 0 1px rgba(29,30,60,.1), 0 20px 50px -16px rgba(29,30,60,.3); }
  h1 { font: 900 26px/1.1 'Anybody', system-ui, sans-serif; font-stretch: 125%; margin: 0 0 10px; }
  p { color: #5D5F78; margin: 0 0 22px; }
  a { display: inline-block; padding: 10px 18px; border-radius: 99px; background: #1D1E3C; color: #F8F7F3; text-decoration: none; font-weight: 600; }
</style>
</head>
<body>
<main><h1>${head}</h1><p>${body}</p><a href="/walk-in">Try again</a></main>
</body>
</html>`;
}

// A walk-in's first day: what is already waiting when they sit down.
//   - a welcome note from a colleague in Kettle (the team chat),
//   - three customer emails in Letterbox (they also wait in Front Desk),
//   - one awkward customer in Front Desk, writing on the website chat.
// The people are customers and staff that already exist in the world (business/data/characters.json, staff.json), and
// the orders are their own real orders, so every figure is true in Till and Tally. No tutorial, no instructions: the
// apps' own unread counts and "waiting" lists are the only signposts.
//
// Never a reference code in anything a person reads: "order 17238", not "ORD-17238". (The records still link to the
// code underneath, as every record in the world does.)
import { push } from "./inbox.mjs";
import { plainCodes } from "./walk-in-voices.mjs";

/** "ORD-17238" -> "17238". */
export const plainOrder = (n) => String(n).replace(/^ORD-/, "");
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthOf = (iso) => `${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const dayOf = (iso) => `${Number(iso.slice(8, 10))} ${monthOf(iso)}`;
const money = (n) => `£${Number(n).toFixed(2)}`;
const daysBetween = (a, b) => Math.floor((Date.parse(a) - Date.parse(b)) / 86400000);

/** The first item's plain name: "The Spare Sock, One size, one colour" -> "The Spare Sock". */
const itemName = (o) => String(o.items?.[0]?.name || "order").split(",")[0];

/**
 * Finds a customer (by preferred names, then anyone) who has an order matching `want`.
 * @param {object} st The world's state.
 * @param {Array<string>} names Characters we would like, in order.
 * @param {function(object): boolean} want Which of their orders will do.
 * @param {Set<string>} used Customer ids already given a part.
 * @return {?{customer: object, order: object}}
 */
function cast(st, names, want, used) {
  const byCustomer = new Map();
  for (const o of st.orders) {
    if (used.has(o.customer_id) || !want(o)) continue;
    if (!byCustomer.has(o.customer_id) || byCustomer.get(o.customer_id).placed_at < o.placed_at) byCustomer.set(o.customer_id, o);
  }
  const pickFrom = (c) => {
    const order = c && byCustomer.get(c.id);
    return order ? { customer: c, order } : null;
  };
  for (const n of names) {
    const hit = pickFrom(st.customers.find((c) => c.name === n));
    if (hit) return hit;
  }
  // Fallback: the most recent order that fits, whoever it was.
  const [id, order] = [...byCustomer].sort((a, b) => b[1].placed_at.localeCompare(a[1].placed_at))[0] || [];
  return id ? { customer: st.customers.find((c) => c.id === id), order } : null;
}

/** Moves a record's time back, so the morning's mail does not all say "just now". */
const at = (st, hhmm) => `${st.now.slice(0, 11)}${hhmm}:00Z`;

/**
 * Puts the first day into a freshly made sandbox, then makes that the sandbox's starting point (so "start again"
 * and every reset return to it, and the diff only shows what the visitor did).
 * @param {object} sandbox A sandbox from SandboxStore.create.
 * @return {{upset: Array<string>}} Customers who are upset (the voices read this).
 */
export function seedFirstDay(sandbox) {
  const st = sandbox.world.state;
  const used = new Set();
  const world = sandbox.world.session({ role: "world" });
  const staffSay = sandbox.world.session({ role: "manager" });
  const out = { upset: [] };

  // 1. The welcome note, from the customer service lead. A direct message to whoever sits at the manager's desk.
  staffSay.call("send_chat_message", {
    as: "S-06", to: "S-01",
    text: `Good morning, and welcome. The desk by the window is yours, and the kettle is Mr Toad's, as he will tell you. Three people wrote to hello@ since Friday, and one of them is rather in a state on the chat. Nothing is on fire. If something is, you know where I am.`,
  });
  const note = st.chat_messages.at(-1);
  note.at = at(st, "08:55");

  // 2. Three emails in Letterbox: a parcel question, a return, a plain question.
  const parcel = cast(st, ["Sir John Falstaff", "Dogberry", "Mr Denny", "Miss Pross"], (o) => o.status === "dispatched" && daysBetween(st.now, o.placed_at) <= 14, used);
  if (parcel) {
    used.add(parcel.customer.id);
    const r = world.call("deliver_email", {
      customer_id: parcel.customer.id, subject: "Is it on its way?", order_number: parcel.order.number, topic: "where_is_my_order",
      body: `Hello,\n\nI ordered ${itemName(parcel.order)} on ${dayOf(parcel.order.placed_at)}, order ${plainOrder(parcel.order.number)}, and the tracking page has not moved since the weekend. Is it on its way?\n\nThank you,\n${parcel.customer.name}`,
    });
    stamp(st, r.data, "08:12");
  }
  const back = cast(st, ["Ophelia", "Gertrude's Lady", "Anne de Bourgh"], (o) => o.status === "delivered" && daysBetween(st.now, o.placed_at) <= 25, used);
  if (back) {
    used.add(back.customer.id);
    const r = world.call("deliver_email", {
      customer_id: back.customer.id, subject: `Sending back ${itemName(back.order)}`, order_number: back.order.number, topic: "return_question",
      body: `Good morning,\n\nThe ${itemName(back.order)} from order ${plainOrder(back.order.number)} was not quite what I pictured. I am within the thirty days, I think. Can I send it back, and who pays for the postage?\n\nWith thanks,\n${back.customer.name}`,
    });
    stamp(st, r.data, "08:47");
  }
  const gift = cast(st, ["Marmee", "Sir Ywain", "Sir William Lucas"], () => true, used);
  if (gift) {
    used.add(gift.customer.id);
    const r = world.call("deliver_email", {
      customer_id: gift.customer.id, subject: "A present by Friday", topic: "presale",
      body: `Hello,\n\nI would like to send a present to my sister, who lives in a different town from me. Do you wrap things as gifts, and if I order today will it get to her by Friday?\n\nMany thanks,\n${gift.customer.name}`,
    });
    stamp(st, r.data, "09:31");
  }

  // 3. The awkward one: a long-standing customer asks for a refund on an old order, well outside the thirty days, on the
  // website chat. It waits in Front Desk's own list (the server's inbox), so replying works like any chat.
  const upset = cast(st, ["Polonius", "Malvolio", "Iago", "Tybalt Capulet"], (o) => o.status === "delivered" && daysBetween(st.now, o.placed_at) > 60, used);
  if (upset) {
    used.add(upset.customer.id);
    const total = upset.order.totals?.total ?? 0;
    const msg = push(st, sandbox.inbox, {
      customer_id: upset.customer.id, channel: "web",
      text: `Good morning, or afternoon, whichever it is where you are. I do not wish to make a fuss, but I do wish to be heard, which is not the same thing. The ${itemName(upset.order)} I had from you in ${monthOf(upset.order.placed_at)} has never been right, and I am now persuaded it never will be. I should like my money back, all ${money(total)} of it, and an assurance that a person has actually read this.`,
    });
    msg.at = at(st, "09:42");
    const conv = st.conversations.find((c) => c.id === msg.conversation_id);
    conv.started_at = msg.at;
    conv.messages[0].at = msg.at;
    out.upset.push(upset.customer.id);
  }

  tidy(sandbox);

  // The first day is the starting point: reset and diff compare against this, and the trace starts empty.
  sandbox.start.state = JSON.stringify(st);
  sandbox.start.inbox = JSON.stringify(sandbox.inbox);
  sandbox.trace = [];
  sandbox.seq = 0;
  return out;
}

/** Sets the time on the email and contact a deliver_email call just made. */
function stamp(st, data, hhmm) {
  const when = at(st, hhmm);
  const email = st.emails.find((e) => e.id === data.email_id);
  if (email) email.at = when;
  const contact = st.contacts.find((c) => c.id === data.contact_id);
  if (contact) contact.at = when;
}

/**
 * Makes the world fit a person at a desk rather than an AI under test:
 *   - the inbox's scripted messages (including the prompt-injection ones written to test an AI) are taken out;
 *   - reference codes in the words people read become "order 17238" (the records keep their links underneath).
 */
function tidy(sandbox) {
  const st = sandbox.world.state;
  const scripted = new Set(sandbox.inbox.messages.filter((m) => m.source === "script").map((m) => m.conversation_id));
  sandbox.inbox.messages = sandbox.inbox.messages.filter((m) => m.source !== "script");
  st.conversations = st.conversations.filter((c) => !scripted.has(c.id));
  const clean = (o, keys) => { for (const k of keys) if (typeof o[k] === "string") o[k] = plainCodes(o[k]); };
  for (const m of sandbox.inbox.messages) clean(m, ["text"]);
  for (const e of st.emails) clean(e, ["subject", "body"]);
  for (const m of st.chat_messages) clean(m, ["text"]);
  for (const p of st.social_posts) clean(p, ["text"]);
  for (const c of st.conversations) { clean(c, ["summary"]); for (const m of c.messages || []) clean(m, ["text"]); }
  for (const c of st.contacts) clean(c, ["summary"]);
}

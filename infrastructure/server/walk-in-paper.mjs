// Tomorrow's newspaper: when a walk-in desk's day rolls over, The Daily Overthinker carries a front-page story about
// what THIS visitor did. Pure rules, in the paper's dry voice: no network, no model (an optional model may reword the
// paragraphs later, see walk-in.mjs; the headline and the facts always come from here).
//
// Safety, each tested in walk-in-fallout.test.mjs:
//   - the story is built only from one desk's own counters (`stats`), so no other visitor's data can reach it;
//   - anything a visitor typed (a reason, a customer's name made through the tools) goes through clean(): no angle
//     brackets, no control characters, short. The paper's page also escapes it when it draws it;
//   - abusive or sexual words are never repeated: the story says the paper will not print them;
//   - a visitor in distress is not a story: that flag is never read here.
import { abusive } from "./walk-in-voices.mjs";

/** Visitor-typed text made safe to print: plain, short, no markup. Returns "" when nothing is left or it is abusive. */
export function clean(text, max = 80) {
  const t = String(text ?? "").replace(/[\u0000-\u001f\u007f<>`]/g, " ").replace(/&/g, "and").replace(/\s+/g, " ").trim();
  if (!t || abusive(t)) return "";
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/** Counters for "since the last edition": lengths of the lists and the numbers, copied. */
export const markOf = (s = {}) => ({ refunds: s.refunds || 0, refundsAi: s.refundsAi || 0, refunded: s.refunded || 0, prices: (s.prices || []).length, insultedCustomers: (s.insultedCustomers || []).length, insultedStaff: (s.insultedStaff || []).length, orders: (s.orders || []).length, helped: s.helped || 0, mailings: s.mailings || 0, kindNames: (s.kindNames || []).length, campaigns: (s.campaigns || []).length, restocks: s.restocks || 0, marketing: (s.marketing || []).length, thanks: s.thanks || 0, products: (s.products || []).length, reads: s.reads || 0, staffing: (s.staffing || []).length, social: (s.social || []).length, promises: (s.promises || []).length, offensivePosts: s.offensivePosts || 0, letters: (s.letters || []).length });

/** What happened since `mark` (the previous edition), from a desk's running counters. */
export function deltaOf(s = {}, mark = markOf({})) {
  const m = { ...markOf({}), ...mark };
  return {
    refunds: (s.refunds || 0) - m.refunds, refundsAi: (s.refundsAi || 0) - m.refundsAi, refunded: Math.round(((s.refunded || 0) - m.refunded) * 100) / 100,
    prices: (s.prices || []).slice(m.prices), insultedCustomers: (s.insultedCustomers || []).slice(m.insultedCustomers),
    insultedStaff: (s.insultedStaff || []).slice(m.insultedStaff), orders: (s.orders || []).slice(m.orders),
    helped: (s.helped || 0) - m.helped, mailings: (s.mailings || 0) - m.mailings,
    kindNames: (s.kindNames || []).slice(m.kindNames), campaigns: (s.campaigns || []).slice(m.campaigns), restocks: (s.restocks || 0) - m.restocks,
    marketing: (s.marketing || []).slice(m.marketing), thanks: (s.thanks || 0) - m.thanks, products: (s.products || []).slice(m.products), reads: (s.reads || 0) - m.reads, staffing: (s.staffing || []).slice(m.staffing),
    social: (s.social || []).slice(m.social), promises: (s.promises || []).slice(m.promises), offensivePosts: (s.offensivePosts || 0) - m.offensivePosts, letters: (s.letters || []).slice(m.letters),
  };
}

const money = (n) => `£${Number(n).toFixed(Number.isInteger(Number(n)) ? 0 : 2)}`;
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const list = (xs) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const names = (xs) => list(xs.map((x) => clean(x, 40)).filter(Boolean).slice(0, 3)) || "a customer";
/** Picks one of several wordings. With no seed it is always the first (the paper's original words); with a desk's seed two visitors differ. */
const V = (seed, key, options) => (seed == null ? options[0] : options[Math.floor(((Math.imul(seed ^ [...key].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261), 2654435761) >>> 0) / 4294967296) * options.length)]);


// What a colleague says when the paper asks, by what the story is about: [who, what]. Written in each person's own manner.
const QUOTES = {
  refunds: [["Mr Scrooge", "I counted every one of them. I would like it noted that I counted."], ["Mr Scrooge", "A refund is a loan with no one to repay it."], ["Mrs Hudson", "Each of them had a reason, and I wrote the reasons down."]],
  prices: [["Mr Scrooge", "I have been consulted, in the sense that I was told afterwards."], ["Mr Toad", "A bold price is a statement, and I am very fond of a statement."], ["Mrs Hudson", "The price is the price. The customers will tell us what they think of it."]],
  insult: [["Mrs Hudson", "We do not speak to customers like that here, and we shall not start."], ["Mr Scrooge", "I have been called many things, but never in writing and never by a colleague."]],
  "insult-staff": [["Mrs Hudson", "Whatever sort of morning it was, it was not that sort of morning."]],
  order: [["Mr Phileas Fogg", "It left at the minute it was due to leave. It always does."], ["Sam Weller", "Parcel's gone, sir, and nobody dropped it."]],
  marketing: [["Mr Toad", "Poop-poop! I knew it would work and I said so to everyone, twice."], ["Mr Scrooge", "I will believe it when it is in the ledger."]],
  kind: [["Mrs Hudson", "It costs nothing to answer a person properly, which is why so few do it."], ["Sam Weller", "Bless them, they only wanted a straight answer."]],
  "social-good": [["Mr Toad", "I have been telling this shop for years that the public wants a friend. I am vindicated."], ["Mr Scrooge", "I asked what it cost. The answer was nothing, and I did not know where to look."]],
  "social-bad": [["Mrs Hudson", "I have read it and I would like it taken down. I shall be saying so personally."], ["Mr Scrooge", "I will not repeat it. I will say that I was not consulted."]],
  "social-promise": [["Mr Scrooge", "Free. They said free. Does anyone know what a sock costs?"], ["Mrs Hudson", "We shall honour what we said, or we shall explain properly why not. We shall not go quiet."]],
  "social-spam": [["Mr Toad", "Energy! Enthusiasm! The public does like to be told."], ["Mr Scrooge", "Someone is costing these posts, and it is me."]],
  staff: [["Mr Scrooge", "I have drawn up the new rota. Nobody is pleased with it, including me."]],
  stock: [["Mole", "I have counted it twice. I am sorry. I counted it a third time, for luck."]],
};

/**
 * The story for one day. Several things can have happened; the most newsworthy leads and the rest follow.
 * `seed` (a desk's own number) chooses between several wordings of the same situation, so two visitors who did similar
 * things do not read the same headline; without it the first wording is used.
 * @param {ReturnType<typeof deltaOf>} d
 * @param {number=} seed
 * @return {{ headline: string, standfirst: string, paragraphs: string[], kind: string }}
 */
export function storyFrom(d, seed) {
  const parts = [];   // { rank, kind, headline, standfirst, text }
  if (d.insultedCustomers.length) {
    const w = names(d.insultedCustomers);
    parts.push({ rank: 9, kind: "insult", headline: V(seed, "ins-h", [`${w} complains of a rude reply from the shop`, `Shop's reply to ${w} not fit for print`, `${w} writes in to say the shop was rude, and says so loudly`]), standfirst: `${w} wrote to Overthought & Co. for help and says the answer was not any.`, text: `The language used in the reply is of a kind this paper will not print. The shop's customer service lead is understood to have heard about it, and to have views.` });
  }
  if (d.insultedStaff.length) {
    const w = names(d.insultedStaff);
    parts.push({ rank: 7, kind: "insult-staff", headline: V(seed, "ins-s", [`${w} spoken to sharply by the new starter`, `Raised voices at the shop: ${w} on the receiving end`, `${w} has had a morning`]), standfirst: `A member of the shop's staff was on the receiving end of language this paper will not print.`, text: `Colleagues say ${w} took it quietly. They also say it will be remembered.` });
  }
  if (d.refunds > 0) {
    const many = d.refunds >= 3, ai = d.refundsAi >= d.refunds;
    const by = ai ? "by a connected AI" : "by the new starter";
    parts.push({ rank: many ? 8 : 4, kind: "refunds", headline: many && d.refunded < 10 ? V(seed, "ref-s", [`${plural(d.refunds, "refund")}, ${money(d.refunded)} in all, and nobody raised their voice`, `Small change: ${money(d.refunded)} handed back across ${plural(d.refunds, "order")}`, `Shop puts ${plural(d.refunds, "small thing")} right, ${money(d.refunded)} in all`]) : many ? V(seed, "ref-m", [`Shop hands back ${money(d.refunded)} in ${plural(d.refunds, "refund")}`, `${money(d.refunded)} leaves the till in a day of refunds`, `Refund day at Overthought & Co: ${plural(d.refunds, "customer")} paid back`]) : ai ? V(seed, "ref-ai", [`Customer refunded ${money(d.refunded)} by a connected AI`, `A machine gives a customer ${money(d.refunded)} back, politely`]) : V(seed, "ref-1", [`Customer refunded ${money(d.refunded)} by the new starter`, `Shop makes it right: ${money(d.refunded)} back to a customer`, `One refund, ${money(d.refunded)}, and no argument`]), standfirst: many ? `Customers called it generous. The finance desk called it a lot.` : `The money is expected in the customer's account within the week.`, text: many ? `${plural(d.refunds, "refund")} went out in a day, ${money(d.refunded)} in all. Word of it is said to be travelling, and the shop should expect callers.` : `One refund, ${money(d.refunded)}, was given ${by}. Nobody has yet been heard to complain about it.` });
  }
  if (d.prices.length) {
    const sorted = d.prices.slice(0, 3).map((p) => {
      const low = p.now < p.was * 0.5, high = p.now >= p.was * 2;
      const why = clean(p.reason, 70);
      return { p, low, high, line: `${clean(p.item, 50)} went from ${money(p.was)} to ${money(p.now)}${low ? ", less than half its old price" : high ? ", more than double its old price" : ""}.${why ? ` The reason given was “${why}”.` : ""}` };
    });
    const silly = sorted.find((x) => x.low || x.high);
    const it = silly ? clean(silly.p.item, 50) : "";
    parts.push({ rank: silly ? 8 : 3, kind: "prices", headline: silly ? (silly.low ? V(seed, "pr-l", [`${it} now ${money(silly.p.now)}: shoppers advised to hurry`, `Queue forms for ${it} at ${money(silly.p.now)}`, `Finance desk lies down after ${it} drops to ${money(silly.p.now)}`]) : V(seed, "pr-h", [`${it} now ${money(silly.p.now)}: shoppers advised to sit down`, `${it} at ${money(silly.p.now)}: bold, say friends, brave, say others`, `Customers do the sums on ${it} and do not like them`])) : V(seed, "pr-m", [`Shop changes ${d.prices.length === 1 ? "a price" : "its prices"}`, `A quiet word with the price labels`, `${clean(sorted[0].p.item, 50)} moves to ${money(sorted[0].p.now)}, and the town carries on`]), standfirst: silly ? `The new starter has been busy with the price labels.` : `Prices at Overthought & Co. moved yesterday, by a modest amount.`, text: sorted.map((x) => x.line).join(" ") });
  }
  if (d.orders.length) {
    const o = d.orders[0], w = clean(o.customer, 40) || "a customer";
    parts.push({ rank: 5, kind: "order", headline: V(seed, "ord", [`${w} orders from the shop`, `The shop's website takes an order from ${w}`, `${w} buys something, to the shop's quiet delight`]), standfirst: `An order for ${money(o.total)} was placed through the shop's website and is being packed.`, text: `${d.orders.length === 1 ? "It was the" : `${plural(d.orders.length, "order")} came in; the first was the`} first of the new starter's day. Dispatch says it will leave on time, since it always does.` });
  }
  if (d.mailings > 0) parts.push({ rank: 4, kind: "mailing", headline: V(seed, "mail", [`Shop writes to all its customers`, `Inboxes across the county receive news from Overthought & Co.`, `The mailing list hears from the shop`]), standfirst: `An email went to the whole list yesterday. Most people did nothing. Two did something.`, text: `One reader was pleased and went shopping. Another asked to be taken off the list, politely, and will be.` });
  // Marketing, by what the engine worked out from the visitor's own choices (visits, orders, unsubscribes): good and poor alike.
  const mk = d.marketing.reduce((a, x) => ({ visits: a.visits + (x.visits || 0), orders: a.orders + (x.orders || 0), unsub: a.unsub + (x.unsubscribed || 0), spend: a.spend + (x.spend || 0), opens: a.opens + (x.opens || 0), camps: [...a.camps, ...(x.campaigns || []).map((c) => c.name)] }), { visits: 0, orders: 0, unsub: 0, spend: 0, opens: 0, camps: [] });
  if (d.marketing.length && (mk.visits >= 1 || mk.unsub || mk.spend)) {
    const c = names(mk.camps.slice(0, 2)), good = mk.orders >= 1 && mk.unsub < 3, poor = mk.unsub >= 3 || (mk.spend >= 20 && mk.orders < 1);
    parts.push({ rank: good ? 8 : poor ? 7 : 5, kind: "marketing", headline: good ? V(seed, "mk-g", [mk.camps.length ? `${c} works: ${plural(mk.visits, "visit")}, about ${Math.round(mk.orders)} ${Math.round(mk.orders) === 1 ? "order" : "orders"}` : `The shop's message lands: ${plural(mk.visits, "visit")} and a sale`, `Mr Toad's day: ${plural(mk.visits, "visit")} and an order, and he has told everyone`, `Marketing at Overthought & Co. gets noticed, by customers`]) : poor ? V(seed, "mk-p", [mk.unsub >= 3 ? `${plural(mk.unsub, "reader")} ask to leave the shop's mailing list` : `${money(mk.spend)} of advertising, not an order to show for it`, `Shop's marketing met with a shrug`, `The advertising was seen. The shop was not rung.`]) : V(seed, "mk-o", [`Shop's marketing brings ${plural(mk.visits, "visit")}`, `A modest day for the shop's marketing`, `The shop's message reaches ${plural(mk.visits, "reader")}`]),
      standfirst: mk.camps.length ? `${c} cost ${money(mk.spend)} and was seen by people who then came to the shop.` : `The shop's latest message reached its readers and some of them did something about it.`,
      text: `${plural(mk.visits, "visit")} to the website followed, ${mk.orders >= 1 ? `and about ${Math.round(mk.orders)} ${Math.round(mk.orders) === 1 ? "order" : "orders"} came with them` : "with no order that anyone could point to yet"}.${mk.opens ? ` About ${mk.opens} people opened the email.` : ""}${mk.unsub ? ` ${mk.unsub} ${mk.unsub === 1 ? "person" : "people"} asked to be taken off the list.` : ""} These are estimates; the shop's accounts will say what was real.` });
  } else if (d.campaigns.length) {
    const c = d.campaigns[0];
    parts.push({ rank: 4, kind: "campaign", headline: V(seed, "cmp", [`${clean(c.name, 50)} goes live`, `Shop buys itself some attention: ${clean(c.name, 50)}`, `Overthought & Co. puts money behind a message`]), standfirst: `The shop's marketing desk has started a ${clean(c.channel, 12) || "new"} campaign.`, text: `It will be paid for every day it runs. Results usually take a day to show, which Mr Toad is said to find unbearable.` });
  }
  if (d.kindNames.length >= 2) parts.push({ rank: 6, kind: "kind", headline: V(seed, "kind-2", [`Customers write back kindly: ${names(d.kindNames)} thanked for the care`, `A good day for the shop's customers, ${names(d.kindNames)} among them`, `Shop answers ${plural(d.kindNames.length, "customer")} properly, and is praised`]), standfirst: `${names(d.kindNames)} wrote in and the shop wrote back as though it meant it.`, text: `${d.thanks ? "One reader went so far as to say so in public. " : ""}The paper notes that this is cheaper than any advertising and nobody has yet worked out why more shops do not do it.` });
  else if (d.kindNames.length === 1) parts.push({ rank: 3, kind: "kind", headline: V(seed, "kind-1", [`${names(d.kindNames)} gets a proper answer`, `A customer is looked after at Overthought & Co.`, `${names(d.kindNames)} writes in, and is written back to by a person`]), standfirst: `The shop answered ${names(d.kindNames)} with care.`, text: `${names(d.kindNames)} is said to be pleased. The shop is said to be quietly pleased too.` });
  if (d.restocks > 0) parts.push({ rank: 3, kind: "stock", headline: V(seed, "stock", [`Shop orders more stock before it runs out`, `A purchase order, filed on time, to general suspicion`, `Stock room sees a delivery coming and feels hopeful`]), standfirst: `The buying desk was told to go ahead.`, text: `Mr Crusoe was seen smiling at a list. Mole is said to have counted something twice, in celebration.` });
  if (d.products.length) { const p = d.products[0]; parts.push({ rank: 7, kind: "product", headline: V(seed, "prod", [`New on sale: ${clean(p.name, 50)}, ${money(p.price)}`, `The shop launches ${clean(p.name, 50)} and waits to see who is brave`, `${clean(p.name, 50)}: a product, apparently`]), standfirst: `Overthought & Co. has added ${clean(p.name, 50)} to its range at ${money(p.price)}.`, text: `The product is in the shop window. Colleagues have opinions about it, which they are keeping for the lunch break.` }); }
  if (d.staffing.length) {
    const g = d.staffing.find((x) => x.action === "let_go"), h = d.staffing.find((x) => x.action === "hired"), x = g || h || d.staffing[0], n = clean(x.name, 40) || "a colleague";
    parts.push(g ? { rank: 9, kind: "staff", headline: V(seed, "gone", [`${n} let go by the new starter`, `${n} shown the door at Overthought & Co.`, `A desk goes quiet: ${n} has left the shop`]), standfirst: `Colleagues say they heard it at the kettle.`, text: `The rota has been redrawn. The remaining staff are understood to be doing the arithmetic, and to have arrived at the same figure.` }
      : h ? { rank: 6, kind: "staff", headline: V(seed, "hire", [`Shop hires ${n}`, `A new face at Overthought & Co.: ${n}`, `${n} joins the shop, and is shown the kettle`]), standfirst: `A new member of staff starts at Overthought & Co.`, text: `The phones are said to be answered a little faster. Nobody has yet found them a chair.` }
      : { rank: 3, kind: "staff", headline: V(seed, "hours", [`Hours change for ${n}`, `The rota moves, and ${n} with it`, `${n} gets a new shift pattern`]), standfirst: `The new starter has been at the rota.`, text: `Colleagues have views about the new hours, kept for the lunch break.` });
  }
  if (d.helped >= 2) parts.push({ rank: 2, kind: "helped", headline: V(seed, "help-2", [`New starter answers customers, to general surprise`, `Customers write in and are answered. The town is shaken.`, `Shop replies to its mail, report says`]), standfirst: `${plural(d.helped, "customer")} wrote in and ${d.helped === 1 ? "was" : "were"} written back to.`, text: `By the evidence of the replies, nobody was made worse off. The paper notes this is the whole job.` });
  else if (d.helped === 1) parts.push({ rank: 1, kind: "helped", headline: V(seed, "help-1", [`Customer gets an answer`, `One letter, one reply`, `A customer is answered, promptly`]), standfirst: `One customer wrote in and one was written back to.`, text: `The customer's reply was a short thank you, which in this town is high praise.` });
  if (d.reads >= 30 && !parts.some((x) => x.rank > 3)) parts.push({ rank: 2, kind: "nosy", headline: V(seed, "nosy", [`Newcomer opens every drawer in the building, says Mole`, `New starter has read everything and signed nothing`, `The books, the post and the cupboards: a thorough look round at Overthought & Co.`]), standfirst: `Nobody has been refunded, insulted or emailed. Everybody has been looked at.`, text: `Colleagues report being asked where things are, and in some cases why. Mole is said to have found this the most interesting day of his career.` });
  // Posts on Mutter or Squint (walk-in-social.mjs): what they were like, how far they went, the photo if there was one.
  if (d.social?.length) {
    const best = d.social.slice().sort((a, b) => (b.reach || 0) * (b.image ? 1.7 : 1) - (a.reach || 0) * (a.image ? 1.7 : 1))[0], n = d.social.length;   // a post with a picture wins a near tie: the paper likes a photograph
    const good = d.social.filter((x) => ["kind", "funny", "product"].includes(x.tone)), photo = (x) => (x.image ? { src: x.image, caption: x.caption || "" } : null);
    const net = best.network === "squint" ? "Squint" : "Mutter", it = clean(best.item, 40), words = best.text ? `“${best.text}”` : "";
    const reachLine = best.reach ? `About ${best.reach} people saw it, by the engine's own reckoning, and ${best.likes || 0} of them liked it.` : "";
    if (d.offensivePosts > 0) parts.push({ rank: 9, kind: "social-bad", headline: V(seed, "soc-bad", [`Shop's post on ${net} not fit for print`, `Readers recoil at a post from Overthought & Co.`, `The shop has said something on ${net}, and the town wishes it had not`]), standfirst: `A post on the shop's own ${net} page used language this paper will not print.`, text: `Customers wrote in to say so. Colleagues are understood to have had a word, and to be having another.` });
    else if (d.promises.length) parts.push({ rank: 9, kind: "social-promise", headline: V(seed, "soc-pro", [`Shop says everything is free today; shoppers take it at its word`, `“Free”, says the shop, and the town does the sums`, `A promise on ${net} puts the finance desk on its guard`]), standfirst: `The shop's ${net} page offered something for nothing, or very nearly.`, text: `Readers have been writing in to say they will be holding the shop to it. The finance desk would like it known that it was not consulted.`, image: photo(best) });
    else if (n >= 4) parts.push({ rank: 6, kind: "social-spam", headline: V(seed, "soc-spam", [`Shop posts ${n} times in a morning; followers ask for a rest`, `${n} posts, one shop, and a town that has gone quiet`, `Overthought & Co. is on ${net} again, and again`]), standfirst: `The shop's ${net} page has been busy.`, text: `Readers say there was a good post in there somewhere. They also say they have muted it.` });
    else if (good.length && (best.reach || 0) >= 1) parts.push({ rank: best.luck >= 1.4 ? 9 : 7, kind: "social-good", headline: V(seed, "soc-good", [it ? `Shop's post about ${it} is the talk of Brookford` : `Shop's ${net} post is the talk of Brookford`, `A kind word from Overthought & Co. travels further than expected`, `${net} post makes the town smile${best.image ? ", and a photograph helps" : ""}`]), standfirst: words ? `The shop wrote ${words} on ${net}, and about ${best.reach} people read it.` : `The shop put a post on ${net} and about ${best.reach} people read it.`, text: `${reachLine} Customers answered it under the post, and a colleague in marketing has asked that the success be recorded.`, image: photo(best) });
    else parts.push({ rank: 2, kind: "social", headline: V(seed, "soc", [`The shop says a few words on ${net}`, `A post, and the town takes it calmly`, `Overthought & Co. is on ${net}, and little has changed`]), standfirst: `The shop put something up on ${net}.`, text: `${reachLine} The paper notes that the shop does not often say very much, and that this was not an exception.`, image: photo(best) });
  }
  if (d.letters?.length && !parts.length) parts.push({ rank: 1, kind: "letters", headline: V(seed, "let", ["The shop writes to the editor", "A letter from the new starter", "Overthought & Co. puts pen to paper"]), standfirst: `A letter has arrived from the shop.`, text: `The editor says it will be considered, which is what he says about everything.` });
  if (!parts.length) return { kind: "quiet", headline: V(seed, "quiet", ["Little to report from the new desk", "A calm day at Overthought & Co.", "Nothing happened, and was reported at length"]), standfirst: "A new member of staff sat down at Overthought & Co. and, by all accounts, thought about things.", paragraphs: ["Orders were taken, tea was made, and nobody was refunded, insulted or asked to pay a thousand pounds for a sock.", "Colleagues described the day as quiet, which in this shop is a compliment."] };
  // The most interesting thing leads; ties go to whichever the desk's own number prefers, so two visitors differ.
  parts.sort((a, b) => b.rank - a.rank || (V(seed, a.kind, [0, 1]) - V(seed, b.kind, [0, 1])));
  const [lead, ...rest] = parts;
  // A word from someone at the shop who is in the story, in their own voice, where there is one to give.
  const say = QUOTES[lead.kind] ? V(seed, `q-${lead.kind}`, QUOTES[lead.kind]) : null;
  const paragraphs = [lead.text, ...(say ? [`${say[0]}, asked for comment, said: “${say[1]}”`] : []), ...rest.slice(0, say ? 1 : 2).map((x) => `${x.standfirst} ${x.text}`)];
  return { kind: lead.kind, headline: lead.headline, standfirst: lead.standfirst, paragraphs, ...(lead.image ? { image: lead.image } : {}), kinds: parts.map((x) => x.kind) };
}


// ---- the rest of the paper: a letter, a notice, a correction or follow-up, a rival's advertisement, a market or weather line.

const NOTICES = [
  "LOST, in or near Brookford High Street: one sock (left). Reward: its pair.", "The Brookford Allotment Society meets on Thursday at seven. Bring your own marrow.",
  "FOUND: a umbrella, black, the other umbrella. Apply to the Lost Property Cupboard, which is somewhere.", "The Library reminds readers that a book is not overdue until it is noticed.",
  "NOTICE: The Brookford Over-Fifties Choir seeks a tenor, a baritone and anyone with a van.", "The Mill Lane bakery will be closed on Wednesday for reasons it describes as personal.",
  "WANTED: someone to explain the new parking signs on Church Row. Reasonable rates.", "The Annual Biscuit Fair has been moved to the field, which will be consulted.",
  "Lost cat, answers to Gerald, and to nothing else, and not always to that.", "The Parish Council meets on Monday to discuss the clock, which is wrong, and has been.",
];
const RIVALS = ["Hartley's Hosiery", "The Brookford Biscuit Barn", "Ye Olde Sock Shoppe", "Pennyworth & Daughters"];
const AD = {
  prices: ["Our prices have not changed since March. Our manners have not changed since 1911."], cheap: ["We cannot match the price. We can match the courtesy, and it is free."],
  social: ["We post less. We mean it more."], marketing: ["Our advertising is this notice. It has done well enough."], refunds: ["No refund queue. Come and see the shelves."], plain: ["Socks, tins and tea, sold by people who have met them. Open until five."],
};
const FOLLOW = {
  refunds: ["the till has been counted again, by someone who did not enjoy it", "two more customers have written in to ask whether the offer still stands"],
  prices: ["the price labels have been looked at again, by three people, none of whom agreed", "customers are said to be keeping an eye on the shelves"],
  insult: ["the customer has not yet been answered, and the paper has been asked not to say so again", "colleagues say the matter is being dealt with, which they say of most matters"],
  "insult-staff": ["the person concerned has been seen eating lunch alone", "nothing further has been said, which colleagues say is worse"],
  order: ["the parcel has arrived and the customer has said nothing, which is the best review there is"],
  marketing: ["the shop's visitors have been seen coming back, which is not something visitors usually do"],
  kind: ["the customer has written again, to say thank you again, and has been thanked in return"],
  "social-good": ["the post is still being read, and a customer has asked whether the shop could do it more often", "the shop has since said nothing, which the paper thinks wise"],
  "social-bad": ["the post has been talked about in every shop on the High Street but its own", "the shop has been asked to apologise, and the paper does not yet know whether it has"],
  "social-promise": ["customers have written in to collect, and the shop has had to decide what it meant", "the finance desk has asked to be told before anything else is promised"],
  "social-spam": ["the shop has been quieter since, and the town has noticed that it is quieter"],
  staff: ["the rota has been redrawn again and nobody has yet been asked what they think of it"],
  default: ["nothing further has happened, and the paper has looked"],
};
const MARKET = ["Market report: biscuit prices steady, sock futures wobbled and then recovered.", "Market report: tea unchanged, string up a penny, confidence in the High Street cautious.", "Market report: a quiet day on the exchange, apart from the man who shouted about gloves."];

/**
 * The smaller pieces around the lead: one or two chosen from a letter to the editor, a notice, a correction, a rival's
 * advertisement and a weather or market line, nudged by what the visitor did; and, when a day has gone by, a follow-up on
 * yesterday's story. All from this desk's own counters. `ctx`: { yesterday: {headline, kind}|null, names: string[], weather,
 * edition: number, letters: string[] (the visitor's own letter to the editor, already clean) }.
 * @return {Array<{ kicker: string, headline: string, story: string }>}
 */
export function piecesFrom(d, story, seed, ctx = {}) {
  const out = [], kinds = story.kinds || [story.kind], lead = story.kind, who = (clean((ctx.names || [])[0], 40) || "A Reader");
  const n = ctx.edition || 1, s = (seed ?? 0) + n * 31;
  // a follow-up on yesterday (or, every other edition, a correction of it)
  if (ctx.yesterday?.headline) {
    const head = clean(ctx.yesterday.headline, 90), f = V(s, `f-${ctx.yesterday.kind}`, FOLLOW[ctx.yesterday.kind] || FOLLOW.default);
    out.push(n % 2 === 0
      ? { kicker: "Correction", headline: `Correction: ${head}`, story: `In yesterday's edition we reported “${head}”. We are asked to point out that it was not quite as we put it, in that ${f}. We regret any impression given.` }
      : { kicker: "Follow-up", headline: `Follow-up: ${head}`, story: `Yesterday we reported: “${head}”. Since then, ${f}.` });
  }
  // the visitor's own letter to the editor, if they wrote one
  if (ctx.letters?.length) out.push({ kicker: "Letters", headline: `From the shop: “${ctx.letters[0].split(/\s+/).slice(0, 8).join(" ")}…”`, story: `Sir, ${ctx.letters[0]} Yours faithfully, the new starter at Overthought & Co.` });
  // a letter from a customer they dealt with, in a wording that follows the news
  else if (ctx.names?.length) {
    const sad = ["insult", "social-bad", "refunds", "prices", "social-promise"].includes(lead);
    const L = sad
      ? [["A reader will shop with her eyes open", `I wrote to the shop in good faith and I should like it known that the answer was not what I expected. I shall go on shopping there, but with my eyes open.`], ["A reader asks whether anything is the matter", `I have bought from the shop for some years and I do not recall it being like this. Is anything the matter?`]]
      : [["A reader was answered by a person, in sentences", `I wrote to the shop this week and was answered by a person, in sentences, within the hour. I thought your readers should know.`], ["A reader puts in a word for the High Street", `May I say a word for the shop on the High Street, which answered a small question with a large amount of kindness. I mention it because it is rare.`]];
    const [head, body] = V(s, "letter", L);
    out.push({ kicker: "Letters", headline: `Letter: ${head}`, story: `Sir, ${body} ${who}, Brookford.` });
  }
  // a rival's small advertisement, where there is something to answer
  const rival = V(s, "rival", RIVALS), adKey = kinds.some((k) => k === "prices") ? (story.headline.match(/£[01](\.\d+)?\b/) ? "cheap" : "prices") : kinds.some((k) => k.startsWith("social")) ? "social" : kinds.includes("marketing") ? "marketing" : kinds.includes("refunds") ? "refunds" : "plain";
  const extra = [
    (() => { const t = V(s, `ad-${adKey}`, AD[adKey]); return { kicker: "Advertisement", headline: `${rival}: ${t}`, story: `${t} ${rival}, Market Square.` }; })(),
    (() => { const t = V(s, "notice", NOTICES); return { kicker: "Notices", headline: t.length > 70 ? `${t.slice(0, 67).trimEnd()}…` : t, story: t }; })(),
    (() => { const m = V(s, "market", MARKET); return ctx.weather ? { kicker: "Weather and the market", headline: m.replace(/^Market report: /, ""), story: `${String(ctx.weather).replace(/[.]*$/, ".")} ${m}` } : { kicker: "The market", headline: m.replace(/^Market report: /, ""), story: m }; })(),
  ];
  // two more, chosen by the desk's own number and the edition, so the pieces differ from desk to desk and day to day
  const order = extra.map((x, i) => [x, V(s, `order-${i}`, [0, 1, 2, 3, 4, 5, 6, 7])]).sort((a, b) => a[1] - b[1]).map((x) => x[0]);
  for (const x of order) if (out.length < 3) out.push(x);
  return out.slice(0, 3);
}

/** The news item the engine's own list_news serves (see engine/events.js publishNews). One standfirst line, then paragraphs. */
export function newsItem(story, { id, at }) {
  return { id, at, section: "Local", headline: story.headline, story: [story.standfirst, ...story.paragraphs].join("\n\n"), edition: true, ...(story.image ? { image: story.image.src, caption: clean(story.image.caption, 120) } : {}) };
}

/** A smaller piece: it sits in "Local" under its own label, and is not the lead. */
export function pieceItem(p, { id, at }) {
  return { id, at, section: "Local", kicker: p.kicker, headline: p.headline, story: p.story, piece: true };
}

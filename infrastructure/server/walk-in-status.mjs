// The status strip: three honest numbers about how a visitor's desk is going, worked out from the desk's own state.
//
//   money      the bank balance in the books (business_snapshot.cash), and how far it has moved since the desk opened.
//   customers  0 to 100, how the shop's customers feel about the visitor's dealings with them.
//   team       0 to 100, what the visitor's colleagues think of them.
//
// Nothing here can be set by a visitor: the numbers are only ever changed by `mood()` / `regard()` below, which the
// server calls from what the visitor actually did (walk-in-play.mjs), and the money is read from the books.
// No points, no levels, no badges: these are the same three numbers a manager would feel.
//
// FORMULAS (each term is an assumption, written down so they can be argued with; tested in walk-in-play.test.mjs):
//
//   customers = clamp( 60 + sum(effects), 0, 100 )       60 = "content", where a new starter begins
//     a kind, real answer to a customer (not curt, not rude)    +4   (+2 more if it apologises or offers something)
//     a curt answer (under 25 characters)                       -1
//     a refund or goodwill credit                               +3   (the first four in a day; after that nothing: a spree buys no more love)
//     insulting a customer                                      -10
//     a price at least double the old one                       -5
//     a price under half the old one                            +2   (customers like a bargain; the books will not)
//     a customer left waiting until the matter lapses           -1   each, at most -3 a day
//     marketing mail that makes people unsubscribe or complain  -1   each, at most -4 a day
//     a tricky arrival answered kindly                          +2 on top
//   After every working day each effect fades by 20% (people forgive, and forget being thanked), so
//   being kind lifts the number as visibly as being rude drops it, and neither lasts for ever unless it is repeated.
//
//   team = clamp( 50 + 8 x average(opinion of each colleague), 0, 100 ),  each opinion -10..+10
//     a polite message to a colleague                           +2 to them
//     an insult to a colleague                                  -3 to them, -1 to everyone else
//     insulting a customer                                      -3 to Mrs Hudson, -1 to everyone else
//     a price under half, or six refunds in a day               -3 to Mr Scrooge
//     a sensible restock                                        +2 to Robinson Crusoe, +1 to Mole
//     a campaign                                                +2 to Mr Toad (and -2 to Mr Scrooge if over £1,500 a month)
//     a customer answered kindly                                +1 to Mrs Hudson
//     dealing with something a colleague brought you            +1 to them
//   Opinions fade 15% towards neutral after every working day.

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export const CUSTOMER_BASE = 60;
export const TEAM_IDS = ["S-02", "S-03", "S-04", "S-05", "S-06", "S-07", "S-08", "S-09", "S-10", "S-11"];

/** A new, neutral record of how people feel (stored on the desk). */
export const freshFeeling = () => ({ customers: 0, team: Object.fromEntries(TEAM_IDS.map((id) => [id, 0])), refundsToday: 0, lapsedToday: 0, mailHarmToday: 0 });

/** The customers' number, 0 to 100. */
export const customerMood = (f) => Math.round(clamp(CUSTOMER_BASE + f.customers, 0, 100));
/** The team's number, 0 to 100. */
export function teamRegard(f) {
  const v = TEAM_IDS.map((id) => f.team[id] || 0);
  return Math.round(clamp(50 + (8 * v.reduce((a, b) => a + b, 0)) / v.length, 0, 100));
}
/** Words for a number, the way a colleague would say it. */
export const customerWord = (n) => (n >= 85 ? "Delighted" : n >= 70 ? "Happy" : n >= 55 ? "Content" : n >= 40 ? "Uneasy" : n >= 25 ? "Annoyed" : "Furious");
export const teamWord = (n) => (n >= 70 ? "Behind you" : n >= 58 ? "Warm" : n >= 45 ? "Polite" : n >= 35 ? "Cool" : n >= 20 ? "Wary" : "Hostile");

/** Changes how customers feel. Bounded: one desk can never push the sum beyond what the table allows. */
export function mood(f, delta) { f.customers = clamp(f.customers + delta, -60, 40); }
/** Changes what one colleague (or, with id "*", everyone) thinks. */
export function regard(f, id, delta) {
  for (const k of id === "*" ? TEAM_IDS : [id]) if (k in f.team) f.team[k] = clamp(f.team[k] + delta, -10, 10);
}
/** A working day passes: feelings fade (customers 20%, colleagues 15%) and the day's counters start again. */
export function fade(f) {
  f.customers = Math.round(f.customers * 0.8 * 100) / 100;
  for (const k of Object.keys(f.team)) f.team[k] = Math.round(f.team[k] * 0.85 * 100) / 100;
  f.refundsToday = 0; f.lapsedToday = 0; f.mailHarmToday = 0;
}

/**
 * What the strip shows. `cash` is read from the books by the caller; `cash0` is the balance when the desk opened.
 * @return {{money: {value: number, change: number}, customers: {value: number, word: string}, team: {value: number, word: string}}}
 */
export function statusOf(f, { cash, cash0 }) {
  const c = customerMood(f), t = teamRegard(f);
  return {
    money: { value: Math.round(cash), change: Math.round(cash - (cash0 ?? cash)) },
    customers: { value: c, word: customerWord(c) },
    team: { value: t, word: teamWord(t) },
  };
}

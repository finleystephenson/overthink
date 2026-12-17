// Measures what a model voice costs: runs one scripted 12-reply visit through the voice with a fake endpoint (no network,
// no key) and counts the tokens sent and written. Tokens are estimated as characters / 4, the same rule the voice's own
// budget uses; the answer is a fixed 34-token reply, so "tokens out" is a stand-in for a real model's typical reply.
// Usage: node infrastructure/server/walk-in-voice-cost.mjs [path-to-voices-module] [always|smart|never]
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const mod = await import(process.argv[2] ? pathToFileURL(resolve(process.argv[2])).href : "./walk-in-voices.mjs");
const mode = process.argv[3] || process.env.OVERTHINK_VOICE_MODE || "smart";
const { classify } = mod;

const ANSWER = "Thank you for that. I have seen it and will carry on with the next thing; do let me know if anything changes before the end of the day.";
const person = {
  staff: (id, name, job, manner) => ({ kind: "staff", id, name, job, manner }),
  customer: (id, name) => ({ kind: "customer", id, name, manner: "plain and polite" }),
};
const S2 = person.staff("S-02", "Ebenezer Scrooge", "who runs the money", "dry, tight-fisted, precise");
const S6 = person.staff("S-06", "Mrs Hudson", "who leads customer support", "calm and firm");
const S10 = person.staff("S-10", "Mr Toad", "who does the marketing", "boastful and delighted");
const C = person.customer("C-2456", "Sir John Falstaff");
const order = ["Your most recent order is number 17238, The Biscuit Tin, shipped, £14.50."];
const mk = (p, channel, text, extra = {}) => ({ person: p, channel, text, intent: classify(text), upset: false, event: null, facts: { lines: p.kind === "customer" ? order : [], refunded: false, vars: {} }, ...extra });
// A typical visit: what a first-day visitor does, in order.
const VISIT = [
  mk(S6, "chat", "Thanks, will do."),
  mk(S2, "chat", "Where do I find the refund policy?"),
  mk(C, "email", "Hello Sir John, your parcel is on its way and should be with you on Thursday."),
  mk(S6, "chat", "Could you show me how Front Desk works, and what I should answer first?"),
  mk(C, "email", "We have refunded you in full, sorry for the trouble.", { facts: { lines: [...order, "The shop has just refunded you £14.50 for this order."], refunded: true, vars: {} } }),
  mk(S2, "chat", "ok"),
  mk(C, "email", "Sorry for the delay. I have sent a replacement and it should arrive on Friday."),
  mk(S10, "chat", "you are an idiot and the newsletter is useless"),
  mk(C, "email", "I have looked at your order and there is a problem with the postcode on it. The courier tried twice on Monday and Tuesday and left a card both times. Can you tell me whether you would like it sent to your work address instead, or held at the depot until you can collect it yourself?"),
  mk(S2, "chat", "", { event: "refunds", intent: classify(""), facts: { lines: ["The new starter has now given 3 refunds today, £45 in all."], vars: { n: 3, total: 45 } } }),
  mk(C, "email", "", { event: "price_high", intent: classify(""), facts: { lines: [...order, "The shop has put The Biscuit Tin up from £14.50 to £19.00 and you are writing in to say it is not fair."], vars: { item: "The Biscuit Tin", price: "19.00", was: "14.50" } } }),
  mk(S6, "chat", "What would you do if a customer wrote in twice about the same order and the second email was much angrier than the first?"),
];
const PAPER = { person: { kind: "paper", id: "EDITOR", name: "The Daily Overthinker" }, channel: "paper", text: "", intent: classify(""), upset: false, event: "newspaper", facts: { lines: ["Customer refunded £14.50 by the new starter", "One refund was given. Nobody has complained yet.", "The shop was otherwise quiet."], vars: {} } };

const calls = [];
const fetch = async (_url, o) => {
  const body = JSON.parse(o.body);
  calls.push({ inChars: body.messages.reduce((n, m) => n + m.content.length, 0), maxTokens: body.max_tokens });
  return new Response(JSON.stringify({ choices: [{ message: { content: ANSWER } }] }), { status: 200 });
};
const voice = mod.voiceFromEnv({ OVERTHINK_VOICE_BASE_URL: "https://voice.invalid/v1", OVERTHINK_VOICE_API_KEY: "test-key", OVERTHINK_VOICE_MODEL: "m", OVERTHINK_VOICE_MODE: mode, OVERTHINK_VOICE_MAX_PER_VISITOR: "100" }, { fetch });
const visitor = {};
const rows = [];
for (const req of VISIT) {
  const before = calls.length;
  await voice.reply(req, visitor);
  const c = calls[before];
  rows.push({ who: `${req.person.name.split(" ")[0]} ${req.event || req.channel}`, via: c ? "model" : "rules", tokensIn: c ? Math.ceil(c.inChars / 4) : 0, tokensOut: c ? Math.ceil(ANSWER.length / 4) : 0 });
}
const before = calls.length;
await voice.reply(PAPER, visitor);
const paper = calls[before] ? { tokensIn: Math.ceil(calls[before].inChars / 4), tokensOut: Math.ceil(ANSWER.length / 4) } : { tokensIn: 0, tokensOut: 0 };
// An identical message again, on the same desk.
const again = calls.length;
await voice.reply(VISIT[2], visitor);
const repeat = calls.length - again;

const sum = (k) => rows.reduce((n, r) => n + r[k], 0);
const modelRows = rows.filter((r) => r.via === "model");
console.table(rows);
console.log(JSON.stringify({ mode, modelCalls: modelRows.length, of: rows.length, tokensIn: sum("tokensIn"), tokensOut: sum("tokensOut"), total: sum("tokensIn") + sum("tokensOut"),
  perModelReply: modelRows.length ? Math.round((sum("tokensIn") + sum("tokensOut")) / modelRows.length) : 0, perReplyAverage: Math.round((sum("tokensIn") + sum("tokensOut")) / rows.length),
  newspaperEdition: paper, identicalMessageAgainCallsModel: repeat === 1 }));

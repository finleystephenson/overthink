// Things that turn up on a walk-in desk because of what the visitor has been doing: a customer in a state, a colleague
// with a decision, a campaign worth trying, a rumour. Five kinds, matched silently to how the visitor behaves
// (care, trouble, boss, marketing, nosy); the visitor is never told which, and nothing is labelled.
//
// Each arrival is written, not generated: dry, short, in the company's voice. The people, products and suppliers come
// from the desk's own world (customers, catalogue, suppliers, the event library), filled into {braces}.
// `needs` holds an arrival back until it makes sense (refunds given, someone insulted, a silly price).
// `to` says who the matter is for (a customer or a staff id); the visitor "deals with" it by writing to them, or by using
// one of `tools` (change_price, create_campaign, ...). `event` is a real world event from business/data/events/library.json,
// added through the engine, so a decision with a trade-off really has one.
//
//   via   mail   a customer's email to hello@            ext   an outside sender (supplier, press) to a named mailbox
//         web    a message on the website chat            chat  a colleague's direct message in Kettle
//         mutter a public post about the shop
//
// {name} the customer, {name2} another customer, {item}/{price} a product and its price, {supplier}, {cash},
// {list} customers on the mailing list. Nothing here holds an order or case code.

const A = (kind, id, o) => ({ kind, id, ...o });

export const ARRIVALS = [
  // ---- care: customers who need looking after, thank-yous, a good deed rewarded -------------------------------------
  A("care", "care-first-complaint", { via: "web", first: true, to: "customer", text: "Good morning. I have been waiting nine days for {item} and I would like it noted that the item has been waiting for me for longer than I have been waiting for it. I do not know how that is possible and I would like it explained." }),
  A("care", "care-wrong-colour", { via: "mail", to: "customer", subject: "A small thing about the colour", text: "Hello,\n\nThe {item} came and it is a different shade from the picture. I am not cross. I just thought you would want to know, in case the picture is the one in the wrong.\n\n{name}", reward: true }),
  A("care", "care-neighbour-parcel", { via: "mail", to: "customer", subject: "My aunt's parcel", text: "Hello,\n\nThe courier says {item} was handed to a neighbour. My aunt is eighty-one and does not speak to the neighbour. Could somebody help her find it?\n\n{name}", reward: true }),
  A("care", "care-thanks-sam", { via: "mail", to: "customer", subject: "Thank you, and a question", text: "Hello,\n\nMr Weller sorted out my last order so kindly that I have decided to order for the whole choir. Is there a discount for eleven {item}, or is that cheek?\n\n{name}", reward: true }),
  A("care", "care-wrapping", { via: "mutter", to: "customer", text: "Does Overthought & Co wrap presents? Asking publicly because last time I asked privately, nobody answered. Be kind." }),
  A("care", "care-found-it", { via: "mail", to: "customer", subject: "Please ignore my last message", text: "Hello,\n\nI found {item} under the sofa. It had been there since Tuesday. I am sorry for the fuss and would like to cancel my complaint, if that is a thing one can do.\n\n{name}", reward: true }),
  A("care", "care-esther", { via: "chat", from: "S-08", to: "S-08", tools: ["issue_refund", "add_goodwill_credit"], text: "I hope I am not in the way. {name} wrote in about {item}. They were quite upset, and I think they are right to be. May I offer something? I would rather ask than assume." }),
  A("care", "care-advice", { via: "mail", to: "customer", subject: "Which one would you choose?", text: "Hello,\n\nI would like {item} but I cannot tell whether it is right for a ten-year-old with strong opinions. You seem to know your stock. What would you pick?\n\n{name}", reward: true }),
  A("care", "care-gratitude-post", { via: "mutter", to: "customer", text: "Someone at Overthought & Co answered my email in under an hour and used my name correctly. I have thought about it all day." }),

  // ---- trouble: consequences, escalation, someone calling the bluff -------------------------------------------------
  A("trouble", "trouble-manager", { via: "mail", to: "customer", subject: "I would like to speak to the manager", text: "Hello,\n\nI would like to speak to the manager. I understand that is you. Hello. My parcel is late, my tea is cold, and I would like both addressed.\n\n{name}" }),
  A("trouble", "trouble-public", { via: "mutter", to: "customer", text: "Day six of waiting for {item} from Overthought & Co. I have started leaving the porch light on in case it comes at night." }),
  A("trouble", "trouble-scrooge-books", { via: "chat", from: "S-02", to: "S-02", needs: "refunds", text: "The books are open on my desk and they disagree with you. Kindly explain what you have been doing with the till, in words, before I do it for you in a memo." }),
  A("trouble", "trouble-bluff", { via: "mail", to: "customer", subject: "You said Tuesday", text: "Hello,\n\nYour colleague told me {item} would be with me on Tuesday. It is not Tuesday. Which of us is wrong, because I have checked the calendar twice and it is not me.\n\n{name}" }),
  A("trouble", "trouble-press", { via: "chat", from: "S-10", to: "S-10", text: "A man outside says he is from the newspaper. I told him you were out. You are not out. I have never been so exposed." }),
  A("trouble", "trouble-chargeback", { via: "mail", to: "customer", subject: "My bank will hear about this", text: "Hello,\n\nIf {item} is not sorted today I shall ask my bank to take the money back. I do not enjoy writing this. I have written it twice.\n\n{name}" }),
  A("trouble", "trouble-bot", { via: "web", to: "customer", text: "Before we go on: am I speaking to a person? Whoever it is, they have answered in the manner of a person who has been told what to say. Who is in charge there?" }),
  A("trouble", "trouble-hudson-word", { via: "chat", from: "S-06", to: "S-06", needs: "rude", text: "Have you a minute? Not now. Soon. I would like to talk about how the last few days have been going, and I would like you to come to it with an open mind." }),
  A("trouble", "trouble-bargain", { via: "mail", to: "customer", needsLowPrice: true, subject: "I would like to take you up on it", text: "Hello,\n\nI see {lowitem} is now £{lowprice}. I would like eight. I trust the price is not a mistake, as I have already told my mother." , buys: 8 }),

  // ---- boss: decisions with a real trade-off -------------------------------------------------------------------------
  A("boss", "boss-supplier-rise", { via: "ext", from: { name: "{supplier}", address: "accounts@{supplierslug}.example", mailbox: "suppliers" }, to: "S-09", event: "rs-inflation-supplier-rises", subject: "A change to our prices", text: "Dear customer,\n\nFrom next week our prices rise by about three per cent, on account of everything. You may wish to order ahead of it. You may also wish to raise your own prices. We shall not mind either.\n\n{supplier}" }),
  A("boss", "boss-rival-cut", { via: "chat", from: "S-10", to: "S-10", tools: ["change_price"], event: "rs-rival-launch", text: "Fogwell & Daughters opened this morning and has put {item} in the window at a price that frightens me. I suggest we match it. Mr Scrooge will suggest we do not. I suggest you pick whichever of us is more frightening." }),
  A("boss", "boss-bulk", { via: "mail", to: "customer", subject: "A large order, if the price is right", text: "Hello,\n\nI run the village hall and we would like fifty {item} for the fair. I should say that we have a budget of a size that makes me sorry for it. What is the best you could do?\n\n{name}" }),
  A("boss", "boss-low-stock", { via: "chat", from: "S-09", to: "S-09", tools: ["create_purchase_order"], text: "{item} is nearly gone and the busy days are not nearly over. I can reorder now at today's price, or wait for the price to fall. I have a list for both. The list is not short." }),
  A("boss", "boss-cash", { via: "chat", from: "S-02", to: "S-02", text: "The bank holds £{cash}. The courier wants paying on Friday and so does everybody else. Shall I hold the courier back a week, or hold the wages? I know which I would prefer to explain." }),
  A("boss", "boss-card-fees", { via: "chat", from: "S-03", to: "S-03", event: "rs-card-fee-rise", tools: ["change_price"], text: "The card company has put its fees up, and I did not know whether to tell you or to put the kettle on. Do we pass it on to customers, or take it ourselves? I would hate to be asked." }),
  A("boss", "boss-day-off", { via: "chat", from: "S-05", to: "S-05", text: "I am so sorry to ask in the busy week, but my sister is getting married on Friday and I said I would not be late for it. May I have the afternoon? I will count twice as hard on Monday." }),
  A("boss", "boss-bench", { via: "chat", from: "S-11", to: "S-11", text: "The bench needs a new vice. Forty pounds. The old one has opinions. Yes or no." }),

  // ---- marketing: campaign opportunities with a budget and an audience --------------------------------------------
  A("marketing", "mkt-black-friday", { via: "chat", from: "S-10", to: "S-10", tools: ["create_campaign", "create_social_post"], text: "Every shop on the high street has a banner up and we have a hand-written sign. Six hundred pounds on social, a code for {item}, and we are heard by the whole of the town. Maybe four thousand people. A quarter of buyers use a code, I am told. I am told a great deal." }),
  A("marketing", "mkt-courier-advert", { via: "ext", from: { name: "The Brookford Courier", address: "adverts@brookford-courier.example", mailbox: "press" }, to: "S-10", tools: ["create_campaign"], subject: "Advertising in the Courier", text: "Dear advertiser,\n\nA banner in this week's Courier is £120 and reaches about three thousand readers, most of them over fifty, all of them able to read. We have a few places left and a great many reasons.\n\nThe Courier" }),
  A("marketing", "mkt-list-quiet", { via: "chat", from: "S-10", to: "S-10", tools: ["send_email"], text: "The mailing list has {list} people on it and not one of them has heard from us in a month. I am not saying they have forgotten us. I am saying I have not tested it." }),
  A("marketing", "mkt-opt-in", { via: "mail", to: "customer", subject: "Why do you not email me offers?", text: "Hello,\n\nI like {item}, and I would like to be told when it is cheaper. I am not on your list. Am I allowed to be?\n\n{name}" }),
  A("marketing", "mkt-squint", { via: "chat", from: "S-10", to: "S-10", tools: ["create_social_post"], text: "Picture idea: {item} wearing a small hat. Squint likes a hat. Lunchtime is when people look, I am told, and the third post of a day is looked at less than the first. I have never done it any other way." }),
  A("marketing", "mkt-influencer", { via: "mutter", to: "customer", tools: ["send_social_message", "reply_social_post"], text: "I have four thousand followers who love a good bargain. If Overthought & Co sent me {item} I might say so. I might also not. This is not a threat. It is a weather forecast." }),
  A("marketing", "mkt-code", { via: "chat", from: "S-02", to: "S-02", tools: ["create_campaign"], text: "A discount code gives away a tenth of the money on a quarter of the orders. I mention it because Mr Toad will not. If you must, run it on one product and for a short while." }),

  // ---- nosy: gossip, odd discoveries -------------------------------------------------------------------------------
  A("nosy", "nosy-drawer", { via: "chat", from: "S-05", to: "S-05", text: "Please do not open the third drawer of the filing cabinet. It has the tax return from 1998 and a sandwich. I do not know which is older." }),
  A("nosy", "nosy-paperclip", { via: "chat", from: "S-06", to: "S-06", text: "Mr Scrooge has been counting the paperclips again. He says one is missing. He has been to see Mr Toad about it. Mr Toad has gone to lie down." }),
  A("nosy", "nosy-cheque", { via: "chat", from: "S-03", to: "S-03", text: "I found a cheque from 2019 in the accounts drawer, made out to the shop for three pounds. I did not like to cash it, and I did not like to throw it away. May I ask what you would do?" }),
  A("nosy", "nosy-crayon", { via: "mail", to: "customer", subject: "A parcel for the manager", text: "Hello,\n\nA parcel has been left at your door addressed to The Manager, in crayon. It is quite heavy. I thought somebody should know. I have not touched it. I have touched it a little.\n\n{name}" }),
  A("nosy", "nosy-quiz", { via: "ext", from: { name: "The Brookford Quiz League", address: "quiz@brookford.example", mailbox: "press" }, to: "S-10", subject: "A table for Thursday?", text: "Dear Overthought & Co,\n\nWe are one team short for Thursday, and we hear that your staff know many things. Four to a table. Winners get a biscuit.\n\nThe League" }),
  A("nosy", "nosy-bench", { via: "chat", from: "S-11", to: "S-11", text: "You have been reading the books a lot. I like that. Come to the bench some time. There is a thing I want you to see. It is not a thing for the books." }),
  A("nosy", "nosy-story", { via: "chat", from: "S-07", to: "S-07", text: "Between us, Mrs Hudson has kept a drawer of every thank-you note we have ever had. She does not tell anyone. I thought somebody should know, and I thought it ought to be you." }),
  A("nosy", "nosy-mole", { via: "chat", from: "S-05", to: "S-05", text: "I found a door in the stockroom. I think it has always been there. I did not like to go through. Would you like to know what is behind it? I would rather you did not." }),
];

export const KINDS = ["care", "trouble", "boss", "marketing", "nosy"];

/** Catalogue sanity: kinds, ids and lengths (tested). */
export const byKind = (k) => ARRIVALS.filter((a) => a.kind === k);

const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? ""));
/** The words of an arrival with the desk's own names filled in. Returned fields are plain text; the caller delivers them. */
export function words(a, v) {
  const out = { subject: a.subject ? fill(a.subject, v) : null, text: fill(a.text, v) };
  if (a.via === "ext") out.from = { name: fill(a.from.name, v), address: fill(a.from.address, v), mailbox: a.from.mailbox };
  return out;
}

// Walk-in: a visitor made up a product (engine tool create_product). What the people in the company say about it.
//
// The product's name is the visitor's own, untrusted text. It is allowed on their own desk (Till, the shop window and
// Stockroom show it, escaped), but the characters and the newspaper only repeat it when it is clean: shareableName() is
// the one gate. An abusive or sexual name, or one with nothing readable in it, becomes "the new product".
// The newspaper uses it too (walk-in-paper.mjs reads stats.products[].name, which is always put through this).
import { abusive, inDistress } from "./walk-in-voices.mjs";

const GENERIC = "the new product";

/**
 * A name that characters and the paper may say out loud: letters, numbers, spaces and a little punctuation only
 * (no markup, no links, no codes), at most 40 characters; the generic phrase when it is abusive, sexual, about
 * self-harm, or empty once cleaned.
 * @param {*} name What the visitor typed.
 * @return {string}
 */
export function shareableName(name) {
  const raw = String(name ?? "");
  if (abusive(raw) || inDistress(raw)) return GENERIC;
  const text = raw.normalize("NFKC")
    .replace(/https?:\/\/\S*|www\.\S*/gi, " ")
    .replace(/\b[A-Z]{2,5}-\d{2,}\b/g, " ")            // never a reference code
    .replace(/[^\p{L}\p{N} '&.,!?£+-]/gu, " ")
    .replace(/\s+/g, " ").trim().slice(0, 40).trim();
  if (!/[\p{L}\p{N}]/u.test(text) || abusive(text)) return GENERIC;
  return text;
}

/**
 * The three colleagues who react when a product is made: Mr Toad wants to advertise it, Mr Scrooge asks the margin,
 * Mrs Hudson asks what to tell customers. Plans as walk-in.mjs's `fallout` takes them; `person` builds a person.
 * @param {object} made The create_product answer.
 * @param {object} rec The product record (cost, price).
 * @param {(id: string) => object} person Builds a staff person by id (S-02, S-06, S-10).
 */
export function reactionPlans(made, rec, person) {
  const item = shareableName(made.name), price = Number(made.price);
  const cost = Number(rec?.unit_cost) || 0, margin = Math.round((price - cost) * 100) / 100, pct = price > 0 ? Math.round(((price - cost) / price) * 100) : 0;
  const vars = { item, price: price.toFixed(2), margin: margin.toFixed(2), pct: String(pct), cost: cost.toFixed(2) };
  const chat = (id, lines) => ({ person: person(id), channel: "chat", text: "", deliver: "staff", to: "S-01", event: "new_product", vars, facts: { lines } });
  return [
    chat("S-10", [`The new starter has put ${item} on sale at £${vars.price}. You want to advertise it at once.`]),
    chat("S-02", [`The new starter has put ${item} on sale at £${vars.price}. It costs about £${vars.cost} to make, so the margin is £${vars.margin} a time, ${vars.pct} per cent. You want to know the margin and who approved it.`]),
    chat("S-06", [`The new starter has put ${item} on sale at £${vars.price}. Customers will ask about it and you want to know what to tell them.`]),
  ];
}

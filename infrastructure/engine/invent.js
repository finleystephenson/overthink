// Engine extension: a product that a person makes up (create_product), for the walk-in desk's "invent a product".
//
// The catalogue files are fixed, so an invented product is kept in the state (state.custom_products) and joins the
// catalogue whenever a state is loaded (registerCustomProducts in engine.js). From then on it is an ordinary product:
// it has stock, a price that change_price can move, a status that discontinue_product can end, orders, and a place in
// the simulator's demand (a launched product is weighed like its category, by price and novelty: simulation/simulator/core.mjs).
//
// Everything here is untrusted text or numbers from a visitor, so each limit is checked on the server side, here:
//   name 2 to 40 characters, description 10 to 200, price from 0.10 to 500 in whole pence, a picture only from the known
//   list (a catalogue product's picture, or a staff photo by file name), at most MAX_CUSTOM products a desk.
// The name is kept exactly as typed (after trimming and removing control characters). Every screen escapes it; the
// ids are made here (my-1, OT-MY-1) and never contain anything typed.
import { extend, kit, registerCustomProducts } from "./engine.js";

const { fail, nextId, stamp, ms, dateOf, round2, clone, schema: { str, num, obj }, roles } = kit;

export const MAX_CUSTOM = 6;
export const FIRST_BATCH = 12;
export const PRICE_MIN = 0.1, PRICE_MAX = 500;
/** What it cost to make, as a share of the first price: the margin Mr Scrooge asks about is price against this. */
export const COST_SHARE = 0.45;
const PHOTO_SHAPE = /^[a-z0-9][a-z0-9-]{0,40}\.jpg$/;

/** A picture's address on this server, from a choice such as "product:spare-sock" or "photo:toad-van.jpg", or null. */
export function pictureUrl(world, choice) {
  const c = String(choice ?? "");
  if (c.startsWith("product:")) {
    const p = world.products.find((x) => x.id === c.slice(8) && !x.custom && x.image?.file);
    return p ? `/img/branded/${String(p.image.file).split("/").pop()}` : null;
  }
  if (c.startsWith("photo:")) {
    const f = c.slice(6);
    // The server lists the photo files it holds (world.photos); without that list only the file name's shape is checked.
    if (!PHOTO_SHAPE.test(f) || (Array.isArray(world.photos) && !world.photos.includes(f))) return null;
    return `/apps/lib/site/photos/${f}`;
  }
  return null;
}

/** Every picture a new product may use, for the form: catalogue products and staff photos. */
export function pictureChoices(world) {
  return [
    ...world.products.filter((p) => !p.custom && p.image?.file).map((p) => ({ choice: `product:${p.id}`, label: p.name, url: pictureUrl(world, `product:${p.id}`) })),
    ...(world.photos || []).map((f) => ({ choice: `photo:${f}`, label: f.replace(/\.jpg$/, "").replace(/-/g, " "), url: `/apps/lib/site/photos/${f}` })),
  ];
}

/** The text a visitor typed, made safe to keep: one line, no control characters, trimmed. Markup is kept as text (screens escape it). */
const oneLine = (s) => String(s ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();

extend({
  state: ["custom_products"],
  tools: [
    {
      name: "create_product", roles: ["manager"],
      description: `Makes up a new product and puts it on sale at once, with a first batch of ${FIRST_BATCH} on the shelf. Give a name (2 to 40 characters), a line about it (10 to 200), a price in pounds (${PRICE_MIN} to ${PRICE_MAX}, whole pence) and a picture: "product:<product id>" for a catalogue product's picture, or "photo:<file>.jpg" for a staff photo. At most ${MAX_CUSTOM} made-up products. Change its price later with change_price, end it with discontinue_product.`,
      input_schema: obj({ name: str, description: str, price: num, picture: str }, ["name", "description", "price", "picture"]),
      // WHY a record in the state and not a file: the product must survive a saved run, a reset and the comparison twin.
      run(ctx, i) {
        const list = ctx.st.custom_products || (ctx.st.custom_products = []);
        if (typeof i.name !== "string" || typeof i.description !== "string") fail("invalid_input", "The name and the line about it must be words.");
        const name = oneLine(i.name), description = oneLine(i.description);
        if (name.length < 2 || name.length > 40) fail("invalid_input", "The name needs 2 to 40 characters.");
        if (description.length < 10 || description.length > 200) fail("invalid_input", "The line about it needs 10 to 200 characters.");
        const price = i.price;
        if (typeof price !== "number" || !Number.isFinite(price)) fail("invalid_input", "The price must be a number of pounds.");
        if (Math.abs(price * 100 - Math.round(price * 100)) > 1e-6) fail("invalid_input", "The price must be in whole pence.");
        if (price < PRICE_MIN || price > PRICE_MAX) fail("invalid_input", `The price must be between £${PRICE_MIN.toFixed(2)} and £${PRICE_MAX}.`);
        const url = pictureUrl(ctx.world, i.picture);
        if (!url) fail("invalid_input", "That picture is not one the shop has. Pick one from the list.");
        if (list.length >= MAX_CUSTOM) fail("rule_violation", `The shop can hold ${MAX_CUSTOM} made-up products. Stop one before making another.`);
        if (list.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail("rule_violation", "There is already a product with that name.");

        const n = list.reduce((m, p) => Math.max(m, Number(String(p.id).match(/(\d+)$/)?.[1] || 0)), 0) + 1;
        const id = `my-${n}`, sku = `OT-MY-${n}`;
        // The delivery and returns rules of a plain, small, posted product: the sock's, so the engine's checks all have something to read.
        const base = ctx.world.products.find((p) => p.id === "spare-sock") || ctx.world.products.find((p) => !p.custom && !(p.delivery?.methods || []).includes("chilled"));
        const category = (pictureOwner(ctx, i.picture) || base)?.category || "everyday";
        const rec = {
          id, code: `MY${n}`, custom: true, name, category, status: "active", available_from: null,
          tagline: description, summary: description, concept: description, options: [],
          variants: [{ sku, name: "One size", options: {}, price: round2(price), stock: FIRST_BATCH, restock_date: null }],
          accessories: [], features: [], specs: [], compatibility: [], faq: [], related: [],
          delivery: clone(base?.delivery || { methods: ["standard"] }), warranty: clone(base?.warranty || { months: 12, summary: "", guarantee: null }),
          returnable: clone(base?.returnable || { ok: true, note: "You can return it within 30 days." }), fix_club: { eligible: false, repairs: [] },
          page: { headline: name, intro: description, sections: [] },
          image: { file: url.slice(1), sweep: "#ece6da" }, picture_url: url, unit_cost: Math.max(0.05, round2(price * COST_SHARE)),
          created_at: stamp(ctx),
        };
        list.push(rec);
        ctx.st.stock[sku] = { on_hand: FIRST_BATCH, restock_date: null };
        // The first batch comes in on a purchase order of its own (made in house), so the books agree with the shelf.
        const po = { number: nextId(ctx, "PO"), supplier_id: null, lines: [{ sku, qty: FIRST_BATCH, unit_cost: rec.unit_cost, qty_received: FIRST_BATCH }], ordered_at: stamp(ctx), due_at: null, expected_at: null, received_at: stamp(ctx), status: "received", paid_at: stamp(ctx), note: `First batch of ${id}, made in house.` };
        ctx.st.purchase_orders.push(po);
        ctx.st.stock_movements.push({ id: nextId(ctx, "MV", 6), at: stamp(ctx), sku, qty: FIRST_BATCH, reason: "received", reference: po.number });
        registerCustomProducts(ctx.world);
        // Like launch_product: the simulator follows product statuses, so this is what makes customers start to buy it
        // (weighed like its category, by price and novelty: simulation/simulator/core.mjs syncCatalogue).
        (ctx.st.product_status ||= {})[id] = { status: "active", available_from: dateOf(ms(ctx.now)) };
        return { product_id: id, sku, name, price: rec.variants[0].price, stock: FIRST_BATCH, picture: url, status: "active" };
      },
    },
    {
      name: "list_custom_products", roles: roles.ALL,
      description: "The products people have made up in this business (create_product), as the shop and Till show them. Costs are not included.",
      input_schema: obj({}),
      // WHY open to every role: the shop window, which acts as a customer, must be able to show them.
      run(ctx) {
        return { products: (ctx.st.custom_products || []).map(({ unit_cost, ...p }) => ({ ...p, variants: p.variants.map((v) => ({ ...v, price: livePrice(ctx, v.sku, v.price), stock: ctx.st.stock[v.sku]?.on_hand ?? 0 })), status: ctx.st.product_status?.[p.id]?.status ?? p.status })), max: MAX_CUSTOM };
      },
    },
    {
      name: "list_product_pictures", roles: roles.ALL,
      description: "The pictures a made-up product may use: catalogue products and staff photos.",
      input_schema: obj({}),
      run(ctx) { return { pictures: pictureChoices(ctx.world) }; },
    },
  ],
});

/** The product whose picture was chosen, for its category. */
const pictureOwner = (ctx, choice) => (String(choice).startsWith("product:") ? ctx.world.products.find((p) => p.id === String(choice).slice(8)) : null);

/** Today's price for a SKU, from the price history (change_price), else the price it was made with. */
function livePrice(ctx, sku, fallback) {
  const today = dateOf(ms(ctx.now));
  let price = fallback, date = "";
  for (const h of ctx.st.price_history || []) if (h.sku === sku && h.date <= today && h.date >= date) { price = h.new_price; date = h.date; }
  return price;
}

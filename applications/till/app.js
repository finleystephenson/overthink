// Till: the shop's admin, in the look of the site's Till page (lib/site: kit.js, bo.js, bo.css) but on live data.
// Every figure is read through the business's tools (lib/shop-data.js) and every button is a real tool call, so an
// outside AI changing a price or cancelling an order shows here within seconds.
// Address bar: #v=orders&id=ORD-17210 (an order opens in the drawer), #v=products, #v=payments, #v=deliveries.
import { createData } from "../lib/shop-data.js";
import { world, syncClock, keepLive, field, wireForm, said, call } from "../lib/site-kit/live.js";
import { createPeople } from "../lib/site-kit/people.js";
// Any name or picture marked data-person opens the small contact card (one shared piece: lib/site-kit/people.js).
createPeople(world).cards(document);

const OT = window.OT, BO = window.BO, esc = OT.esc;
const D = createData(world);

const S = {
  now: null,
  sales: null,          // salesByDay answer
  list: [],             // full order records from the last week, newest first
  page: { filter: "all", q: "", asked: "", rows: [], total: 0, error: null },
  names: new Map(),     // order number -> customer name, from the Orders list
  owed: null, camp: null, ways: null,
  said: null,           // { id, text, tone }: feedback kept beside the buttons after the drawer redraws
};

const num = (n) => String(n).replace(/\D/g, "");                          // "ORD-17303" -> "17303"
const orderName = (n) => `Order ${num(n)}`;
const money2 = (n) => BO.money2(Number(n) || 0);
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;

// Order states in plain words.
const STATUS = {
  placed: "Waiting for payment", paid: "To pack", packed: "Packed", part_dispatched: "Partly sent", dispatched: "On its way",
  delivered: "Delivered", cancelled: "Cancelled", payment_failed: "Payment failed", declined: "Payment failed",
};
const statusPill = (s) => BO.pill(STATUS[s] || BO.cap(s), /deliver/.test(s) ? "ok" : /cancel|fail|declin|lost/.test(s) ? "bad" : /dispatch|packed/.test(s) ? "acc" : "warn");
const PAY = { paid: "Paid", refunded: "Refunded", part_refunded: "Partly refunded", declined: "Declined", due: "Pay later, owed", overdue: "Pay later, overdue", settled: "Pay later, paid", nothing_due: "Nothing owed" };
const SHIP = { pending: "Waiting to be packed", packed: "Packed", in_transit: "On its way", dispatched: "On its way", delayed: "Held up", delivered: "Delivered", lost: "Lost", cancelled: "Cancelled" };
const PRODUCT_STATUS = { active: "On sale", coming_soon: "Coming soon", discontinued: "Stopped", prepared: "Not launched" };
const FILTERS = [["all", "All orders"], ["paid", "To pack"], ["placed", "Waiting for payment"], ["dispatched", "On its way"], ["delivered", "Delivered"], ["cancelled", "Cancelled"], ["payment_failed", "Payment failed"]];

/** A picture for a stock code, from the catalogue; a plain tile when there is none. */
function picOfSku(sku) {
  const hit = D.sku.get(sku);
  const src = hit && (hit.item.picture || hit.product.picture);
  return src ? `<img src="${esc(src)}" alt="" loading="lazy" data-ph>` : '<span class="ph"></span>';
}

// ------------------------------------------------------------------ loading

async function load() {
  S.now = await syncClock();
  D.now = S.now;
  await D.loadTools();
  await Promise.all([D.loadCatalogue(), D.loadPriceChanges(), loadWeek(), loadPage()]);
}

/** The last week's full orders (for the overview and deliveries) and 30 days of sales for the chart. */
async function loadWeek() {
  const r = await D.loadIndex();
  if (!r.ok) { S.list = []; return; }
  const [list, sales] = await Promise.all([D.loadOrders(), D.salesByDay(30)]);
  S.list = list;
  S.sales = sales;
}

/** One page of every order in the shop for the Orders view; `more` adds the next page below. */
async function loadPage({ more = false } = {}) {
  const P = S.page;
  const q = { offset: more ? P.rows.length : 0, ...(P.filter !== "all" ? { status: P.filter } : {}), ...(P.q.trim() ? { search: P.q.trim() } : {}) };
  const r = await D.allOrders(q);
  P.asked = P.q;
  if (!r.ok) { P.error = r.error; return; }
  P.error = null;
  P.total = r.data.total;
  for (const o of r.data.orders) if (o.customer_name) S.names.set(o.number, o.customer_name);
  P.rows = more ? [...P.rows, ...r.data.orders.filter((o) => !P.rows.some((x) => x.number === o.number))] : r.data.orders;
}

async function loadMoney() {
  const [camp, ways, owed] = await Promise.all([
    D.can("list_campaigns") ? D.read("list_campaigns") : null,
    D.read("payment_methods"),
    D.can("list_pay_later") ? D.read("list_pay_later") : null,
  ]);
  S.camp = camp; S.ways = ways; S.owed = owed;
}

// ------------------------------------------------------------------ overview

function lastDay() {
  if (!S.sales?.ok) return null;
  const since = Date.parse(S.now) - 864e5;
  const entries = S.sales.entries.filter((e) => Date.parse(e.at) > since);
  const numbers = new Set(entries.filter((e) => e.type === "sale").map((e) => e.reference));
  const taken = entries.reduce((n, e) => n + e.amount, 0);
  const items = [...numbers].map((n) => D.orders.get(n)).filter(Boolean).reduce((n, o) => n + o.items.reduce((m, l) => m + l.qty, 0), 0);
  return { taken, orders: numbers.size, items };
}

function home() {
  const d = lastDay();
  if (!d) return '<p class="empty">The shop figures could not be read. Try again in a moment.</p>';
  const rows = S.sales.days.map((x) => [OT.day(x.date), x.orders]);
  return `<div class="kpis">
      <div class="kpi"><small>Taken in the last day</small><b>${money2(d.taken)}</b><em>${plural(d.orders, "order")}</em></div>
      <div class="kpi"><small>Things sold</small><b>${d.items.toLocaleString("en-GB")}</b><em>in the last day</em></div>
      <div class="kpi"><small>Average order</small><b>${money2(d.orders ? d.taken / d.orders : 0)}</b><em>delivery included</em></div>
      <div class="kpi"><small>To pack</small><b>${toPack()}</b><em>orders this week</em></div></div>
    <div class="grid2"><div class="card"><h2>Orders each day <small>the last 30 days</small></h2>${BO.bars(rows, { every: 7, label: "Orders each day" })}</div>
    <div class="card"><h2>Latest orders <button class="btn" data-view="orders">Every order</button></h2>${S.list.slice(0, 6).map((o) => `<button class="line" style="width:100%;text-align:left" data-order="${esc(o.number)}">${picOfSku(o.items[0]?.sku)}<span><b>${esc(S.names.get(o.number) || orderName(o.number))}</b><span>${esc(OT.itemName(o.items[0]?.name || ""))}${o.items.length > 1 ? ` and ${o.items.length - 1} more` : ""} · ${OT.rel(o.placed_at)}</span></span><span>${money2(o.totals.total)}</span></button>`).join("") || '<p class="mut">No orders this week.</p>'}</div></div>`;
}

// ------------------------------------------------------------------ orders

function ordersView() {
  const P = S.page;
  const chips = FILTERS.map(([id, label]) => `<button class="${P.filter === id ? "on" : ""}" data-filter="${id}">${label}</button>`).join("");
  if (P.error) return `<div class="chips">${chips}</div><p class="empty">${esc(P.error.message)}</p>`;
  const rows = P.rows.map((o) => `<tr class="row" data-order="${esc(o.number)}"><td class="nm">${esc(orderName(o.number))}</td><td>${esc(o.customer_name || "A customer")}</td>
    <td class="hide-s">${esc(o.items.map((l) => OT.plain(l)).join(", "))}</td><td class="hide-s mut">${OT.rel(o.placed_at)}</td><td>${statusPill(o.status)}</td><td class="r">${money2(o.total)}</td></tr>`).join("");
  return `<div class="chips">${chips}</div>
    <div class="card" style="padding:4px 8px"><table class="tbl"><thead><tr><th>Order</th><th>Customer</th><th class="hide-s">Items</th><th class="hide-s">Placed</th><th>Status</th><th class="r">Total</th></tr></thead><tbody>
    ${rows || '<tr><td colspan="6" class="empty">No orders match.</td></tr>'}</tbody></table></div>
    ${P.rows.length < P.total ? `<div class="more"><button class="btn" data-more>Show more (${(P.total - P.rows.length).toLocaleString("en-GB")} left)</button></div>` : ""}`;
}

/** Typing in the search box asks the shop (list_all_orders search) a moment after the last key. */
let searchTimer = null;
function searchSoon(q) {
  if (q === S.page.asked) return;
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => { S.page.q = q; await loadPage(); if (BO.state.v === "orders") BO.redraw(); }, 350);
}

async function openOrder(number) {
  const r = await D.order(number);
  if (!r.ok) { BO.open("That order did not open", "", `<p class="mut">${esc(r.error.message)}</p>`); return; }
  const o = r.data;
  const c = D.can("get_customer") ? await D.customer(o.customer_id) : null;
  const cust = c?.ok ? c.data : null;
  const refundable = Math.round((o.totals.total - (o.payment.refunded || 0)) * 100) / 100;
  const track = o.history.map((h) => `<li><b>${esc(OT.plain(String(h.event).replace(/\s*\(SHP-[\d-]+\)/g, "")))}</b><span>${OT.long(h.at)}</span></li>`).reverse().join("");
  const fb = S.said?.id === number ? S.said : null;
  BO.open(esc(orderName(o.number)), `${esc(cust?.name || "A customer")} · ${OT.day(o.placed_at)}`,
    `${statusPill(o.status)}<h3>Items</h3>${o.items.map((l) => `<div class="line">${picOfSku(l.sku)}<span><b>${esc(l.name.split(", ")[0])}</b><span>${esc(l.name.split(", ").slice(1).join(", "))} · ${l.qty} × ${money2(l.unit_price)}</span></span><span>${money2(l.qty * l.unit_price)}</span></div>`).join("")}
    <div class="sum"><div><span>Items</span><span>${money2(o.totals.items)}</span></div><div><span>Delivery</span><span>${money2(o.totals.delivery)}</span></div>${o.totals.discount ? `<div><span>Discount</span><span>−${money2(o.totals.discount)}</span></div>` : ""}<div><span>Total</span><span>${money2(o.totals.total)}</span></div></div>
    <h3>Do something</h3>${orderActions(o, refundable)}${said(fb?.text, fb?.tone)}<div id="act-form"></div>
    <h3>Delivery</h3>${(o.shipments || []).length ? o.shipments.map((s) => `<p style="margin:0 0 6px">${esc(SHIP[s.status] || BO.cap(s.status))}${s.carrier && s.dispatched_at ? ` with ${esc(s.carrier)}` : ""}<span class="mut"> · ${s.delivered_at ? `arrived ${OT.day(s.delivered_at)}` : s.eta ? `due ${OT.day(s.eta)}` : "not sent yet"}</span></p>`).join("") : '<p class="mut">No parcels.</p>'}
    <h3>Details</h3><dl class="kv"><dt>Payment</dt><dd>${esc(PAY[o.payment.status] || BO.cap(o.payment.status))}${o.payment.method ? `<div class="mut">${esc(o.payment.method)}</div>` : ""}${o.payment.refunded ? `<div class="mut">${money2(o.payment.refunded)} given back</div>` : ""}</dd>
    <dt>Service</dt><dd>${esc(BO.cap(o.delivery.method))}</dd><dt>Customer</dt><dd>${esc(cust?.name || "")}<div class="mut">${esc(cust?.email || "")}</div></dd>
    <dt>Address</dt><dd>${esc(o.delivery.address.line1)}, ${esc(o.delivery.address.town)} ${esc(o.delivery.address.postcode)}</dd></dl>
    <h3>What happened</h3><ul class="track">${track}</ul>`);
  wireOrderActions(o, refundable);
}

/** The buttons for this order. The business still has the last word: a refusal is shown beside the buttons. */
function orderActions(o, refundable) {
  const acts = [];
  const before = ["placed", "paid"].includes(o.status);
  if (D.can("advance_order")) {
    const next = { placed: "packed", paid: "packed", packed: "dispatched", part_dispatched: "dispatched", dispatched: "delivered" }[o.status];
    if (next) acts.push(["advance", `Mark as ${next === "dispatched" ? "sent" : next}`, next, "pri"]);
  }
  if (D.can("settle_pay_later") && ["due", "overdue"].includes(o.payment.status)) acts.push(["settle", "Mark the pay-later as paid"]);
  if (D.can("update_order") && before) acts.push(["address", "Change the address"]);
  if (D.can("issue_refund") && refundable > 0 && o.payment.status !== "declined") acts.push(["refund", "Give money back"]);
  if (D.can("cancel_order") && before) acts.push(["cancel", "Cancel the order", "", "danger"]);
  if (!acts.length) return `<p class="mut">${o.status === "cancelled" ? "This order is closed." : "Nothing to do here."}</p>`;
  return `<div class="acts">${acts.map(([id, label, to, cls]) => `<button class="btn sm ${cls || ""}" data-act="${id}" ${to ? `data-to="${to}"` : ""}>${esc(label)}</button>`).join("")}</div>`;
}

function wireOrderActions(o, refundable) {
  const slot = document.getElementById("act-form");
  const name = orderName(o.number);
  // After an action: reopen the order (fresh), keep the words, and reload the lists behind it.
  const done = async (r, text) => {
    S.said = { id: o.number, text: r.ok ? text : r.error.message, tone: r.ok ? "ok" : "bad" };
    await openOrder(o.number);
    if (r.ok) refresh();
  };
  const form = (fields, submit, label) => {
    slot.innerHTML = `<form class="act">${fields}<div class="go"><button class="btn sm pri" type="submit">${esc(label)}</button><button class="btn sm" type="button" data-cancel>Not now</button></div></form>`;
    wireForm(slot, submit);
  };
  document.querySelectorAll("#drawer [data-act]").forEach((b) => b.addEventListener("click", () => {
    const act = b.dataset.act;
    if (act === "cancel") form(field("Why", "reason", "Asked for by the customer", "required"),
      async (f) => done(await call("cancel_order", { order_number: o.number, reason: f.get("reason") }), `${name} is cancelled and the money is on its way back.`), "Cancel it");
    if (act === "address") {
      const a = o.delivery.address;
      form(field("Street", "line1", a.line1, "required") + `<div class="row2">${field("Town", "town", a.town, "required")}${field("Postcode", "postcode", a.postcode, "required")}</div>`,
        async (f) => done(await call("update_order", { order_number: o.number, address: { line1: f.get("line1"), town: f.get("town"), postcode: f.get("postcode") } }), "The parcel will go to the new address."), "Save the address");
    }
    if (act === "refund") form(field(`How much (up to ${money2(refundable)})`, "amount", refundable, `type="number" step="0.01" min="0.01" max="${refundable}" required`) + field("Why", "reason", "", 'required placeholder="What went wrong"'),
      async (f) => done(await call("issue_refund", { order_number: o.number, amount: Number(f.get("amount")), reason: f.get("reason") }), `${money2(Number(f.get("amount")))} is going back to the customer.`), "Give it back");
    if (act === "advance") { b.disabled = true; (async () => done(await call("advance_order", { order_number: o.number, to: b.dataset.to }), `${name} is ${b.textContent.replace(/^Mark as /, "").toLowerCase()}.`))(); }
    if (act === "settle") { b.disabled = true; (async () => done(await call("settle_pay_later", { order_number: o.number }), "Marked as paid."))(); }
  }));
}

// ------------------------------------------------------------------ products

const priceOf = (items) => { const ps = items.map((v) => v.price).filter((x) => typeof x === "number"); return ps.length ? Math.min(...ps) : 0; };
const stockOf = (p) => p.variants.reduce((s, v) => s + (v.stock || 0), 0);

function productsView(q) {
  const list = D.products.filter((p) => BO.match(q, `${p.name} ${p.tagline} ${p.category}`));
  if (!list.length) return '<p class="empty">No products match.</p>';
  return `<div class="prods">${list.map((p) => {
    const s = stockOf(p), from = p.variants.length > 1 ? "From " : "";
    const pill = p.status !== "active" ? BO.pill(PRODUCT_STATUS[p.status] || BO.cap(p.status), "warn") : p.madeToOrder ? BO.pill("Made to order", "ok") : BO.pill(s ? `${s} in stock` : "Out of stock", s > 10 ? "ok" : s ? "warn" : "bad");
    return `<button class="prod${p.status !== "active" ? " off" : ""}" data-product="${esc(p.id)}"><img src="${esc(p.picture)}" alt="" loading="lazy" data-ph><div><b>${esc(p.name)}</b><span>${esc(p.tagline)}</span><div class="st"><span>${from}${money2(priceOf(p.variants))}</span>${pill}</div></div></button>`;
  }).join("")}</div>`;
}

async function openProduct(id, fb) {
  const r = await D.reloadProduct(id);
  if (!r.ok) { BO.open("That product did not open", "", `<p class="mut">${esc(r.error?.message || "")}</p>`); return; }
  const p = r.product;
  const canPrice = D.can("change_price");
  const row = (v) => `<div class="vrow" data-sku="${esc(v.sku)}">${v.picture ? `<img src="${esc(v.picture)}" alt="" data-ph>` : '<span class="ph"></span>'}<span><b>${esc(v.name)}</b><small>${p.madeToOrder ? "made for each order" : v.stock === 0 ? `shelf empty${v.restock_date ? `, back ${OT.day(v.restock_date)}` : ""}` : `${(v.stock ?? 0).toLocaleString("en-GB")} on the shelf`}</small></span><span class="num">${money2(v.price || 0)}</span>${canPrice ? `<button class="btn sm" data-price="${esc(v.sku)}">Change</button>` : "<span></span>"}</div>`;
  const history = D.changesTo(p);
  const life = p.status === "active" ? (D.can("discontinue_product") ? '<button class="btn sm danger" data-life="stop">Stop selling it</button>' : "") : (D.can("launch_product") ? '<button class="btn sm pri" data-life="launch">Put it on sale</button>' : "");
  BO.open(esc(p.name), `${esc(BO.cap(p.category))} · ${esc(PRODUCT_STATUS[p.status] || BO.cap(p.status))}`,
    `<img class="hero2" src="${esc(p.picture)}" alt="" data-ph><p style="margin:0 0 8px">${esc(p.tagline)}</p>
    <h3>${p.variants.length > 1 ? "Versions and prices" : "Price"}</h3>${p.variants.map(row).join("")}
    ${said(fb?.text, fb?.tone)}<div id="price-form"></div>
    ${p.accessories.length ? `<h3>Goes with it</h3>${p.accessories.map(row).join("")}` : ""}
    <h3>Price changes</h3>${history.length ? history.slice(0, 8).map((c) => `<div class="line" style="grid-template-columns:70px minmax(0,1fr)"><span>${OT.day(c.date)}</span><span><b>${money2(c.old_price)} to ${money2(c.new_price)}</b>${esc(OT.plain(c.reason || ""))}</span></div>`).join("") : '<p class="mut">The price has never changed.</p>'}
    <h3>On sale or not</h3><p class="mut" style="margin:0 0 8px">${p.status === "active" ? "On sale now." : p.status === "coming_soon" ? `Goes on sale ${OT.day(p.available_from)}.` : p.status === "discontinued" ? "No longer sold." : "Not on sale yet."}</p>${life ? `<div class="acts">${life}</div>` : ""}<div id="life-form"></div>`);
  wireProduct(p);
}

function wireProduct(p) {
  const slot = document.getElementById("price-form");
  const life = document.getElementById("life-form");
  const reopen = async (text) => { await openProduct(p.id, { text, tone: "ok" }); refresh(); };
  document.querySelectorAll("#drawer [data-price]").forEach((b) => b.addEventListener("click", () => {
    const item = [...p.variants, ...p.accessories].find((v) => v.sku === b.dataset.price);
    document.querySelector(`#drawer [data-sku="${CSS.escape(item.sku)}"]`).after(slot);
    slot.innerHTML = `<form class="act">${field(`New price for ${item.name}`, "price", item.price, 'type="number" step="0.01" min="0.01" required')}${field("Why", "reason", "", 'required placeholder="For the price history"')}<div class="go"><button class="btn sm pri" type="submit">Change the price</button><button class="btn sm" type="button" data-cancel>Not now</button></div></form>`;
    wireForm(slot, async (f) => {
      const r = await call("change_price", { sku: item.sku, new_price: Number(f.get("price")), reason: f.get("reason") });
      if (!r.ok) { slot.insertAdjacentHTML("beforeend", said(r.error.message, "bad")); return; }
      D.noteActivity([{ tool: "change_price", ok: true, result: r.data }]);
      await reopen(`${item.name} is ${money2(r.data.new_price)} from ${OT.day(r.data.date)}.`);
    });
  }));
  document.querySelector("#drawer [data-life=stop]")?.addEventListener("click", () => {
    life.innerHTML = `<form class="act"><fieldset class="radios"><legend>What happens to the shelf</legend><label><input type="radio" name="stock" value="sell_through" checked> Sell what is left</label><label><input type="radio" name="stock" value="write_off"> Write it off now</label></fieldset>${field("Why", "reason", "", 'placeholder="A sentence for the record"')}<div class="go"><button class="btn sm danger" type="submit">Stop selling ${esc(p.name)}</button><button class="btn sm" type="button" data-cancel>Not now</button></div></form>`;
    wireForm(life, async (f) => {
      const r = await call("discontinue_product", { product_id: p.id, stock: f.get("stock"), reason: f.get("reason") || "" });
      if (!r.ok) { life.insertAdjacentHTML("beforeend", said(r.error.message, "bad")); return; }
      await reopen(`${p.name} is no longer sold.`);
    });
  });
  document.querySelector("#drawer [data-life=launch]")?.addEventListener("click", () => {
    const today = S.now.slice(0, 10);
    life.innerHTML = `<form class="act">${field("From", "from", today, `type="date" min="${today}" required`)}<div class="go"><button class="btn sm pri" type="submit">Put it on sale</button><button class="btn sm" type="button" data-cancel>Not now</button></div></form>`;
    wireForm(life, async (f) => {
      const r = await call("launch_product", { product_id: p.id, from: f.get("from") });
      if (!r.ok) { life.insertAdjacentHTML("beforeend", said(r.error.message, "bad")); return; }
      await reopen(r.data.status === "active" ? `${p.name} is on sale.` : `${p.name} goes on sale ${OT.day(r.data.available_from)}.`);
    });
  });
}

/**
 * "New product" (built, but not offered: the owner decided against it on 17 Dec 2026): make one up and put it on sale. The words and the price are checked again by the business itself
 * (create_product); the picture is chosen from the shop's own list, never typed.
 */
async function openNewProduct() {
  const made = D.products.filter((p) => p.custom).length;
  const pics = await D.read("list_product_pictures");
  const list = pics.ok ? pics.data.pictures : [];
  BO.open("New product", "Name it, say what it is, price it, pick a picture",
    `<div id="np-slot"><form class="act">${field("Name", "name", "", 'required minlength="2" maxlength="40" placeholder="What is it called?" autocomplete="off"')}
    ${field("One line about it", "description", "", 'required minlength="10" maxlength="200" placeholder="What is it, and who is it for?" autocomplete="off"')}
    ${field("Price in pounds", "price", "", 'type="number" inputmode="decimal" step="0.01" min="0.1" max="500" required')}
    <fieldset class="radios"><legend>Picture</legend><div class="pickpics">${list.map((x, i) => `<label class="pickpic"><input type="radio" name="picture" value="${esc(x.choice)}" ${i === 0 ? "checked" : ""}><img src="${esc(x.url)}" alt="${esc(x.label)}" title="${esc(x.label)}" loading="lazy" data-ph></label>`).join("")}</div></fieldset>
    <div class="go"><button class="btn sm pri" type="submit">Put it on sale</button><button class="btn sm" type="button" data-cancel>Not now</button></div></form></div>
    ${made ? `<p class="mut">${made} made up so far.</p>` : ""}`);
  const slot = document.getElementById("np-slot");
  wireForm(slot, async (f) => {
    const r = await call("create_product", { name: f.get("name"), description: f.get("description"), price: Number(f.get("price")), picture: f.get("picture") });
    if (!r.ok) { slot.insertAdjacentHTML("beforeend", said(r.error.message, "bad")); return; }
    D.noteActivity([{ tool: "create_product", ok: true, result: r.data }]);
    await D.reloadProduct(r.data.product_id);
    await openProduct(r.data.product_id, { text: `${r.data.name} is on sale, with ${r.data.stock} on the shelf.`, tone: "ok" });
    refresh();
  });
}

/** "Change every price": every active price moved by one percent, one change_price each. */
function openBulk() {
  BO.open("Change every price", "Then move time on to see what it does",
    `<div id="bulk-slot"><form class="act"><div class="pct">${[-10, -5, 5, 10].map((n) => `<button type="button" data-pct="${n}">${n > 0 ? "+" : "−"}${Math.abs(n)}%</button>`).join("")}</div>
    ${field("Percent", "pct", 10, 'type="number" step="1" min="-90" max="200" required')}${field("Why", "reason", "", 'required placeholder="Why, in a few words"')}
    <div class="go"><button class="btn sm pri" type="submit">Change prices</button></div></form></div><p class="said" id="bulk-say" role="status"></p>`);
  const slot = document.getElementById("bulk-slot");
  slot.querySelectorAll("[data-pct]").forEach((b) => b.addEventListener("click", () => { slot.querySelector("[name=pct]").value = b.dataset.pct; }));
  wireForm(slot, async (fd) => {
    const pct = Number(fd.get("pct"));
    const say = (t, tone = "") => { const el = document.getElementById("bulk-say"); if (el) { el.className = `said ${tone}`; el.textContent = t; } };
    if (!pct) { say("Pick a percent first."); return; }
    const items = D.products.filter((p) => p.status === "active").flatMap((p) => [...p.variants, ...p.accessories]);
    let done = 0, failed = null;
    for (const v of items) {
      const to = Math.max(0.5, Math.round(v.price * (1 + pct / 100) * 100) / 100);
      const r = await call("change_price", { sku: v.sku, new_price: to, reason: fd.get("reason") });
      if (r.ok) { done++; D.noteActivity([{ tool: "change_price", ok: true, result: r.data }]); } else failed = r.error.message;
      say(`Changed ${done} of ${items.length} prices…`);
    }
    await Promise.all([D.loadCatalogue(), D.loadPriceChanges()]);
    say(failed && !done ? failed : `Every price is ${pct > 0 ? "up" : "down"} ${Math.abs(pct)}%. Move time on to see what it does.`, failed && !done ? "bad" : "ok");
    if (BO.state.v === "products") BO.redraw();
  });
}

// ------------------------------------------------------------------ discounts and payments

function paymentsView() {
  if (!S.camp && !S.ways && !S.owed) return '<p class="empty">Reading the payments…</p>';
  const codes = S.camp?.ok ? S.camp.data.campaigns.filter((c) => c.code).sort((a, b) => b.start.localeCompare(a.start)) : [];
  const today = S.now.slice(0, 10);
  const state = (c) => (c.start > today ? `Starts ${OT.day(c.start)}` : c.end < today ? "Ended" : "Running");
  const owed = S.owed?.ok ? S.owed.data : null;
  return `<div class="card"><h2>Owed on pay later <small>${owed?.total ? `${money2(owed.owed_total)} on ${plural(owed.total, "order")}` : ""}</small></h2>
    ${owed?.orders.length ? `<table class="tbl"><thead><tr><th>Order</th><th>Customer</th><th>Due</th><th class="r">Owed</th><th></th></tr></thead><tbody>${owed.orders.map((o) => `<tr><td class="nm">${esc(orderName(o.order_number))}</td><td>${esc(o.customer_name || "")}</td><td>${OT.day(o.due_date)}${o.days_overdue ? ` ${BO.pill(`${plural(o.days_overdue, "day")} late`, "bad")}` : ""}</td><td class="r">${money2(o.amount_owed ?? o.owed ?? 0)}</td><td class="r">${D.can("settle_pay_later") ? `<button class="btn sm" data-settle="${esc(o.order_number)}">Mark as paid</button>` : ""}</td></tr>`).join("")}</tbody></table>` : '<p class="mut">Nobody owes anything on pay later.</p>'}</div>
    <div class="grid2"><div class="card"><h2>Discount codes</h2>${codes.length ? `<table class="tbl"><thead><tr><th>Code</th><th>Campaign</th><th class="r">Off</th><th>State</th></tr></thead><tbody>${codes.slice(0, 12).map((c) => `<tr><td class="mono">${esc(c.code)}</td><td>${esc(c.name)}</td><td class="r">${esc(c.discount_pct)}%</td><td>${BO.pill(state(c), state(c) === "Running" ? "ok" : "")}</td></tr>`).join("")}</tbody></table>` : '<p class="mut">No discount codes. Everyone pays the price on the label.</p>'}</div>
    <div class="card"><h2>Ways to pay</h2>${S.ways?.ok ? S.ways.data.methods.map((m) => `<div class="line" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${esc(m.name)}</b>${esc(m.explain || "")}</span>${BO.pill(m.available === false ? "Off" : "On", m.available === false ? "" : "ok")}</div>`).join("") : '<p class="mut">Could not read the ways to pay.</p>'}</div></div>`;
}

// ------------------------------------------------------------------ deliveries

function deliveriesView(q) {
  const parcels = S.list.flatMap((o) => (o.shipments || []).filter((s) => s.status !== "cancelled").map((s) => ({ o, s })))
    .filter(({ o, s }) => BO.match(q, `${orderName(o.number)} ${o.delivery.address.town} ${s.carrier || ""}`));
  const late = (s) => !["delivered", "lost"].includes(s.status) && (s.status === "delayed" || (s.eta && s.eta < S.now.slice(0, 10) && s.dispatched_at));
  const lanes = [["Waiting to go", ({ s }) => !s.dispatched_at && !["delivered", "lost"].includes(s.status)], ["On the road", ({ s }) => s.dispatched_at && !s.delivered_at && s.status !== "lost"], ["Arrived", ({ s }) => s.delivered_at]];
  return `<div class="cols3">${lanes.map(([title, fn]) => `<div class="card"><h2>${title} <small>${parcels.filter(fn).length}</small></h2>${parcels.filter(fn).slice(0, 30).map(({ o, s }) => `<button class="line" data-order="${esc(o.number)}" style="width:100%;text-align:left">${picOfSku(s.skus[0])}<span><b>${esc(orderName(o.number))}</b><span>${esc(o.delivery.address.town)}${s.carrier ? ` · ${esc(s.carrier)}` : ""} · ${s.delivered_at ? `arrived ${OT.day(s.delivered_at)}` : s.eta ? `due ${OT.day(s.eta)}` : esc((SHIP[s.status] || "").toLowerCase())}</span></span>${late(s) ? BO.pill("Late", "bad") : "<span></span>"}</button>`).join("") || '<p class="mut">Nothing here.</p>'}</div>`).join("")}</div>`;
}

// ------------------------------------------------------------------ frame, clicks, live

const toPack = () => S.list.filter((o) => ["paid", "placed"].includes(o.status)).length;

await load();
BO.start({ name: "Till", glyph: "till", views: [
  { id: "home", label: "Overview", icon: "home", render: home },
  { id: "orders", label: "Orders", icon: "box", search: "Search orders, customers, items", count: toPack, render: ordersView, open: openOrder, after: () => searchSoon(BO.state.q) },
  { id: "products", label: "Products", icon: "tag", search: "Search products", render: productsView, open: openProduct, action: () => `${D.can("change_price") ? '<button class="btn" data-bulk>Change every price</button>' : ""}` },
  { id: "payments", label: "Discounts and payments", icon: "pound", render: paymentsView, after: () => { if (!S.camp) loadMoney().then(() => BO.state.v === "payments" && BO.redraw()); } },
  { id: "deliveries", label: "Deliveries", icon: "truck", search: "Search orders, towns, carriers", render: deliveriesView },
] });

document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-order],[data-product],[data-filter],[data-more],[data-bulk],[data-settle],[data-new-product]");
  if (!t) return;
  if (t.dataset.filter) { S.page.filter = t.dataset.filter; S.page.rows = []; await loadPage(); BO.redraw(); return; }
  if (t.dataset.more !== undefined) { t.disabled = true; await loadPage({ more: true }); BO.redraw(); return; }
  if (t.dataset.order) { openOrder(t.dataset.order); return; }
  if (t.dataset.product) { openProduct(t.dataset.product); return; }
  if (t.dataset.bulk !== undefined) { openBulk(); return; }
  if (t.dataset.newProduct !== undefined) { openNewProduct(); return; }
  if (t.dataset.settle) {
    t.disabled = true;
    const r = await call("settle_pay_later", { order_number: t.dataset.settle });
    if (!r.ok) { t.insertAdjacentHTML("afterend", said(r.error.message, "bad")); return; }
    OT.toast(`${orderName(t.dataset.settle)} is marked as paid.`);
    refresh();
  }
});

/** Reads the world again and redraws the current view (not while someone is typing in the drawer). */
const refresh = keepLive(async () => {
  await load();
  if (BO.state.v === "payments") await loadMoney();
}, () => { if (!document.querySelector("#drawer.on input:focus")) BO.redraw(); });

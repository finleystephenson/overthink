// Stockroom: what is on the shelves, what is on its way, and who makes it, in the look of the site's Stockroom page
// (lib/site) on live data. Shelves and movements come from stock_history, orders from list_purchase_orders, and the
// four actions are tools: record_stock_count, create_purchase_order, approve_purchase_order, receive_purchase_order.
// Address bar: #v=orders&id=PO-4191, #v=suppliers, #v=moves.
import { createData, pool, addDays } from "../lib/shop-data.js";
import { world, syncClock, keepLive, field, wireForm, said, call, read } from "../lib/site-kit/live.js";
import { createPeople } from "../lib/site-kit/people.js";
// Any name or picture marked data-person opens the small contact card (one shared piece: lib/site-kit/people.js).
createPeople(world).cards(document);

const OT = window.OT, BO = window.BO, esc = OT.esc;
const D = createData(world);

const S = {
  now: null, suppliers: [], items: [], pos: [], filter: "all", reliability: null,
  said: null,   // { id, text, tone } kept beside the buttons after the drawer redraws
};

const money2 = (n) => BO.money2(Number(n) || 0);
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
const poName = (n) => `Purchase order ${String(n).replace(/\D/g, "")}`;
const supplierName = (id) => S.suppliers.find((s) => s.id === id)?.name || "A supplier";
const supplierOf = (sku) => S.suppliers.find((s) => (s.skus || []).includes(sku)) || null;
const itemOf = (sku) => S.items.find((x) => x.sku === sku) || null;
const poTotal = (po) => po.lines.reduce((n, l) => n + l.qty * (l.unit_cost || 0), 0);
const fullName = (x) => (x.accessory || x.name === x.product.name ? x.name : `${x.product.name}, ${x.name}`);

const PO_STATE = { draft: ["Draft", "warn"], awaiting_approval: ["Waiting for a yes", "warn"], ordered: ["On its way", "acc"], late: ["Late", "bad"], part_received: ["Part arrived", "warn"], received: ["Received", "ok"], cancelled: ["Cancelled", "bad"] };
const poPill = (p) => BO.pill(...(PO_STATE[p.status] || [BO.cap(p.status), ""]));
const REASON = { sold: "Sold", received: "Delivered by the supplier", released: "Back from a cancelled order", returned_to_stock: "Returned and back on the shelf", written_off: "Written off", count_adjustment: "Put right after a count" };

/** The shelf's state: made to order, out, running low (less than the supplier's lead time of selling left), or fine. */
const LEVEL = { out: ["Out", "bad"], low: ["Running low", "warn"], fine: ["Plenty", "ok"], made: ["Made to order", "acc"] };
const FILTERS = [["all", "Everything"], ["out", "Out"], ["low", "Running low"], ["fine", "Plenty"], ["made", "Made to order"]];

// ------------------------------------------------------------------ loading

async function load() {
  S.now = await syncClock();
  D.now = S.now;
  await D.loadTools();
  const sup = await read("list_suppliers");
  S.suppliers = sup.ok ? sup.data.suppliers : [];
  await D.loadCatalogue();
  const skus = D.products.flatMap((p) => [...p.variants.map((v) => ({ p, v, acc: false })), ...p.accessories.map((v) => ({ p, v, acc: true }))]);
  const since = addDays(S.now.slice(0, 10), -27);
  const hist = await pool(skus, 8, ({ v }) => read("stock_history", { sku: v.sku }));
  S.items = skus.map(({ p, v, acc }, i) => {
    const h = hist[i].ok ? hist[i].data : null;
    const sold28 = h ? -h.movements.filter((m) => m.reason === "sold" && m.at.slice(0, 10) >= since).reduce((n, m) => n + m.qty, 0) : 0;
    const onHand = h ? h.on_hand : v.stock ?? 0;
    const rate = sold28 / 28;
    const lead = supplierOf(v.sku)?.lead_time_days ?? 7;
    const cover = rate > 0 ? onHand / rate : onHand > 0 ? Infinity : 0;
    const state = p.madeToOrder ? "made" : onHand <= 0 ? "out" : cover < Math.max(7, lead + 2) ? "low" : "fine";
    return { sku: v.sku, name: v.name, accessory: acc, product: p, picture: v.picture || p.picture, onHand, restock: h?.restock_date || null, sold28, rate, cover, lead, state, moves: h?.movements || [] };
  });
  const [open, recent] = await Promise.all([
    Promise.all(["draft", "awaiting_approval", "ordered", "late", "part_received"].map((st) => read("list_purchase_orders", { status: st }))),
    read("list_purchase_orders", { status: "received" }),
  ]);
  S.pos = [...open.flatMap((r) => (r.ok ? r.data.purchase_orders : [])), ...(recent.ok ? recent.data.purchase_orders.slice(0, 12) : [])]
    .sort((a, b) => (a.ordered_at < b.ordered_at ? 1 : -1));
}

const coverText = (x) => x.state === "made" ? "Made for each order" : x.onHand <= 0 ? (x.restock ? `Empty, more due ${OT.day(x.restock)}` : "Empty") : !Number.isFinite(x.cover) ? "Not selling lately" : `${plural(Math.max(1, Math.round(x.cover)), "day")} left`;
const pic = (src) => (src ? `<img class="pic0" src="${esc(src)}" alt="" loading="lazy" data-ph>` : "");

// ------------------------------------------------------------------ views

function stockView(q) {
  const mx = Math.max(1, ...S.items.map((x) => x.onHand));
  const rank = (x) => ["out", "low", "fine", "made"].indexOf(x.state);
  const list = S.items.filter((x) => (S.filter === "all" || x.state === S.filter) && BO.match(q, `${x.product.name} ${x.name}`)).sort((a, b) => rank(a) - rank(b) || a.onHand - b.onHand);
  const count = (f) => (f === "all" ? S.items.length : S.items.filter((x) => x.state === f).length);
  return `<div class="chips">${FILTERS.map(([f, label]) => `<button class="${S.filter === f ? "on" : ""}" data-filter="${f}">${label}<span>${count(f)}</span></button>`).join("")}</div>
    <div class="card" style="padding:4px 8px"><table class="tbl"><thead><tr><th></th><th>Item</th><th>On the shelf</th><th class="hide-s">Next delivery</th><th class="r">State</th></tr></thead><tbody>
    ${list.map((x) => {
      const next = S.pos.find((p) => !["received", "cancelled"].includes(p.status) && p.lines.some((l) => l.sku === x.sku));
      return `<tr class="row" data-sku="${esc(x.sku)}"><td style="width:50px">${pic(x.picture)}</td><td><span class="nm">${esc(x.product.name)}</span><div class="mut">${esc(x.accessory || x.name === x.product.name ? (x.accessory ? x.name : "") : x.name)}</div></td>
      <td>${x.state === "made" ? '<span class="mut">made for each order</span>' : `<span class="lvl"><i style="width:${Math.round(Math.max(0, x.onHand) / mx * 100)}%"></i></span>${x.onHand.toLocaleString("en-GB")}`}</td>
      <td class="hide-s mut">${next ? `${OT.day(next.due_at)} from ${esc(supplierName(next.supplier_id))}` : "–"}</td><td class="r">${BO.pill(...LEVEL[x.state])}</td></tr>`;
    }).join("") || '<tr><td colspan="5" class="empty">Nothing matches.</td></tr>'}</tbody></table></div>`;
}

function openSku(sku, fb) {
  const x = itemOf(sku);
  if (!x) return;
  const mv = x.moves.slice(-12).reverse();
  const sup = supplierOf(sku);
  BO.open(esc(fullName(x)), esc(LEVEL[x.state][0]),
    `${x.picture ? `<img src="${esc(x.picture)}" alt="" data-ph style="width:100%;border-radius:12px;aspect-ratio:16/9;object-fit:cover">` : ""}
    <h3>On the shelf</h3><dl class="kv"><dt>Count</dt><dd>${x.state === "made" ? "Made for each order" : x.onHand.toLocaleString("en-GB")}</dd><dt>Cover</dt><dd>${esc(coverText(x))}</dd><dt>Sold lately</dt><dd>${plural(x.sold28, "thing")} in four weeks</dd></dl>
    <div class="acts">${D.can("record_stock_count") ? '<button class="btn sm" data-count>Count the shelf</button>' : ""}${D.can("create_purchase_order") && sup && x.product.status !== "discontinued" ? `<button class="btn sm pri" data-order="${esc(sup.id)}" data-sku-for="${esc(sku)}">Order more from ${esc(sup.name)}</button>` : ""}</div>${said(fb?.text, fb?.tone)}<div id="count-slot"></div>
    <h3>Recent movements</h3>${mv.length ? mv.map((m) => `<div class="line" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${esc(REASON[m.reason] || BO.cap(m.reason))}</b><span>${OT.long(m.at)}${m.reference ? ` · ${esc(OT.plain(m.reference))}` : ""}</span></span><span style="font-weight:600;color:${m.qty < 0 ? "var(--bad)" : "var(--ok)"}">${m.qty > 0 ? "+" : ""}${m.qty}</span></div>`).join("") : '<p class="mut">No movements lately.</p>'}`);
  document.querySelector("#drawer [data-count]")?.addEventListener("click", () => countForm(x));
}

/** The clipboard: what the books say, what you counted, and whether to put the number right. */
function countForm(x) {
  const slot = document.getElementById("count-slot");
  slot.innerHTML = `<form class="act"><p class="mut" style="margin:0">The books say ${x.onHand.toLocaleString("en-GB")}.</p>${field("You counted", "qty", x.onHand, 'type="number" min="0" step="1" required')}${field("Note", "note", "", 'placeholder="Where, or anything odd"')}
    <label class="chk"><input type="checkbox" name="adjust" checked> Put the books right to match</label><div class="go"><button class="btn sm pri" type="submit">Record the count</button><button class="btn sm" type="button" data-cancel>Not now</button></div></form>`;
  wireForm(slot, async (f) => {
    const r = await call("record_stock_count", { sku: x.sku, counted_qty: Number(f.get("qty")), note: String(f.get("note") || ""), adjust: f.get("adjust") === "on" });
    if (!r.ok) { slot.insertAdjacentHTML("beforeend", said(r.error.message, "bad")); return; }
    const text = r.data.difference === 0 ? "Counted. It matches." : `Counted. ${plural(Math.abs(r.data.difference), "thing")} ${r.data.difference > 0 ? "more" : "fewer"} than the books said.`;
    await refresh();
    openSku(x.sku, { text, tone: "ok" });
  });
}

function poView(q) {
  const list = S.pos.filter((p) => BO.match(q, `${supplierName(p.supplier_id)} ${p.number} ${p.lines.map((l) => itemOf(l.sku)?.product.name || "").join(" ")}`));
  return `<div class="card" style="padding:4px 8px"><table class="tbl"><thead><tr><th>Order</th><th>Supplier</th><th class="hide-s">Items</th><th class="hide-s">Due</th><th class="r">State</th></tr></thead><tbody>${list.map((p) => `<tr class="row" data-po="${esc(p.number)}"><td class="nm">${String(p.number).replace(/\D/g, "")}</td><td>${esc(supplierName(p.supplier_id))}<div class="mut">${OT.day(p.ordered_at)}</div></td><td class="hide-s">${esc(p.lines.map((l) => `${l.qty} × ${itemOf(l.sku) ? fullName(itemOf(l.sku)) : "an item"}`).join(", "))}</td><td class="hide-s mut">${OT.day(p.due_at)}</td><td class="r">${poPill(p)}</td></tr>`).join("") || '<tr><td colspan="5" class="empty">No orders.</td></tr>'}</tbody></table></div>`;
}

function openPo(number, fb) {
  const p = S.pos.find((x) => x.number === number);
  if (!p) return;
  const acts = [];
  if (["draft", "awaiting_approval"].includes(p.status) && D.can("approve_purchase_order")) acts.push(`<button class="btn sm pri" data-approve="${esc(p.number)}">Approve</button>`);
  if (["ordered", "late", "part_received"].includes(p.status) && D.can("receive_purchase_order")) acts.push(`<button class="btn sm pri" data-receive="${esc(p.number)}">It has arrived</button>`);
  BO.open(poName(p.number), esc(supplierName(p.supplier_id)),
    `${poPill(p)}${acts.length ? `<div class="acts" style="margin-top:12px">${acts.join("")}</div>` : ""}${said(fb?.text, fb?.tone)}<h3>Lines</h3>${p.lines.map((l) => { const x = itemOf(l.sku); return `<div class="line">${x?.picture ? `<img src="${esc(x.picture)}" alt="" data-ph>` : '<span class="ph"></span>'}<span><b>${esc(x ? x.product.name : "An item")}</b><span>${esc(x && !x.accessory && x.name !== x.product.name ? `${x.name} · ` : "")}${l.qty} × ${money2(l.unit_cost)}${l.qty_received != null ? ` · ${l.qty_received} received` : ""}</span></span><span>${money2(l.qty * l.unit_cost)}</span></div>`; }).join("")}
    <div class="sum"><div><span>Total cost</span><span>${money2(poTotal(p))}</span></div></div>
    <h3>Dates</h3><ul class="track"><li><b>Ordered</b><span>${OT.long(p.ordered_at)}</span></li><li><b>Due</b><span>${OT.day(p.due_at)}</span></li>${p.received_at ? `<li><b>Received</b><span>${OT.long(p.received_at)}</span></li>` : ""}${p.paid_at ? `<li><b>Paid</b><span>${OT.long(p.paid_at)}</span></li>` : ""}</ul>${p.note ? `<p>${esc(OT.plain(p.note))}</p>` : ""}
    <p style="margin-top:16px"><button class="btn" data-letters="${esc(supplierName(p.supplier_id))}">${OT.glyph("letterbox", 16)}Letters with ${esc(supplierName(p.supplier_id))}</button></p>`);
}

function supView(q) {
  return `<div class="sups">${S.suppliers.filter((s) => BO.match(q, `${s.name} ${s.town}`)).map((s) => `<button class="sup" data-sup="${esc(s.id)}"><b>${esc(s.name)}</b><span>${esc(s.town || "")} · ready in ${plural(s.lead_time_days, "day")}</span><span>${esc((s.products || []).map((p) => p.replace(/-/g, " ")).join(", "))}</span><div class="who">${OT.av(s.name)}<span style="margin:0">Smallest order ${s.min_order_qty} a line<br><span style="margin:0;color:var(--ink-3)">${s.payment_terms_days} days to pay</span></span></div></button>`).join("")}</div>`;
}

function openSup(id) {
  const s = S.suppliers.find((x) => x.id === id);
  if (!s) return;
  const list = S.pos.filter((p) => p.supplier_id === id);
  BO.open(esc(s.name), esc(s.town || ""),
    `<dl class="kv"><dt>Ready in</dt><dd>${plural(s.lead_time_days, "day")}</dd><dt>Smallest order</dt><dd>${s.min_order_qty} a line</dd><dt>Terms</dt><dd>${s.payment_terms_days} days to pay</dd><dt>Makes</dt><dd>${esc((s.products || []).map((p) => p.replace(/-/g, " ")).join(", "))}</dd></dl>
    ${s.notes ? `<p class="mut">${esc(OT.plain(s.notes))}</p>` : ""}${D.can("create_purchase_order") ? `<div class="acts"><button class="btn sm pri" data-order="${esc(s.id)}">New order</button></div>` : ""}
    <h3>Recent orders</h3>${list.slice(0, 8).map((p) => `<button class="line" style="width:100%;text-align:left;grid-template-columns:minmax(0,1fr) auto" data-po="${esc(p.number)}"><span><b>${poName(p.number)}</b><span>${OT.day(p.ordered_at)}</span></span>${poPill(p)}</button>`).join("") || '<p class="mut">None recently.</p>'}
    <p style="margin-top:16px"><button class="btn" data-letters="${esc(s.name)}">${OT.glyph("letterbox", 16)}Their letters</button></p>`);
}

function movesView(q) {
  const since = addDays(S.now.slice(0, 10), -6);
  const all = S.items.flatMap((x) => x.moves.filter((m) => m.at.slice(0, 10) >= since).map((m) => ({ ...m, x }))).filter((m) => BO.match(q, `${fullName(m.x)} ${REASON[m.reason] || m.reason}`)).sort((a, b) => b.at.localeCompare(a.at));
  const inN = all.filter((m) => m.qty > 0).reduce((n, m) => n + m.qty, 0), outN = -all.filter((m) => m.qty < 0).reduce((n, m) => n + m.qty, 0);
  return `<div class="kpis" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div class="kpi"><small>Came onto the shelves this week</small><b>+${inN.toLocaleString("en-GB")}</b></div><div class="kpi"><small>Left the shelves this week</small><b>−${outN.toLocaleString("en-GB")}</b></div></div>
    <div class="card" style="padding:4px 8px"><table class="tbl"><thead><tr><th>When</th><th>Item</th><th class="hide-s">Why</th><th class="r">Change</th></tr></thead><tbody>${all.slice(0, 150).map((m) => `<tr class="row" data-sku="${esc(m.x.sku)}"><td class="mut" style="white-space:nowrap">${OT.rel(m.at)}</td><td>${esc(fullName(m.x))}</td><td class="hide-s">${esc(REASON[m.reason] || BO.cap(m.reason))}</td><td class="r" style="font-weight:600;color:${m.qty < 0 ? "var(--bad)" : "var(--ok)"}">${m.qty > 0 ? "+" : ""}${m.qty}</td></tr>`).join("") || '<tr><td colspan="4" class="empty">Nothing moved.</td></tr>'}</tbody></table></div>`;
}

// ------------------------------------------------------------------ raising an order

/** The order form in the drawer: a supplier, then a quantity for anything they make. */
function raisePO(supplierId, preset = {}) {
  const sid = supplierId || (S.suppliers.find((s) => (s.skus || []).some((k) => itemOf(k) && itemOf(k).state !== "made")) || S.suppliers[0])?.id;
  const sup = S.suppliers.find((s) => s.id === sid);
  if (!sup) return;
  const lines = (sup.skus || []).map((sku) => ({ sku, it: itemOf(sku) })).filter((l) => l.it && l.it.product.status !== "discontinued");
  BO.open("Raise an order", `${esc(sup.name)} takes ${plural(sup.lead_time_days, "day")}. Smallest order ${sup.min_order_qty} a line.`,
    `<div id="po-slot"><form class="act"><label class="fld"><span>Supplier</span><select class="in" name="supplier">${S.suppliers.map((s) => `<option value="${esc(s.id)}"${s.id === sid ? " selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label>
    ${lines.map((l) => `<div class="pickrow">${l.it.picture ? `<img src="${esc(l.it.picture)}" alt="" data-ph>` : '<span class="ph"></span>'}<span><b>${esc(fullName(l.it))}</b><small>${l.it.onHand} on the shelf · ${esc(coverText(l.it).toLowerCase())} · ${money2(sup.unit_cost?.[l.sku])} each</small></span><input class="in" type="number" min="0" step="1" name="q:${esc(l.sku)}" value="${esc(preset[l.sku] || "")}" placeholder="0" aria-label="How many"></div>`).join("")}
    ${field("Note", "note", "", 'placeholder="Anything the supplier should know"')}
    <div class="go" style="align-items:center"><button class="btn sm" type="button" id="fill30">Fill each shelf for 30 days</button><span style="margin-left:auto" class="mut">Total <b id="po-total" style="color:var(--ink)">£0.00</b></span></div>
    <div class="go"><button class="btn pri" type="submit">Send the order</button></div></form></div>`);
  const slot = document.getElementById("po-slot");
  const f = slot.querySelector("form");
  const total = () => { document.getElementById("po-total").textContent = money2(lines.reduce((n, l) => n + (Number(f.elements[`q:${l.sku}`].value) || 0) * (sup.unit_cost?.[l.sku] || 0), 0)); };
  f.addEventListener("input", total);
  total();
  // A quick way to try a stock decision: enough of everything to cover the next month at today's pace.
  document.getElementById("fill30").addEventListener("click", () => {
    for (const l of lines) {
      if (l.it.state === "made") continue;
      const need = Math.ceil(l.it.rate * 30 - Math.max(0, l.it.onHand));
      f.elements[`q:${l.sku}`].value = need > 0 ? Math.max(sup.min_order_qty || 1, need) : "";
    }
    total();
  });
  f.elements.supplier.addEventListener("change", () => raisePO(f.elements.supplier.value));
  wireForm(slot, async (fd) => {
    const chosen = lines.map((l) => ({ sku: l.sku, qty: Math.round(Number(fd.get(`q:${l.sku}`)) || 0) })).filter((l) => l.qty > 0);
    if (!chosen.length) { slot.insertAdjacentHTML("beforeend", said("Put a number against at least one thing.", "bad")); return; }
    const r = await call("create_purchase_order", { supplier_id: sid, lines: chosen, note: String(fd.get("note") || "") });
    if (!r.ok) { slot.insertAdjacentHTML("beforeend", said(r.error.message, "bad")); return; }
    BO.close();
    OT.toast(r.data.status === "ordered" ? `Sent to ${sup.name}. Due ${OT.day(r.data.due_at)}.` : r.data.status === "draft" ? "Saved as a draft for a person to approve." : "Over the buyer's limit, so it waits for the manager.");
    await refresh();
    BO.go("orders");
  });
}

/** Approve or book in: on a refusal the reason is shown beside the buttons. */
async function poAction(tool, number, text) {
  const r = await call(tool, { number });
  if (!r.ok) { openPo(number, { text: r.error.message, tone: "bad" }); return; }
  await refresh();
  openPo(number, { text, tone: "ok" });
}

// ------------------------------------------------------------------ frame, clicks, live

await load();
BO.start({ name: "Stockroom", glyph: "stockroom", views: [
  { id: "stock", label: "Stock", icon: "box", search: "Search items", count: () => S.items.filter((x) => x.state === "out" || x.state === "low").length, render: stockView, open: openSku,
    action: () => (D.can("create_purchase_order") ? '<button class="btn pri" data-raise>Raise an order</button>' : "") },
  { id: "orders", label: "Purchase orders", icon: "list", search: "Search orders and suppliers", count: () => S.pos.filter((p) => !["received", "cancelled"].includes(p.status)).length, render: poView, open: openPo,
    action: () => (D.can("create_purchase_order") ? '<button class="btn pri" data-raise>Raise an order</button>' : "") },
  { id: "suppliers", label: "Suppliers", icon: "truck", search: "Search suppliers", render: supView, open: openSup },
  { id: "moves", label: "Movements", icon: "chart", search: "Search items", render: movesView },
] });

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-filter],[data-sku],[data-po],[data-sup],[data-letters],[data-raise],[data-order],[data-approve],[data-receive]");
  if (!t) return;
  const d = t.dataset;
  if (d.filter) { S.filter = d.filter; BO.redraw(); return; }
  if (d.letters) { OT.open("letterbox", { q: d.letters }); return; }
  if (d.approve) { t.disabled = true; poAction("approve_purchase_order", d.approve, "Approved and sent to the supplier."); return; }
  if (d.receive) { t.disabled = true; poAction("receive_purchase_order", d.receive, "Booked in. The shelves are fuller."); return; }
  if (d.raise !== undefined) { raisePO(); return; }
  if (d.order) { raisePO(d.order, d.skuFor ? { [d.skuFor]: Math.max(1, Math.ceil((itemOf(d.skuFor)?.rate || 0) * 30 - Math.max(0, itemOf(d.skuFor)?.onHand || 0))) } : {}); return; }
  if (d.po) { openPo(d.po); return; }
  if (d.sup) { openSup(d.sup); return; }
  if (d.sku) openSku(d.sku);
});

/** Reads the stockroom again and redraws (not while someone is typing in the drawer). */
const refresh = keepLive(load, () => { if (!document.querySelector("#drawer.on input:focus")) BO.redraw(); });

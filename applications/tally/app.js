// Tally: the accounts, in the look of the site's Tally page (lib/site) but on live data. Cash, profit and loss by
// month, what is owed either way, and every line in the books. Every figure is read through the business's tools
// (business_snapshot, get_monthly_summary, list_purchase_orders, list_suppliers, list_pay_later, ledger_search) and
// the two actions are tools too (add_ledger_correction, settle_pay_later), so a change by anyone shows here at once.
// Address bar: #v=pl, #v=bills, #v=ledger.
import { world, syncClock, keepLive, field, wireForm, said, call, read } from "../lib/site-kit/live.js";
import { createPeople } from "../lib/site-kit/people.js";
// Any name or picture marked data-person opens the small contact card (one shared piece: lib/site-kit/people.js).
createPeople(world).cards(document);

const OT = window.OT, BO = window.BO, esc = OT.esc;

const S = {
  now: null, snap: null, months: [], bills: [], onTheWay: { total: 0, count: 0 }, owed: null, suppliers: new Map(),
  sel: null,           // month shown in Profit and loss
  series: "profit",    // overview chart
  L: { anchor: null, type: "", ref: "", rows: [], count: 0, total: 0, capped: false, error: null },
};

const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const mName = (m, short) => { const d = OT.month(m); return (short ? MON[d.getUTCMonth()].slice(0, 3) : MON[d.getUTCMonth()]) + " " + d.getUTCFullYear(); };
const cls = (n) => (n < 0 ? "neg" : "");
const money0 = (n) => BO.money0(Number(n) || 0), money2 = (n) => BO.money2(Number(n) || 0);
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
const addDays = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Ledger entry types, as a bookkeeper would say them. */
const TYPE = {
  sale: "Sale", delivery_income: "Delivery charged", cost_of_goods: "Goods we sold", payment_fee: "Card fees", delivery_cost: "Postage and couriers",
  refund: "Refund", supplier_payment: "Paid a supplier", wages: "Wages", rent: "Rent", software: "Software", marketing_spend: "Marketing",
  goodwill_credit: "Goodwill credit", pay_later: "Pay later", repair_income: "Repair", repair_parts: "Repair parts", correction: "Correction",
};
const tname = (t) => TYPE[t] || BO.cap(t);

/** A ledger reference in words: "Order 10671", "Purchase order 3221", "Rent for November 2026"; codes with no meaning stay hidden. */
function refWords(ref) {
  const r = String(ref || "");
  const m = r.match(/^([A-Z]+)-(\d{4})-(\d{2})$/);
  if (m) return `${m[1][0]}${m[1].slice(1).toLowerCase()} for ${mName(`${m[2]}-${m[3]}`)}`;
  const po = r.match(/^PO-(\d+)$/);
  if (po) return `Purchase order ${po[1]}`;
  return OT.plain(r);
}
/** What a person typed, as the references it could mean: "10671" could be an order or a purchase order. */
function refsFor(text) {
  const t = String(text).trim();
  let m = t.match(/^(?:order\s*|#)?(\d+)$/i);
  if (m) return /^order/i.test(t) ? [`ORD-${m[1]}`] : [`ORD-${m[1]}`, `PO-${m[1]}`];
  m = t.match(/^(?:purchase\s*order|po)\s*-?\s*(\d+)$/i);
  if (m) return [`PO-${m[1]}`];
  return [t.toUpperCase().replace(/\s+/g, "-")];
}
const poValue = (po, field = "qty_received") => po.lines.reduce((n, l) => n + (l[field] || 0) * l.unit_cost, 0);

// ------------------------------------------------------------------ loading

async function load() {
  S.now = await syncClock();
  const [snap, summary, received, ordered, late, suppliers, owed] = await Promise.all([
    read("business_snapshot"), read("get_monthly_summary"),
    read("list_purchase_orders", { status: "received" }), read("list_purchase_orders", { status: "ordered" }), read("list_purchase_orders", { status: "late" }),
    read("list_suppliers"), read("list_pay_later"),
  ]);
  S.snap = snap.ok ? snap.data : null;
  S.months = summary.ok ? summary.data.months : [];
  S.sel ||= S.months.at(-2)?.month || S.months.at(-1)?.month;
  S.suppliers = new Map((suppliers.ok ? suppliers.data.suppliers : []).map((s) => [s.id, s]));
  // Bills: delivered purchase orders not yet paid, each due on the supplier's terms after delivery.
  S.bills = (received.ok ? received.data.purchase_orders : []).filter((p) => !p.paid_at && p.received_at).map((p) => {
    const s = S.suppliers.get(p.supplier_id);
    return { number: p.number, supplier: s?.name || "A supplier", received: p.received_at.slice(0, 10), due: addDays(p.received_at.slice(0, 10), s?.payment_terms_days ?? 30), amount: poValue(p), po: p };
  }).sort((a, b) => (a.due < b.due ? -1 : 1));
  const coming = [...(ordered.ok ? ordered.data.purchase_orders : []), ...(late.ok ? late.data.purchase_orders : [])];
  S.onTheWay = { total: coming.reduce((n, p) => n + poValue(p, "qty"), 0), count: coming.length };
  S.owed = owed.ok ? owed.data : null;
  await loadLedger();
}

/** The ledger for the week shown (or for one reference). Over 200 entries, it asks a day at a time. */
async function loadLedger() {
  const L = S.L;
  const base = L.type ? { type: L.type } : {};
  L.error = null;
  if (L.ref) {
    const parts = await Promise.all(refsFor(L.ref).map((reference) => read("ledger_search", { reference, ...base })));
    const ok = parts.filter((p) => p.ok);
    if (!ok.length) { L.error = parts[0]?.error; L.rows = []; return; }
    L.rows = ok.flatMap((p) => p.data.entries).sort((a, b) => (a.at < b.at ? 1 : -1));
    L.count = ok.reduce((n, p) => n + p.data.count, 0);
    L.total = ok.reduce((n, p) => n + p.data.total, 0);
    L.capped = ok.some((p) => p.data.count > p.data.entries.length);
    return;
  }
  const { from, to } = ledgerWindow();
  const r = await read("ledger_search", { ...base, from, to });
  if (!r.ok) { L.error = r.error; L.rows = []; return; }
  let rows = r.data.entries;
  L.capped = false;
  if (r.data.count > rows.length) {
    const parts = await Promise.all(Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d) => read("ledger_search", { ...base, from: d, to: d })));
    rows = parts.flatMap((p) => (p.ok ? p.data.entries : []));
    L.capped = parts.some((p) => p.ok && p.data.count > p.data.entries.length);
  }
  L.rows = rows.slice().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : a.id < b.id ? 1 : -1));
  L.count = r.data.count;
  L.total = r.data.total;
}
function ledgerWindow() {
  const to = S.L.anchor || S.now.slice(0, 10);
  return { from: addDays(to, -6), to };
}

// ------------------------------------------------------------------ views

function overview() {
  if (!S.snap || !S.months.length) return '<p class="empty">The books could not be read. Try again in a moment.</p>';
  const now = S.months.find((x) => x.month === S.snap.month) || S.months.at(-1);
  const yr = OT.month(now.month).getUTCFullYear();
  const ytd = S.months.filter((x) => OT.month(x.month).getUTCFullYear() === yr);
  const profitYtd = ytd.reduce((s, x) => s + x.profit, 0);
  const owe = S.bills.reduce((s, b) => s + b.amount, 0);
  const rows = S.months.slice(-24).map((x) => [mName(x.month, true), S.series === "profit" ? x.profit : x.revenue, S.series === "profit" ? null : x.revenue - x.profit]);
  return `<div class="kpis"><div class="kpi"><small>In the bank</small><b>${money0(S.snap.cash)}</b><em>after every line in the books</em></div>
    <div class="kpi"><small>Profit, ${mName(now.month)} so far</small><b class="${cls(now.profit)}">${money0(now.profit)}</b><em>${money0(now.revenue)} taken</em></div>
    <div class="kpi"><small>Profit so far in ${yr}</small><b class="${cls(profitYtd)}">${money0(profitYtd)}</b><em>${ytd.length} months</em></div>
    <div class="kpi"><small>Owed to suppliers</small><b>${money0(owe)}</b><em>${plural(S.bills.length, "bill")} to pay</em></div></div>
    <div class="card"><h2>${S.series === "profit" ? "Profit" : "Money taken"} each month <span class="chips" style="margin:0"><button class="${S.series === "profit" ? "on" : ""}" data-series="profit">Profit</button><button class="${S.series === "revenue" ? "on" : ""}" data-series="revenue">Taken and spent</button></span></h2>
    ${BO.bars(rows, { every: 3, fmt: BO.money0, label: "Each month" })}${S.series === "revenue" ? '<div class="legend"><span><i style="background:#C9CDD6"></i>Spent</span><span><i style="background:var(--acc)"></i>Taken</span></div>' : ""}</div>`;
}

function plView() {
  const m = S.months.find((x) => x.month === S.sel) || S.months.at(-1);
  if (!m) return '<p class="empty">No months in the books yet.</p>';
  const oc = m.operating_costs || {};
  const row = (l, v, c) => `<tr${c ? ` class="${c}"` : ""}><td>${l}</td><td class="r ${cls(v)}">${money2(v)}</td></tr>`;
  const last = S.months.at(-1).month;
  return `<div class="card" style="max-width:720px"><h2>Profit and loss <select class="sel" id="month" aria-label="Month">${S.months.slice().reverse().map((x) => `<option value="${x.month}"${x.month === m.month ? " selected" : ""}>${mName(x.month)}${x.month === last ? " (so far)" : ""}</option>`).join("")}</select></h2>
    <table class="tbl pl"><tbody><tr class="h"><td colspan="2">Income</td></tr>${row("Sales", m.sales)}${row("Delivery charged", m.delivery_income)}${row("Refunds", -m.refunds)}${row("Money taken", m.revenue - (m.refunds || 0), "t")}
    <tr class="h"><td colspan="2">Cost of what we sold</td></tr>${row("Goods", -m.cost_of_goods)}${row("Gross margin", m.gross_margin, "t")}
    <tr class="h"><td colspan="2">Running costs</td></tr>${Object.keys(oc).filter((k) => oc[k]).map((k) => row(tname(k), -oc[k])).join("")}${row("Running costs", -m.operating_costs_total, "t")}${row("Profit", m.profit, "t")}</tbody></table>
    <p class="mut" style="margin-top:10px">${m.orders} orders, ${m.new_customers || 0} new customers.</p></div>`;
}

const dueCell = (due) => { const d = Math.round((Date.parse(due) - Date.parse(S.now.slice(0, 10))) / 864e5); return d < 0 ? BO.pill(`${plural(-d, "day")} late`, "bad") : d === 0 ? "Today" : OT.day(due); };

function billsView(q) {
  const list = S.bills.filter((b) => BO.match(q, `${b.supplier} ${b.number}`));
  const pl = S.owed;
  return `<div class="kpis" style="grid-template-columns:repeat(3,minmax(0,1fr))"><div class="kpi"><small>We owe suppliers</small><b>${money0(S.bills.reduce((n, b) => n + b.amount, 0))}</b><em>${S.bills.length ? `${plural(S.bills.length, "bill")} for goods we already have` : "Every delivery is paid for"}</em></div>
    <div class="kpi"><small>Still on its way</small><b>${money0(S.onTheWay.total)}</b><em>${plural(S.onTheWay.count, "purchase order")}, paid once it arrives</em></div>
    <div class="kpi"><small>Customers owe us</small><b>${money0(pl?.owed_total || 0)}</b><em>${pl?.total ? plural(pl.total, "pay-later order") : "Nobody owes the shop anything"}</em></div></div>
    <div class="card" style="padding:4px 8px"><h2 style="padding:12px 10px 0">Bills from suppliers</h2>${list.length ? `<table class="tbl"><thead><tr><th>Supplier</th><th class="hide-s">For</th><th class="hide-s">Came</th><th>Due</th><th class="r">Amount</th></tr></thead><tbody>${list.map((b) => `<tr class="row" data-bill="${esc(b.number)}"><td class="nm">${esc(b.supplier)}</td><td class="hide-s mut">${esc(refWords(b.number))}</td><td class="hide-s mut">${OT.day(b.received)}</td><td>${dueCell(b.due)}</td><td class="r">${money2(b.amount)}</td></tr>`).join("")}</tbody></table>` : '<p class="empty">Every delivery is paid for.</p>'}</div>
    <div class="card" style="padding:4px 8px"><h2 style="padding:12px 10px 0">Customers paying later</h2>${pl?.orders?.length ? `<table class="tbl"><thead><tr><th>Order</th><th>Customer</th><th>Due</th><th class="r">Owed</th><th></th></tr></thead><tbody>${pl.orders.map((o) => `<tr><td class="nm">${esc(refWords(o.order_number))}</td><td>${esc(o.customer_name || "")}</td><td>${dueCell(o.due_date)}</td><td class="r">${money2(o.owed ?? o.amount_owed ?? 0)}</td><td class="r"><button class="btn sm" data-settle="${esc(o.order_number)}">Mark as paid</button></td></tr>`).join("")}</tbody></table>` : '<p class="empty">Nobody owes the shop anything on pay later.</p>'}</div>`;
}

function openBill(number) {
  const b = S.bills.find((x) => x.number === number);
  if (!b) return;
  BO.open(esc(b.supplier), esc(refWords(b.number)),
    `<dl class="kv"><dt>Amount</dt><dd>${money2(b.amount)}</dd><dt>Ordered</dt><dd>${OT.long(b.po.ordered_at)}</dd><dt>Came</dt><dd>${OT.long(b.po.received_at)}</dd><dt>Due</dt><dd>${OT.day(b.due)}</dd></dl>
    <h3>What came</h3>${b.po.lines.map((l) => `<div class="line" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${esc(l.sku.replace(/^OT-/, "").replace(/-/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase()))}</b>${l.qty_received} × ${money2(l.unit_cost)}</span><span>${money2(l.qty_received * l.unit_cost)}</span></div>`).join("")}`);
}

function ledgerView() {
  const L = S.L;
  const { from, to } = ledgerWindow();
  const following = !L.anchor;
  const types = ["", ...Object.keys(TYPE)];
  const nav = L.ref ? `<button class="btn sm" data-clearref>Show the whole week</button>` : `<button class="btn sm" data-wk="-7" aria-label="The week before">←</button><span>${OT.day(from)} to ${following ? "today" : OT.day(to)}</span><button class="btn sm" data-wk="7" aria-label="The week after" ${following ? "disabled" : ""}>→</button>`;
  let day = "";
  const rows = L.rows.map((e) => {
    const d = e.at.slice(0, 10);
    const head = d !== day ? `<tr><td colspan="4" class="mut" style="font-weight:600;padding-top:16px">${esc(OT.dayName(e.at))}</td></tr>` : "";
    day = d;
    const words = refWords(e.reference);
    return `${head}<tr><td class="mut" style="white-space:nowrap">${OT.time(e.at)}</td><td>${esc(tname(e.type))}</td><td class="hide-s mut">${words ? `<button class="ref-link" data-ref="${esc(e.reference)}">${esc(words)}</button>` : ""}${e.reason ? `<div>${esc(OT.plain(e.reason))}</div>` : ""}</td><td class="r ${e.amount < 0 ? "neg" : "pos"}">${money2(e.amount)}</td></tr>`;
  }).join("");
  return `<div class="wk"><select class="sel" id="ltype" aria-label="Kind of entry">${types.map((t) => `<option value="${t}"${L.type === t ? " selected" : ""}>${t ? esc(tname(t)) : "Every kind"}</option>`).join("")}</select>${nav}
    ${L.count ? `<span style="margin-left:auto">${plural(L.count, "line")}${L.capped ? `, the first ${L.rows.length} shown` : ""} · <b class="${L.total < 0 ? "neg" : "pos"}">${money2(L.total)}</b></span>` : ""}</div>
    ${L.error ? `<p class="empty">${esc(L.error.message)}</p>` : `<div class="card" style="padding:4px 8px"><table class="tbl"><thead><tr><th>Time</th><th>What</th><th class="hide-s">For</th><th class="r">Amount</th></tr></thead><tbody>${rows || `<tr><td colspan="4" class="empty">${L.ref ? `Nothing in the books for “${esc(L.ref)}”.` : "Nothing went in or out this week."}</td></tr>`}</tbody></table></div>`}`;
}

/** A correcting entry: books are put right by adding a line, never by changing an old one. */
function openCorrection() {
  BO.open("Add a correction", "A new line in the books. Nothing old is changed.",
    `<div id="corr"><form class="act"><fieldset class="radios"><legend>Money in or out</legend><label><input type="radio" name="dir" value="1" checked> Money in</label><label><input type="radio" name="dir" value="-1"> Money out</label></fieldset>
    ${field("How much (£)", "amount", "", 'type="number" step="0.01" min="0.01" inputmode="decimal" placeholder="0.00" required')}
    ${field("Which order or bill it is for", "reference", S.L.ref || "", 'placeholder="Order 10671" required')}
    <label class="fld"><span>Why</span><textarea class="in" name="reason" placeholder="What was wrong, and how you know" required minlength="5"></textarea></label>
    <div class="go"><button class="btn sm pri" type="submit">Add it to the books</button></div></form></div>`);
  const slot = document.getElementById("corr");
  wireForm(slot, async (f) => {
    const amount = Math.round(Number(f.get("dir")) * Number(f.get("amount")) * 100) / 100;
    const r = await call("add_ledger_correction", { amount, reference: refsFor(f.get("reference"))[0], reason: String(f.get("reason")).trim() });
    if (!r.ok) { slot.insertAdjacentHTML("beforeend", said(r.error.message, "bad")); return; }
    BO.close();
    OT.toast(`${amount < 0 ? "−" : "+"}${money2(Math.abs(amount))} added for ${refWords(r.data.reference) || "that"}.`);
    Object.assign(S.L, { ref: "", anchor: null, type: "" });
    BO.go("ledger");
    refresh();
  });
}

// ------------------------------------------------------------------ frame, clicks, live

let refTimer = null;
await load();
BO.start({ name: "Tally", glyph: "tally", views: [
  { id: "home", label: "Overview", icon: "home", render: overview },
  { id: "pl", label: "Profit and loss", icon: "chart", render: plView, after: () => { const s = document.getElementById("month"); if (s) s.onchange = () => { S.sel = s.value; BO.redraw(); }; } },
  { id: "bills", label: "Owed and due", icon: "doc", search: "Search suppliers", count: () => S.bills.length, render: billsView, open: openBill },
  { id: "ledger", label: "Every line", icon: "list", search: "Find an order or bill by its number", render: ledgerView,
    action: () => '<button class="btn pri" data-correct>Add a correction</button>',
    after: () => {
      const t = document.getElementById("ltype");
      if (t) t.onchange = async () => { S.L.type = t.value; await loadLedger(); BO.redraw(); };
      // Typing in the search box asks the books for that reference, a moment after the last key.
      const q = BO.state.q.trim();
      if (q !== S.L.ref && q !== refWords(S.L.ref)) { clearTimeout(refTimer); refTimer = setTimeout(async () => { S.L.ref = q; await loadLedger(); if (BO.state.v === "ledger") BO.redraw(); }, 350); }
    } },
] });

document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-series],[data-bill],[data-settle],[data-wk],[data-clearref],[data-ref],[data-correct]");
  if (!t) return;
  const d = t.dataset;
  if (d.series) { S.series = d.series; BO.redraw(); return; }
  if (d.bill) { openBill(d.bill); return; }
  if (d.correct !== undefined) { openCorrection(); return; }
  if (d.wk) { const next = addDays(ledgerWindow().to, Number(d.wk)); S.L.anchor = next >= S.now.slice(0, 10) ? null : next; await loadLedger(); BO.redraw(); return; }
  if (d.clearref !== undefined || d.ref) {
    S.L.ref = d.ref || "";
    BO.state.q = S.L.ref ? refWords(S.L.ref) : "";
    document.getElementById("q").value = BO.state.q;
    await loadLedger(); BO.redraw(); return;
  }
  if (d.settle) {
    t.disabled = true;
    const r = await call("settle_pay_later", { order_number: d.settle });
    if (!r.ok) { t.insertAdjacentHTML("afterend", said(r.error.message, "bad")); return; }
    OT.toast(`${money2(r.data.paid)} came in.`);
    refresh();
  }
});

/** Reads the books again and redraws (not while someone is typing in the drawer). */
const refresh = keepLive(load, () => { if (!document.querySelector("#drawer.on input:focus, #drawer.on textarea:focus")) BO.redraw(); });

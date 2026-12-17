// Megaphone: marketing and sales, in the look of the site's Megaphone page (lib/site) on live data. Who came to the
// shop, every campaign and what it brought in, the monthly marketing budget, the newsletter, and the businesses that
// might buy in bulk. Reads: web_sessions, list_campaigns, get_levers, list_emails, list_customers, list_prospects.
// Actions: set_marketing_budget, create_campaign, update_campaign, end_campaign, send_email, draft_email, send_outreach.
// Address bar: #v=campaigns&id=CMP-089, #v=newsletter, #v=prospects.
import { createData, addDays } from "../lib/shop-data.js";
import { world, syncClock, keepLive, field, wireForm, said, call, read } from "../lib/site-kit/live.js";
import { createPeople } from "../lib/site-kit/people.js";
// Any name or picture marked data-person opens the small contact card (one shared piece: lib/site-kit/people.js).
createPeople(world).cards(document);

const OT = window.OT, BO = window.BO, esc = OT.esc;
const D = createData(world);

const NEWS_BOX = "toad";                                   // the newsletter goes out from the marketing box, as every one before it did
const SUBSCRIBERS = "subscribers@overthought.example";
const OUTREACH = { email: "Email", letter: "Letter", phone: "Phone", visit: "Visit" };
const STAGES = [["new", "Not yet contacted"], ["contacted", "Contacted"], ["replied", "Replied"], ["customer", "Customers"], ["declined", "Said no"]];
const PER_MONTH = { week: 52 / 12, month: 1, quarter: 1 / 3, year: 1 / 12 };
const CH = { search: ["Search", "#4C7DF0"], social: ["Social", "#F45BA6"], email: ["Email", "#2E9C63"], direct: ["Direct", "#17181A"], referral: ["Referral", "#C98A3E"], none: ["On the site", "#8A8E97"] };

const S = {
  now: null, days: [], camps: [], levers: null, letters: [], prospects: {}, stage: "new", sector: "", sectors: [],
  filter: "all", chan: "total", audience: "news", people: {}, draft: { subject: "", text: "" }, said: {},
};

const money0 = (n) => BO.money0(Number(n) || 0), money2 = (n) => BO.money2(Number(n) || 0);
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : many}`;
const sum = (a, f) => a.reduce((s, x) => s + (f(x) || 0), 0);
const chan = (c) => { const x = CH[c] || [BO.cap(c), "#8A8E97"]; return `<span class="chan"><i style="background:${x[1]}"></i>${esc(x[0])}</span>`; };
const today = () => S.now.slice(0, 10);
const state = (c) => (c.end < today() ? ["Finished", ""] : c.start > today() ? ["Scheduled", "warn"] : ["Running", "ok"]);

// ------------------------------------------------------------------ loading

async function load() {
  S.now = await syncClock();
  D.now = S.now;
  await D.loadTools();
  const [days, camps, levers, letters] = await Promise.all([
    read("web_sessions", { from: addDays(today(), -89) }), read("list_campaigns"), read("get_levers"),
    read("list_emails", { mailbox: NEWS_BOX, folder: "sent", limit: 60 }),
    D.products.length ? null : D.loadCatalogue(),
  ]);
  S.days = days.ok ? days.data.days : [];
  S.camps = camps.ok ? camps.data.campaigns.slice().sort((a, b) => (a.start < b.start ? 1 : -1)) : [];
  S.levers = levers.ok ? levers.data : null;
  S.letters = letters.ok ? letters.data.emails.filter((e) => e.links?.campaign_id || (e.to || []).length >= 3 || (e.to || []).some((t) => t.address === SUBSCRIBERS)) : [];
  await loadProspects();
}

async function loadProspects() {
  const base = S.sector ? { sector: S.sector } : {};
  const answers = await Promise.all(STAGES.map(([st]) => read("list_prospects", { ...base, status: st })));
  S.prospects = Object.fromEntries(STAGES.map(([st], i) => [st, answers[i].ok ? answers[i].data.prospects : []]));
  if (!S.sectors.length) { const all = await read("list_prospects", {}); S.sectors = all.ok ? [...new Set(all.data.prospects.map((p) => p.sector))].sort() : []; }
}

/** Who a newsletter can go to: customers who said yes to marketing mail, or every customer. */
async function loadPeople(audience) {
  if (S.people[audience] || audience === "list") return;
  const base = audience === "news" ? { marketing_opt_in: true } : {};
  const first = await read("list_customers", { ...base, limit: 200 });
  if (!first.ok) { S.people[audience] = []; return; }
  const pages = Math.ceil(first.data.total / 200);
  const rest = await Promise.all(Array.from({ length: Math.max(0, pages - 1) }, (_, i) => read("list_customers", { ...base, limit: 200, offset: (i + 1) * 200 })));
  S.people[audience] = [first, ...rest].flatMap((r) => (r.ok ? r.data.customers : [])).filter((c) => c.email);
}

// ------------------------------------------------------------------ overview and budget

function overview() {
  if (!S.days.length) return '<p class="empty">The visitor figures could not be read. Try again in a moment.</p>';
  const web = S.days, wk = web.slice(-8, -1), prev = web.slice(-15, -8);
  const visits = (a) => sum(a, (w) => w.total_visits);
  const orders = sum(wk, (w) => w.orders);
  const running = S.camps.filter((c) => state(c)[0] === "Running");
  const rows = web.slice(-60, -1).map((w) => [OT.day(w.date), S.chan === "total" ? w.total_visits : w.visits?.[S.chan] || 0, null]);
  return `<div class="kpis"><div class="kpi"><small>Visitors, last seven days</small><b>${visits(wk).toLocaleString("en-GB")}</b><em>${visits(wk) >= visits(prev) ? "up" : "down"} from ${visits(prev).toLocaleString("en-GB")} the week before</em></div>
    <div class="kpi"><small>Orders from them</small><b>${orders}</b><em>${(orders / Math.max(1, visits(wk)) * 100).toFixed(1)}% of visitors ordered</em></div>
    <div class="kpi"><small>Campaigns running</small><b>${running.length}</b><em>${money0(sum(running, (c) => c.spend))} spent so far</em></div>
    <div class="kpi"><small>Baskets left behind</small><b>${sum(wk, (w) => w.baskets_abandoned)}</b><em>in the last seven days</em></div></div>
    <div class="card"><h2>Visitors each day <span class="chips" style="margin:0">${["total", "search", "social", "email", "direct"].map((k) => `<button class="${S.chan === k ? "on" : ""}" data-chan="${k}">${k === "total" ? "Everyone" : CH[k][0]}</button>`).join("")}</span></h2>${BO.bars(rows, { every: 10, label: "Visitors each day" })}</div>
    <div class="grid2">${budgetCard()}<div class="card"><h2>Running now</h2>${running.slice(0, 6).map((c) => `<button class="line" style="width:100%;text-align:left;grid-template-columns:minmax(0,1fr) auto" data-camp="${esc(c.id)}"><span><b>${esc(OT.plain(c.name))}</b><span>${chan(c.channel)} · until ${OT.day(c.end)}</span></span><span>${c.visits.toLocaleString("en-GB")} visits</span></button>`).join("") || '<p class="mut">Nothing running just now.</p>'}</div></div>`;
}

/** The monthly marketing budget: a slider from nothing to five times the plan; the business takes it from tomorrow. */
function budgetCard() {
  const L = S.levers;
  if (!L) return '<div class="card"><h2>Marketing budget</h2><p class="mut">The budget did not load.</p></div>';
  const planned = L.planned_marketing_per_month ?? 0, now = L.marketing_per_month ?? planned;
  const max = Math.max(500, Math.ceil((Math.max(planned, now) * 5) / 50) * 50);
  return `<div class="card"><h2>Marketing budget</h2><form id="budget"><p style="margin:0"><span class="bignum" id="bOut">${money0(now)}</span> <span class="mut">a month</span></p>
    <p class="mut" id="bWas" style="margin:4px 0 12px">${L.marketing_per_month == null ? "As planned." : `The plan says ${money0(planned)}.`}</p>
    <input class="slide" id="bIn" type="range" min="0" max="${max}" step="${max > 2000 ? 10 : 1}" value="${now}" aria-label="Monthly marketing budget" data-planned="${planned}" data-now="${now}">
    <div class="acts"><button class="btn sm pri" type="submit" disabled>Set the budget</button>${L.marketing_per_month == null ? "" : '<button class="btn sm" type="button" data-budget-reset>Back to the plan</button>'}<span class="mut" style="align-self:center;font-size:12.5px">Starts tomorrow</span></div>${said(S.said.budget?.text, S.said.budget?.tone)}</form></div>`;
}
function wireBudget() {
  const f = document.getElementById("budget"), inp = document.getElementById("bIn");
  if (!f || !inp) return;
  const planned = Number(inp.dataset.planned), now = Number(inp.dataset.now);
  inp.addEventListener("input", () => {
    const v = Number(inp.value), d = v - planned;
    document.getElementById("bOut").textContent = money0(v);
    document.getElementById("bWas").textContent = v === now ? (S.levers.marketing_per_month == null ? "As planned." : `The plan says ${money0(planned)}.`) : `${d === 0 ? "The same as the plan" : `${money0(Math.abs(d))} a month ${d > 0 ? "more" : "less"} than the plan`}. About ${money0(v / 30.4)} a day.`;
    f.querySelector("[type=submit]").disabled = v === now;
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const r = await call("set_marketing_budget", { monthly: Number(inp.value), reason: "Set in Megaphone" });
    S.said.budget = r.ok ? { text: `The budget is now ${money0(r.data.marketing_per_month)} a month, from tomorrow. Move time on to see what it does.`, tone: "ok" } : { text: r.error.message, tone: "bad" };
    await refresh(); BO.redraw();
  });
  f.querySelector("[data-budget-reset]")?.addEventListener("click", async () => {
    const r = await call("set_marketing_budget", { reset: true, reason: "Back to the plan, in Megaphone" });
    S.said.budget = r.ok ? { text: "The budget is back to the plan from tomorrow.", tone: "ok" } : { text: r.error.message, tone: "bad" };
    await refresh(); BO.redraw();
  });
}

// ------------------------------------------------------------------ campaigns

function campsView(q) {
  const list = S.camps.filter((c) => (S.filter === "all" || state(c)[0] === S.filter) && BO.match(q, `${c.name} ${c.channel}`));
  return `<div class="chips">${["all", "Running", "Scheduled", "Finished"].map((f) => `<button class="${S.filter === f ? "on" : ""}" data-filter="${f}">${f === "all" ? "Every campaign" : f}</button>`).join("")}</div>
    <div class="camps">${list.slice(0, 120).map((c) => { const s = state(c); return `<button class="camp" data-camp="${esc(c.id)}"><span class="top2">${chan(c.channel)}${BO.pill(s[0], s[1])}</span><b>${esc(OT.plain(c.name))}</b><span class="mut">${OT.day(c.start)} to ${OT.day(c.end)}</span><span class="nums"><span><small>Spent</small>${money0(c.spend)}</span><span><small>Visits</small>${c.visits.toLocaleString("en-GB")}</span><span><small>Orders</small>${c.orders_attributed}</span></span></button>`; }).join("") || '<p class="empty">No campaigns here.</p>'}</div>`;
}

function openCamp(id, fb) {
  const c = S.camps.find((x) => x.id === id);
  if (!c) return;
  const days = S.days.filter((w) => w.date >= c.start && w.date <= c.end);
  const key = c.channel === "none" ? null : c.channel;
  const open = state(c)[0] !== "Finished";
  BO.open(esc(OT.plain(c.name)), `${chan(c.channel)} · ${OT.day(c.start)} to ${OT.day(c.end)}`,
    `<dl class="kv"><dt>Spent</dt><dd>${money2(c.spend)}</dd><dt>Visits</dt><dd>${c.visits.toLocaleString("en-GB")}</dd><dt>Orders</dt><dd>${c.orders_attributed}</dd><dt>Cost per order</dt><dd>${c.orders_attributed ? money2(c.spend / c.orders_attributed) : "–"}</dd>${c.code ? `<dt>Discount</dt><dd>${c.discount_pct}% with the code ${esc(c.code)}</dd>` : ""}</dl>
    ${open && D.can("update_campaign") ? '<div class="acts"><button class="btn sm" data-edit>Change it</button></div>' : ""}${said(fb?.text, fb?.tone)}<div id="camp-form"></div>
    ${days.length > 2 && key && CH[key] ? `<h3>${CH[key][0]} visitors while it ran</h3>${BO.bars(days.map((w) => [OT.day(w.date), w.visits?.[key] || 0, null]), { every: 7, label: "Visitors" })}` : ""}`);
  document.querySelector("#drawer [data-edit]")?.addEventListener("click", () => campaignForm(c));
}

/** Start a campaign, or change or end one. Changes count from the next day; what it did so far stays on the record. */
function campaignForm(c = null) {
  const t = today();
  const target = c ? document.getElementById("camp-form") : null;
  const html = `<form class="act">${field("Name", "name", c?.name || "", 'required placeholder="Winter socks push"')}
    ${c ? "" : `<fieldset class="radios"><legend>Where it runs</legend><div class="opts">${[["social", "Social"], ["search", "Search"], ["email", "Email"], ["none", "On the site"]].map(([k, v], i) => `<label><input type="radio" name="channel" value="${k}" ${i === 0 ? "checked" : ""}>${v}</label>`).join("")}</div></fieldset>`}
    <div class="row2">${c ? "" : field("Starts", "start", addDays(t, 1), `type="date" min="${t}" required`)}${field("Ends", "end", c?.end || addDays(t, 28), `type="date" min="${t}" required`)}</div>
    <div class="row2">${field("Spend a month (£)", "monthly_spend", c?.monthly_spend ?? 300, 'type="number" min="0" max="50000" step="10" required')}${field("Discount (%)", "discount_pct", c?.discount_pct || 0, 'type="number" min="0" max="20" step="1"')}</div>
    ${field("Discount code (optional)", "code", c?.code || "", 'pattern="[A-Z0-9]{3,12}" placeholder="WINTER10"')}
    <div class="go"><button class="btn sm pri" type="submit">${c ? "Save the changes" : "Start it"}</button>${c ? '<button class="btn sm danger" type="button" data-end>End it today</button>' : ""}<button class="btn sm" type="button" data-cancel>Not now</button></div></form>`;
  let slot = target;
  if (!slot) { BO.open("Start a campaign", "It starts on the day you pick. Move time on to see what it brings.", '<div id="camp-form"></div>'); slot = document.getElementById("camp-form"); }
  slot.innerHTML = html;
  const form = slot.querySelector("form");
  form.code.addEventListener("input", () => { form.code.value = form.code.value.toUpperCase().replace(/[^A-Z0-9]/g, ""); });
  form.querySelector("[data-end]")?.addEventListener("click", async (e) => {
    e.target.disabled = true;
    const r = await call("end_campaign", { campaign_id: c.id });
    if (!r.ok) { slot.insertAdjacentHTML("beforeend", said(r.error.message, "bad")); e.target.disabled = false; return; }
    await refresh();
    openCamp(c.id, { text: `${c.name} ends today. What it did so far stays on the record.`, tone: "ok" });
  });
  wireForm(slot, async (f) => {
    const code = String(f.get("code") || "").trim(), off = Number(f.get("discount_pct") || 0);
    const input = { name: String(f.get("name")).trim(), end: f.get("end"), monthly_spend: Number(f.get("monthly_spend")) };
    if (code && off) Object.assign(input, { code, discount_pct: off }); else if (c?.code) input.discount_pct = 0;
    const r = c ? await call("update_campaign", { campaign_id: c.id, ...input }) : await call("create_campaign", { ...input, channel: f.get("channel"), start: f.get("start") });
    if (!r.ok) { slot.querySelector(".said")?.remove(); slot.insertAdjacentHTML("beforeend", said(OT.plain(r.error.message), "bad")); return; }
    await refresh();
    if (c) openCamp(c.id, { text: `${input.name} is changed from tomorrow.`, tone: "ok" });
    else { BO.close(); OT.toast(`${input.name} starts ${OT.day(String(f.get("start")))}.`); BO.go("campaigns"); }
  });
}

// ------------------------------------------------------------------ newsletter

const AUDIENCE = [["news", "Customers who asked for news"], ["all", "Every customer"], ["list", "The old subscriber list"]];
function audienceHint() {
  if (S.audience === "list") return "One address for everyone on the old list. No customer is counted, so it shows no results.";
  const p = S.people[S.audience];
  if (!p) return "Finding the customers…";
  return S.audience === "news" ? `${plural(p.length, "customer")} said yes to news from the shop.` : `${plural(p.length, "customer")}. Most never asked for news, so more of them will unsubscribe.`;
}
function newsView() {
  return `<div class="grid2"><div class="card"><h2>Write a newsletter</h2><form id="news" class="act" style="background:none;padding:0">
    <label class="fld"><span>Send to</span><select class="in" name="audience">${AUDIENCE.map(([k, v]) => `<option value="${k}"${S.audience === k ? " selected" : ""}>${v}</option>`).join("")}</select></label><p class="mut" id="nHint" style="margin:0;font-size:12.5px">${esc(audienceHint())}</p>
    ${field("Subject", "subject", S.draft.subject, "required")}<label class="fld"><span>Words</span><textarea class="in" name="text" rows="8" required>${esc(S.draft.text)}</textarea></label>
    <div class="go"><button class="btn pri" type="submit">Send it</button><button class="btn" type="button" data-draft>Save as a draft</button></div>${said(S.said.news?.text, S.said.news?.tone)}</form></div>
    <div class="card"><h2>Sent so far</h2>${S.letters.slice(0, 12).map((e) => `<div class="line" style="grid-template-columns:70px minmax(0,1fr)"><span>${OT.day(e.at)}</span><span><b>${esc(OT.plain(e.subject))}</b>${esc(OT.plain(e.snippet || "").replace(/\s+/g, " ").slice(0, 90))}</span></div>`).join("") || '<p class="mut">Nothing sent yet.</p>'}</div></div>`;
}
function wireNews() {
  const f = document.getElementById("news");
  if (!f) return;
  const keep = () => { S.draft = { subject: f.subject.value, text: f.text.value }; };
  f.addEventListener("input", keep);
  f.audience.addEventListener("change", async () => { S.audience = f.audience.value; keep(); document.getElementById("nHint").textContent = audienceHint(); await loadPeople(S.audience); document.getElementById("nHint").textContent = audienceHint(); });
  loadPeople(S.audience).then(() => { const h = document.getElementById("nHint"); if (h) h.textContent = audienceHint(); });
  const send = async (tool) => {
    keep();
    if (!S.draft.subject.trim() || !S.draft.text.trim()) { S.said.news = { text: "A newsletter needs a subject and a few words.", tone: "bad" }; BO.redraw(); return; }
    if (S.audience !== "list") await loadPeople(S.audience);
    const to = S.audience === "list" ? [SUBSCRIBERS] : (S.people[S.audience] || []).map((c) => c.email);
    if (!to.length) { S.said.news = { text: "Nobody to send it to yet.", tone: "bad" }; BO.redraw(); return; }
    const r = await call(tool, { mailbox: NEWS_BOX, to, subject: S.draft.subject.trim(), body: S.draft.text.trim() });
    if (!r.ok) S.said.news = { text: OT.plain(r.error.message), tone: "bad" };
    else if (tool === "draft_email") S.said.news = { text: "Saved as a draft. It is in Letterbox.", tone: "ok" };
    else { S.said.news = { text: `Sent to ${to.length === 1 ? "the old list" : plural(to.length, "customer")}.`, tone: "ok" }; S.draft = { subject: "", text: "" }; }
    await refresh(); BO.redraw();
  };
  f.addEventListener("submit", (e) => { e.preventDefault(); send("send_email"); });
  f.querySelector("[data-draft]").addEventListener("click", () => send("draft_email"));
}

// ------------------------------------------------------------------ prospects

const itemName = (productId, sku) => { const hit = D.sku.get(sku); const p = hit?.product || D.products.find((x) => x.id === productId); return p ? p.name : "an item"; };
const monthlyWorth = (p) => sum(p.needs || [], (n) => (PER_MONTH[n.every] ? n.qty * n.unit_price * PER_MONTH[n.every] : 0));

function prospectsView(q) {
  const list = (S.prospects[S.stage] || []).filter((p) => BO.match(q, `${p.name} ${p.sector} ${p.decision_maker?.name || ""}`));
  return `<div class="chips">${STAGES.map(([st, name]) => `<button class="${S.stage === st ? "on" : ""}" data-stage="${st}">${name}<span>${(S.prospects[st] || []).length}</span></button>`).join("")}
    <select class="in" id="sector" aria-label="Sector" style="width:auto;height:32px"><option value="">Every sector</option>${S.sectors.map((s) => `<option value="${esc(s)}"${S.sector === s ? " selected" : ""}>${esc(BO.cap(s))}</option>`).join("")}</select></div>
    <div class="card" style="padding:4px 8px"><table class="tbl"><thead><tr><th>Business</th><th class="hide-s">Sector</th><th class="hide-s">Decides</th><th class="r">Worth a month</th></tr></thead><tbody>${list.slice(0, 120).map((p) => `<tr class="row" data-prospect="${esc(p.id)}"><td class="nm">${esc(p.name)}<div class="mut">${esc(p.location?.town || "")}</div></td><td class="hide-s">${esc(BO.cap(p.sector))}</td><td class="hide-s mut">${esc(p.decision_maker?.name || "")}</td><td class="r">${money0(monthlyWorth(p))}</td></tr>`).join("") || '<tr><td colspan="4" class="empty">Nobody here.</td></tr>'}</tbody></table></div>`;
}

async function openProspect(id, fb) {
  const r = await read("get_prospect", { prospect_id: id });
  if (!r.ok) { BO.open("That business did not open", "", `<p class="mut">${esc(r.error.message)}</p>`); return; }
  const p = r.data, dm = p.decision_maker || {};
  const gapUntil = p.last_contacted && p.status === "contacted" ? addDays(p.last_contacted.slice(0, 10), 14) : null;
  const waiting = gapUntil && gapUntil > today();
  const worth = monthlyWorth(p);
  BO.open(esc(p.name), `${esc(BO.cap(p.sector))} · ${esc(STAGES.find((s) => s[0] === p.status)?.[1] || p.status)}`,
    `<dl class="kv"><dt>Decides</dt><dd>${esc(dm.name || "Someone in charge")}${dm.from ? `<div class="mut">${esc(dm.from)}</div>` : ""}</dd><dt>Where</dt><dd>${esc([p.location?.address_line, p.location?.town, p.location?.postcode].filter(Boolean).join(", "))}</dd><dt>Size</dt><dd>${plural(p.staff || 0, "person", "people")}</dd><dt>Budget</dt><dd>${money0(p.monthly_budget)} a month</dd><dt>Likes to hear by</dt><dd>${esc(OUTREACH[p.preferred_channel] || p.preferred_channel)}</dd></dl>
    <h3>What they need${worth ? `, about ${money0(worth)} a month` : ""}</h3>${(p.needs || []).map((n) => `<div class="line" style="grid-template-columns:minmax(0,1fr) auto"><span><b>${n.qty} × ${esc(itemName(n.product, n.sku))}</b>${n.every === "once" ? "Once" : `Every ${esc(n.every)}`}</span><span>${money2(n.unit_price)} each</span></div>`).join("")}${p.notes ? `<p class="mut">${esc(OT.plain(p.notes))}</p>` : ""}
    <h3>What has passed between us</h3>${(p.outreach || []).length ? p.outreach.slice().reverse().map((o) => `<div class="line" style="grid-template-columns:70px minmax(0,1fr)"><span>${OT.day(o.at)}</span><span><b>${esc(OUTREACH[o.channel] || o.channel)}</b>${esc(OT.plain(o.message))}${o.offer ? ` Offer: ${o.offer.discount_percent}% off.` : ""}</span></div>`).join("") : '<p class="mut">Nothing yet. They have never heard from us.</p>'}
    <h3>Get in touch</h3>${said(fb?.text, fb?.tone)}<div id="out-slot">${p.status === "declined" ? '<p class="mut">They said no. The rules say not to contact them again.</p>' : waiting ? `<p class="mut">Contacted on ${OT.day(p.last_contacted)}. The next contact can be from ${OT.day(gapUntil)}, or sooner if they reply.</p>`
      : `<form class="act"><fieldset class="radios"><legend>How</legend><div class="opts">${Object.entries(OUTREACH).map(([k, v]) => `<label><input type="radio" name="channel" value="${k}" ${k === p.preferred_channel ? "checked" : ""}>${v}${k === p.preferred_channel ? ", their choice" : ""}</label>`).join("")}</div></fieldset>
      <label class="fld"><span>Message</span><textarea class="in" name="message" minlength="20" required placeholder="Dear ${esc(dm.name || "Sir or Madam")},"></textarea></label>
      <fieldset class="radios"><legend>Add an offer (optional)</legend>${(p.needs || []).map((n, i) => `<label><input type="checkbox" name="item" value="${i}"> ${n.qty} × ${esc(itemName(n.product, n.sku))}</label>`).join("")}${field("Discount (%)", "off", 0, 'type="number" min="0" max="20" step="1"')}</fieldset>
      <div class="go"><button class="btn sm pri" type="submit">Send</button></div></form>`}</div>`);
  const slot = document.getElementById("out-slot");
  if (slot.querySelector("form")) wireForm(slot, async (f) => {
    const items = f.getAll("item").map((i) => p.needs[Number(i)]).map((n) => ({ sku: n.sku, qty: n.qty }));
    const off = Number(f.get("off") || 0);
    const input = { prospect_id: p.id, channel: f.get("channel"), message: String(f.get("message")).trim() };
    if (items.length || off) input.offer = { items, discount_percent: off };
    const out = await call("send_outreach", input);
    if (!out.ok) { slot.querySelector(".said")?.remove(); slot.insertAdjacentHTML("beforeend", said(OT.plain(out.error.message), "bad")); return; }
    await refresh();
    openProspect(p.id, { text: `${OUTREACH[out.data.channel]} sent to ${p.name}. Move time on to see if they answer.`, tone: "ok" });
  });
}

// ------------------------------------------------------------------ frame, clicks, live

await load();
BO.start({ name: "Megaphone", glyph: "megaphone", views: [
  { id: "home", label: "Overview", icon: "home", render: overview, after: wireBudget },
  { id: "campaigns", label: "Campaigns", icon: "bell", search: "Search campaigns", count: () => S.camps.filter((c) => state(c)[0] === "Running").length, render: campsView, open: openCamp,
    action: () => (D.can("create_campaign") ? '<button class="btn pri" data-new>Start a campaign</button>' : "") },
  { id: "newsletter", label: "Newsletter", icon: "mail", render: newsView, after: wireNews },
  { id: "prospects", label: "Prospects", icon: "users", search: "Search businesses", render: prospectsView, open: openProspect,
    after: () => { const s = document.getElementById("sector"); if (s) s.onchange = async () => { S.sector = s.value; await loadProspects(); BO.redraw(); }; } },
] });

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-chan],[data-filter],[data-camp],[data-new],[data-stage],[data-prospect]");
  if (!t) return;
  const d = t.dataset;
  if (d.chan) { S.chan = d.chan; BO.redraw(); return; }
  if (d.filter) { S.filter = d.filter; BO.redraw(); return; }
  if (d.stage) { S.stage = d.stage; BO.redraw(); return; }
  if (d.new !== undefined) { campaignForm(); return; }
  if (d.prospect) { openProspect(d.prospect); return; }
  if (d.camp) openCamp(d.camp);
});

/** Reads the world again and redraws (not while someone is typing). */
const refresh = keepLive(load, () => { if (!document.querySelector("#drawer.on input:focus, #drawer.on textarea:focus, #news :focus")) BO.redraw(); });

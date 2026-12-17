// The Daily Overthinker: the newspaper of the world the shop lives in, in the look of the site's news page (lib/site)
// on live data. Stories come from list_news; the editor's desk (add_world_event, edit_world_event, cancel_world_event)
// lets anyone change what happens in the world, then move time on to see what it does to trade.
// Address bar: #section=Money, #story=NW-00300.
import { world, syncClock, keepLive, call, read } from "../lib/site-kit/live.js";
import { createPeople } from "../lib/site-kit/people.js";
// Any name or picture marked data-person opens the small contact card (one shared piece: lib/site-kit/people.js).
createPeople(world).cards(document);

const OT = window.OT, esc = OT.esc, np = document.getElementById("np");
const SECS = ["Front page", "Business", "Money", "Delivery", "Weather", "Trends", "Local", "Diary"];
const S = { sec: "Front page", story: null, all: [], library: [], byTemplate: new Map(), desk: null };

const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const full = (raw) => { const x = OT.at(raw); return `${DAY[x.getUTCDay()]} ${x.getUTCDate()} ${MON[x.getUTCMonth()]} ${x.getUTCFullYear()}`; };
const T = (s) => esc(OT.plain(s));
// A picture with a story: only our own picture folders, so a made-up address in a record cannot load anything else.
const pic = (s) => (s.image && /^\/?(apps\/lib\/site\/photos|img)\/[\w./-]+$/.test(s.image) ? `<figure class="pix"><img src="/${esc(String(s.image).replace(/^\//, ""))}" alt="${esc(OT.plain(s.caption || ""))}">${s.caption ? `<figcaption>${T(s.caption)}</figcaption>` : ""}</figure>` : "");
const kick = (s) => esc(s.kicker || s.section);
const today = () => OT.RAW_NOW.slice(0, 10);
const addDays = (date, n) => { const d = new Date(`${date}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

async function load() {
  await syncClock();
  const r = await read("list_news", { limit: 100 });
  S.all = r.ok ? r.data.news.slice().sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)) : [];
}

// ------------------------------------------------------------------ the paper

// Paragraphs are split on a blank line (the visitor's edition has three); every one is escaped when drawn.
const paras = (text, flat) => String(text).split(/\n\s*\n/).map((p, i) => `<p${i === 0 ? ` class="drop"${flat ? ' style="margin:0"' : ""}` : ""}>${T(p)}</p>`).join("");
const deck = (s) => { const m = s.story.match(/^.+?[.!?](?=\s+[A-Z"“]|$)/); return m ? m[0] : ""; };
const first = (s) => deck(s) || s.story;

function mast() {
  const w = S.all.find((s) => s.section === "Weather");
  const money = S.all.find((s) => s.section === "Money");
  return `<header class="mast"><button class="ear" ${w ? `data-story="${esc(w.id)}"` : ""}><b>The weather</b><i>${w ? T(w.headline) : ""}</i></button>
    <div><h1 data-sec="Front page">The Daily Overthinker</h1><p class="motto">All the news from Brookford and beyond</p></div>
    <button class="ear" ${money ? 'data-sec="Money"' : ""}><b>The money pages</b><i>${money ? T(money.headline) : ""}</i></button></header>
    <div class="dateline"><span>${full(OT.RAW_NOW)}</span><span class="sc">Brookford edition</span><span class="sc">Morning</span></div><div class="under"></div>
    <nav class="secs">${SECS.map((s) => `<button class="${S.sec === s && !S.story ? "on" : ""}" data-sec="${s}">${s}</button>`).join("")}<button class="deskb" data-desk>The editor’s desk</button></nav>`;
}
const st = (s, cls) => `<button class="st ${cls || ""}" data-story="${esc(s.id)}"><span class="kick">${kick(s)}</span><h3>${T(s.headline)}</h3><p>${T(s.story)}</p></button>`;
const sm = (s) => `<button class="st" data-story="${esc(s.id)}"><span class="kick">${kick(s)}</span><h3>${T(s.headline)}</h3><p>${T(first(s))}</p></button>`;

function aside(rest) {
  if (S.sec !== "Front page") return `<aside>${rest.slice(0, 1).map(sm).join("")}</aside>`;
  // Only this season's: the date shows no year, so an old story about April would read as news.
  const money = S.all.find((s) => s.section === "Money" && OT.NOW - OT.at(s.at) < 90 * 864e5);
  return money ? `<aside><div class="mk"><h4>From the money pages</h4><p style="margin:8px 0 4px;font:400 19px/1.2 var(--disp)">${T(money.headline)}</p><p style="margin:0;font-size:14px">${T(first(money))}</p><small>${OT.dayName(money.at)}</small></div></aside>` : "<aside></aside>";
}

function front() {
  const list = S.sec === "Front page" ? S.all : S.all.filter((s) => s.section === S.sec);
  if (!list.length) return '<p style="padding:40px 0;text-align:center;color:var(--ink-2)">Nothing in this section yet.</p>';
  let pool = list.slice(0, 14).filter((s) => S.sec !== "Front page" || s.section !== "Diary");
  if (!pool.length) pool = list.slice(0, 14);
  // The paper's own story about the visitor (the walk-in edition) leads when there is one; otherwise the longest.
  const lead = pool.find((s) => s.edition) || pool.slice().sort((a, b) => b.story.length - a.story.length)[0];
  let rest = list.filter((s) => s !== lead);
  const quote = rest.find((s) => /"[^"]{20,}"/.test(s.story));
  rest = rest.filter((s) => s !== quote);
  const body = lead.story.slice(deck(lead).length).trim() || lead.story;
  const fp = S.sec === "Front page";
  return `<section class="top1"><span class="kick">${esc(lead.section)}</span><h2 data-story="${esc(lead.id)}">${T(lead.headline)}</h2>${deck(lead) && body !== lead.story ? `<p class="deck">${T(deck(lead))}</p>` : ""}
    <div class="leadgrid"><div>${pic(lead)}<div class="by"><span>${full(lead.at)}</span><span>Page one</span></div><div class="cols ${body.length < 420 ? "c1" : "c2"}">${paras(body)}</div></div>${aside(rest)}</div></section>
    ${rest.length > 1 ? `<section class="heads">${rest.slice(fp ? 0 : 1, fp ? 4 : 5).map((s) => `<button data-story="${esc(s.id)}"><span class="kick">${kick(s)}</span><b>${T(s.headline)}</b></button>`).join("")}</section>` : ""}
    ${rest.length > 5 ? `<section class="three">${rest.slice(4, 7).map(sm).join("")}</section>` : ""}
    ${rest.length > 8 ? `<section class="brief">${quote ? `<button class="quote" data-story="${esc(quote.id)}"><p>“${T(quote.story.match(/"([^"]{20,})"/)[1])}”</p><small>${T(quote.headline)}</small></button>` : "<div></div>"}<div><h5>In brief</h5><ul>${rest.slice(7, 15).map((s) => `<li><button data-story="${esc(s.id)}"><span>${kick(s)} · ${OT.dayName(s.at)}</span>${T(s.headline)}</button></li>`).join("")}</ul></div></section>` : ""}`;
}
function article(s) {
  const more = S.all.filter((x) => x.section === s.section && x !== s).slice(0, 3);
  return `<article class="art"><button class="backb" data-sec="${esc(S.sec)}">${OT.ico("back")}${esc(S.sec)}</button><div style="margin-top:12px"><span class="kick">${esc(s.section)}</span></div><h2>${T(s.headline)}</h2><div class="by"><span>${full(s.at)}</span><span>${OT.time(s.at)}</span></div>${pic(s)}
    <div class="body">${paras(s.story, true)}</div><span class="orn" aria-hidden="true">✦ ✦ ✦</span>${more.length ? `<div class="more">${more.map((x) => st(x, "sm")).join("")}</div>` : ""}</article>`;
}
function render(keepScroll) {
  const sc = np.scrollTop;
  const s = S.story && S.all.find((x) => x.id === S.story);
  np.innerHTML = `<div class="sheet">${mast()}${s ? article(s) : front()}</div>`;
  np.scrollTop = keepScroll ? sc : 0;
}

// ------------------------------------------------------------------ the editor's desk (words for trade effects)

const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const CATEGORY_NAMES = { everyday: "Everyday things", tech: "Gadget", food: "Food", carry: "Bag", "desk-home": "Desk and home", outdoors: "Outdoor" };
const FAMILY_NAMES = { calendar: "Diary", "real-style": "Trade", storybook: "Storybook", custom: "Trade" };
const productName = (id) => String(id).split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
function factorWords(m) {
  if (m >= 1.9) return `about ${NUMBER_WORDS[Math.round(m)] || Math.round(m)} times normal`;
  if (m <= 0.55) return m <= 0.3 ? "almost nothing" : "about half normal";
  const pct = Math.round(Math.abs(m - 1) * 100);
  if (pct < 3) return m > 1 ? "up a touch" : "down a touch";
  return `${m > 1 ? "up" : "down"} about ${pct >= 10 ? Math.round(pct / 5) * 5 : pct}%`;
}
function regionWords(region) {
  if (!region) return "";
  const places = [...(region.towns || []), ...(region.areas || []).map((a) => `the ${a} postcode area`)];
  if (!places.length) return "";
  return `in ${places.length > 1 ? `${places.slice(0, -1).join(", ")} and ${places.at(-1)}` : places[0]}`;
}
function spanWords(start, end) {
  const n = daysBetween(start, end) + 1;
  if (n <= 1) return "for a day";
  if (n === 14) return "for a fortnight";
  if (n % 7 === 0 && n <= 35) return n === 7 ? "for a week" : `for ${NUMBER_WORDS[n / 7]} weeks`;
  return `for ${NUMBER_WORDS[n] || n} days`;
}
function effectLines(effects = {}, region = null) {
  const where = regionWords(region);
  const out = [];
  const add = (text) => out.push(where ? `${text} ${where}` : text);
  const d = effects.demand || {};
  if (d.all) add(`Orders ${factorWords(d.all)}`);
  Object.entries(d.products || {}).sort((a, b) => b[1] - a[1]).forEach(([id, m]) => add(`${productName(id)} sales ${factorWords(m)}`));
  Object.entries(d.categories || {}).forEach(([c, m]) => add(`${CATEGORY_NAMES[c] || productName(c)} sales ${factorWords(m)}`));
  if (effects.visits) add(`Visits to the shop ${factorWords(effects.visits)}`);
  if (effects.contact_rate) add(`Customers getting in touch ${factorWords(effects.contact_rate)}`);
  if (effects.carrier_delay_days) { const n = Math.round(effects.carrier_delay_days); add(n >= 1 ? `Parcels about ${NUMBER_WORDS[n] || n} day${n === 1 ? "" : "s"} late` : "Parcels a little slower"); }
  if (effects.supplier_late_chance) { const m = effects.supplier_late_chance; const pct = Math.round(Math.abs(m - 1) * 100); add(m >= 1.9 ? `Suppliers late ${NUMBER_WORDS[Math.round(m)] || Math.round(m)} times as often` : pct < 3 ? "Suppliers a touch more or less reliable" : `Suppliers late about ${pct >= 10 ? Math.round(pct / 5) * 5 : pct}% ${m > 1 ? "more" : "less"} often`); }
  const c = effects.costs || {};
  if (c.carrier) add(`Delivery costs ${factorWords(c.carrier)}`);
  if (c.goods) add(`What our goods cost us ${factorWords(c.goods)}`);
  if (c.card_fee) add(`Card fees ${factorWords(c.card_fee)}`);
  return out;
}
const standing = (ev) => ev.status === "cancelled" ? "Called off" : ev.status === "scheduled" ? `Starts ${OT.day(ev.start)}` : ev.status === "over" ? `Ended ${OT.day(ev.end)}` : ev.end === ev.start ? "Today only" : `Until ${OT.day(ev.end)}`;
/** Multiplies how far each effect is from normal by k: 1.4 at strength 1.5 becomes 1.6. */
function scaleEffects(effects, k) {
  const scale = (v) => Math.min(10, Math.max(0.1, Math.round((1 + (v - 1) * k) * 1000) / 1000));
  const out = structuredClone(effects || {});
  for (const [key, v] of Object.entries(out)) {
    if (key === "carrier_delay_days") out[key] = Math.max(0, Math.round(v * k));
    else if (typeof v === "number") out[key] = scale(v);
    else if (v && typeof v === "object") for (const [k2, v2] of Object.entries(v)) {
      if (typeof v2 === "number") v[k2] = scale(v2);
      else if (v2 && typeof v2 === "object") for (const k3 of Object.keys(v2)) v2[k3] = scale(v2[k3]);
    }
  }
  return out;
}
const strengthWords = (k) => (k === 1 ? "As written" : k < 1 ? (k <= 0.6 ? "Much milder" : "Milder") : (k >= 1.4 ? "Much stronger" : "Stronger"));
const lengthRange = (t) => { if (t.duration_days) return t.duration_days; const n = t.fixed?.length_days || 7; return [Math.max(1, Math.round(n / 2)), Math.max(n, 14)]; };
const sectionOf = (t) => t.section || FAMILY_NAMES[t.family] || "News";

// ------------------------------------------------------------------ the desk panel

const D = { tab: "add", family: "all", query: "", tpl: null, ev: null };

async function openDesk() {
  if (S.desk) return;
  if (!S.library.length) {
    const lib = await world.eventLibrary().catch(() => []);
    S.library = Array.isArray(lib) ? lib : lib?.events || [];
    S.library.forEach((t) => S.byTemplate.set(t.id, t));
  }
  const scrim = Object.assign(document.createElement("div"), { className: "dscrim" });
  const el = document.createElement("aside");
  el.className = "desk"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "The editor’s desk");
  el.innerHTML = `<header><h2>The editor’s desk</h2><button class="backb" data-dclose aria-label="Close">${OT.ico("x")}</button></header>
    <div class="dtabs"><button data-dtab="add" aria-pressed="true">Add a story</button><button data-dtab="print" aria-pressed="false">In the news now</button></div><div class="dbody" id="dbody"></div>`;
  document.body.append(scrim, el);
  S.desk = { el, scrim };
  const close = () => { el.remove(); scrim.remove(); S.desk = null; };
  scrim.onclick = close;
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-dclose]")) { close(); return; }
    const tab = e.target.closest("[data-dtab]");
    if (tab) { D.tab = tab.dataset.dtab; D.tpl = null; D.ev = null; el.querySelectorAll("[data-dtab]").forEach((b) => b.setAttribute("aria-pressed", String(b === tab))); paintDesk(); }
  });
  paintDesk();
}
const closeDesk = () => { S.desk?.el.remove(); S.desk?.scrim.remove(); S.desk = null; };
addEventListener("keydown", (e) => { if (e.key === "Escape") closeDesk(); });

async function paintDesk() {
  const body = S.desk?.el.querySelector("#dbody");
  if (!body) return;
  if (D.tab === "add") { D.tpl ? proofTemplate(body, D.tpl) : paintWire(body); return; }
  if (D.ev) { proofEvent(body, D.ev); return; }
  body.innerHTML = '<p class="dsaid">Reading what is running…</p>';
  const [active, coming] = await Promise.all([read("list_world_events", { status: "active", limit: 100 }), read("list_world_events", { status: "scheduled", limit: 100 })]);
  if (!active.ok) { body.innerHTML = `<p class="dsaid bad">${esc(active.error.message)}</p>`; return; }
  const soon = (coming.ok ? coming.data.events : []).filter((e) => e.start <= addDays(today(), 60)).sort((a, b) => (a.start < b.start ? -1 : 1));
  const row = (e) => `<li><button data-edit="${esc(e.id)}"><b>${esc(e.title)}</b><small>${esc(standing(e))}${e.origin === "added" ? " · added by hand" : ""}</small></button></li>`;
  body.innerHTML = `<p class="pg">Running today</p>${active.data.events.length ? `<ul class="wl">${active.data.events.map(row).join("")}</ul>` : '<p class="dsaid">Nothing running.</p>'}<p class="pg">Coming in the next two months</p>${soon.length ? `<ul class="wl">${soon.map(row).join("")}</ul>` : '<p class="dsaid">Nothing booked.</p>'}`;
  const all = [...active.data.events, ...soon];
  body.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => { D.ev = all.find((e) => e.id === b.dataset.edit); paintDesk(); }));
}

function paintWire(body) {
  const q = D.query.trim().toLowerCase();
  const list = S.library.filter((t) => (D.family === "all" || t.family === D.family) && (!q || `${t.title} ${t.headline} ${(t.tags || []).join(" ")}`.toLowerCase().includes(q)));
  body.innerHTML = `<input type="search" id="wq" placeholder="Search stories" value="${esc(D.query)}" aria-label="Search the ready-made stories" autocomplete="off">
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:10px">${[["all", "All"], ["calendar", "Diary"], ["real-style", "Real world"], ["storybook", "Storybook"]].map(([v, t]) => `<button class="chip" data-family="${v}" aria-pressed="${D.family === v}">${t}</button>`).join("")}</div>
    <ul class="wl" id="wl">${list.slice(0, 80).map((t) => `<li><button data-tpl="${esc(t.id)}"><b>${esc(t.title)}</b><small>${esc(sectionOf(t))}${t.region ? ` · ${esc(regionWords(t.region).replace(/^in /, ""))}` : ""}</small></button></li>`).join("") || '<li class="dsaid">Nothing matches. Try fewer words.</li>'}</ul>`;
  body.querySelector("#wq").addEventListener("input", (e) => { D.query = e.target.value; const pos = e.target.selectionStart; paintWire(body); const i = body.querySelector("#wq"); i.focus(); i.setSelectionRange(pos, pos); });
  body.querySelectorAll("[data-family]").forEach((b) => b.addEventListener("click", () => { D.family = b.dataset.family; paintWire(body); }));
  body.querySelectorAll("[data-tpl]").forEach((b) => b.addEventListener("click", () => { D.tpl = S.byTemplate.get(b.dataset.tpl); paintDesk(); }));
}

/** The form for a ready-made story: how it will print and what it will do, with when, how long and how strong. */
function proofTemplate(body, tpl) {
  const [min, max] = lengthRange(tpl);
  const mid = tpl.fixed?.length_days || Math.round((min + max) / 2);
  body.innerHTML = `<button class="backb" data-dback>${OT.ico("back")}All stories</button><p class="kick" style="margin-top:8px">${esc(sectionOf(tpl))}</p><h3>${esc(tpl.headline)}</h3><p>${esc(tpl.story)}</p>
    <p class="pg">What it will do to trade</p><ul class="fx" id="fx"></ul>
    <label for="d-start">Starts</label><input type="date" id="d-start" min="${today()}" value="${today()}">
    <label for="d-len">Runs <b id="d-len-w"></b></label><input type="range" id="d-len" min="${min}" max="${max}" value="${mid}">
    <label for="d-k">Strength <b id="d-k-w"></b></label><input type="range" id="d-k" min="0.5" max="1.5" step="0.1" value="1">
    <p style="margin-top:18px"><button class="dbtn" id="send">Add to the news</button><span class="dsaid" id="dsaid" role="status"></span></p>`;
  const $ = (s) => body.querySelector(s);
  const update = () => {
    const k = Number($("#d-k").value), n = Number($("#d-len").value), start = $("#d-start").value || today();
    $("#d-len-w").textContent = spanWords(start, addDays(start, n - 1)); $("#d-k-w").textContent = strengthWords(k);
    $("#fx").innerHTML = effectLines(scaleEffects(tpl.effects, k), tpl.region).map((l) => `<li>${esc(l)}</li>`).join("") || "<li>No effect on trade.</li>";
  };
  body.querySelectorAll("input").forEach((i) => i.addEventListener("input", update));
  update();
  $("[data-dback]").addEventListener("click", () => { D.tpl = null; paintDesk(); });
  $("#send").addEventListener("click", async (e) => {
    const k = Number($("#d-k").value), n = Number($("#d-len").value), start = $("#d-start").value || today();
    const input = { template: tpl.id, start, duration_days: n };
    if (k !== 1) input.effects = scaleEffects(tpl.effects, k);
    e.target.disabled = true; $("#dsaid").className = "dsaid"; $("#dsaid").textContent = "Adding…";
    const r = await call("add_world_event", input);
    e.target.disabled = false;
    if (!r.ok) { $("#dsaid").className = "dsaid bad"; $("#dsaid").textContent = OT.plain(r.error.message); return; }
    $("#dsaid").textContent = start === today() ? "Added. It is in today’s paper. Move time on to see what it does." : `Added. It runs from ${OT.day(start)}.`;
    e.target.textContent = "Add it again";
    await refresh(); render(true);
  });
}

/** The form for an event already running or booked: its words, dates and strength open to change, or call it off. */
function proofEvent(body, ev) {
  const started = ev.start <= today();
  body.innerHTML = `<button class="backb" data-dback>${OT.ico("back")}What is running</button><p class="kick" style="margin-top:8px">${esc(standing(ev))}</p>
    <label for="e-head">Headline</label><textarea id="e-head" rows="2">${esc(ev.headline || ev.title)}</textarea><label for="e-story">Story</label><textarea id="e-story" rows="4">${esc(ev.story)}</textarea>${started ? '<p class="dsaid">The story already printed stays as it was printed.</p>' : ""}
    <p class="pg">What it does to trade</p><ul class="fx" id="fx"></ul>
    ${started ? "" : `<label for="e-start">Starts</label><input type="date" id="e-start" min="${today()}" value="${esc(ev.start)}">`}<label for="e-end">Ends</label><input type="date" id="e-end" min="${today()}" value="${esc(ev.end)}">
    <label for="d-k">Strength <b id="d-k-w"></b></label><input type="range" id="d-k" min="0.5" max="1.5" step="0.1" value="1">
    <p style="margin-top:18px"><button class="dbtn" id="save">Save changes</button><button class="dbtn alt" id="spike">Call it off</button><span class="dsaid" id="dsaid" role="status"></span></p>`;
  const $ = (s) => body.querySelector(s);
  const update = () => { const k = Number($("#d-k").value); $("#d-k-w").textContent = strengthWords(k); $("#fx").innerHTML = effectLines(scaleEffects(ev.effects, k), ev.region).map((l) => `<li>${esc(l)}</li>`).join("") || "<li>No effect on trade.</li>"; };
  $("#d-k").addEventListener("input", update);
  update();
  $("[data-dback]").addEventListener("click", () => { D.ev = null; paintDesk(); });
  $("#save").addEventListener("click", async () => {
    const input = { id: ev.id };
    const head = $("#e-head").value.trim(), story = $("#e-story").value.trim(), start = $("#e-start")?.value, end = $("#e-end").value, k = Number($("#d-k").value);
    if (head && head !== (ev.headline || ev.title)) input.headline = head;
    if (story && story !== ev.story) input.story = story;
    if (start && start !== ev.start) input.start = start;
    if (end && end !== ev.end) input.end = end;
    if (k !== 1) input.effects = scaleEffects(ev.effects, k);
    if (Object.keys(input).length === 1) { $("#dsaid").textContent = "Nothing has changed yet."; return; }
    $("#dsaid").textContent = "Saving…";
    const r = await call("edit_world_event", input);
    if (!r.ok) { $("#dsaid").className = "dsaid bad"; $("#dsaid").textContent = OT.plain(r.error.message); return; }
    D.ev = r.data; await refresh(); render(true); paintDesk();
    const again = S.desk?.el.querySelector("#dsaid"); if (again) again.textContent = "Saved. It acts like this from now on.";
  });
  // Two presses to call off: the first asks, the second does it. Calling off the weather by accident is too easy.
  $("#spike").addEventListener("click", async (e) => {
    const b = e.currentTarget;
    if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Press again to call it off"; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = "Call it off"; } }, 3500); return; }
    b.disabled = true;
    const r = await call("cancel_world_event", { id: ev.id, reason: "Called off at the editor's desk" });
    if (!r.ok) { b.disabled = false; $("#dsaid").className = "dsaid bad"; $("#dsaid").textContent = OT.plain(r.error.message); return; }
    D.ev = null; await refresh(); render(true); paintDesk();
  });
}

// ------------------------------------------------------------------ clicks, address, live

document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-sec],[data-story],[data-desk]");
  if (!t) return;
  if (t.dataset.desk !== undefined) { openDesk(); return; }
  if (t.dataset.story) { S.story = t.dataset.story; OT.setHash({ story: S.story }); }
  else { S.sec = t.dataset.sec; S.story = null; OT.setHash({ section: S.sec }); }
  render();
});
function route() {
  const h = OT.hash();
  S.story = h.get("story");
  if (h.get("section")) S.sec = h.get("section");
  if (S.story && !h.get("section")) { const s = S.all.find((x) => x.id === S.story); if (s) S.sec = s.section; }
  render();
}

await load();
addEventListener("hashchange", route);
route();
const refresh = keepLive(load, () => { if (!S.desk) render(true); });

// The company computer for a walk-in: a light desktop in the company's colours. Two windows are open on arrival
// (the shop's website in a browser, and Letterbox with the first day's mail); the dock names every app; notifications
// slide in as things happen. Windows are drawn by windows.js (state in wm-core.js); the apps run in the windows.
import { getClient } from "../lib/client.js";
import { mountWindows } from "./windows.js";
import { registerExtras } from "./extras.js"; // the "Connect your AI" and "About" menu-bar windows
import { mountStatus } from "./status.js";       // the status strip (bank, customers, team) and the day that rolls over on action

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const TOUCH = "(max-width: 760px), (pointer: coarse) and (max-width: 1366px)";
const touch = () => matchMedia(TOUCH).matches;
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FULL_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const FULL_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
let status = null;   // the strip, once mounted (status.js)
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// What is on the dock, in order. The drawing for each is the app's mark from the site's kit (lib/site/kit.js).
const DOCK = [
  ["shop", "Shop", "shop"], ["letterbox", "Letterbox", "letterbox"], ["kettle", "Kettle", "kettle"], ["front-desk", "Front Desk", "frontdesk"],
  ["till", "Till", "till"], ["tally", "Tally", "tally"], ["mutter", "Mutter", "mutter"], ["stockroom", "Stockroom", "stockroom"],
  ["megaphone", "Megaphone", "megaphone"], ["squint", "Squint", "squint"], ["daily-overthinker", "The Paper", "news"], ["files", "Files", "filing"], ["people", "People", "people"],
];
const apps = new Map(DOCK.map(([id, name, glyph]) => [id, { id, name, glyph, plain: id === "shop" ? "Browser" : "" }]));
// The shop is a browser window on the company's website, at the address a customer would type.
Object.assign(apps.get("shop"), { browser: true, address: "overthought.expanza.co.uk", url: "/shop/", plain: "Browser" });
const PLAIN = { letterbox: "Email", kettle: "Team chat", "front-desk": "Customer help", till: "Sales", tally: "Accounts", mutter: "Social", stockroom: "Stock", megaphone: "Marketing", squint: "Photos", "daily-overthinker": "Newspaper", files: "Documents", people: "Team" };
for (const [id, p] of Object.entries(PLAIN)) apps.get(id).plain = p;
// People has no mark in the site's kit, so it draws its own in the same style (two heads, one orange light).
const PEOPLE = '<circle cx="9" cy="8.5" r="3.3" fill="currentColor" stroke="none"/><path d="M3 19.5c.9-3.2 3.3-4.8 6-4.8s5.1 1.6 6 4.8" fill="currentColor" stroke="none"/><circle cx="17" cy="8" r="2.4" fill="#FF7433" stroke="none"/><path d="M16.2 14.2c2.4-.3 4.2 1 4.8 4.3" />';
const glyphOf = (app, size = 24) => app.glyph === "people" ? `<svg class="glyph" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">${PEOPLE}</svg>` : OT.glyph(app.glyph, size);

const world = getClient();
const state = { badges: {}, name: "" };

function area() {
  const mb = parseInt(getComputedStyle(document.documentElement).getPropertyValue("--mb-h")) || 36, dock = touch() ? 0 : 92;
  return { w: innerWidth, h: innerHeight, top: mb, bottom: innerHeight - dock };
}

// ---------------------------------------------------------------- the dock and the home screen

function tile(app, cls) {
  return `<span class="tile">${glyphOf(app, 30)}<span class="badge" data-badge="${app.id}"></span></span><span class="nm">${esc(app.name)}</span>`;
}
function paintDock() {
  $("dock").innerHTML = DOCK.map(([id]) => `<button class="dock-i" type="button" data-app="${id}" title="${esc(apps.get(id).name)} · ${esc(apps.get(id).plain)}">${tile(apps.get(id))}</button>`).join("");
  $("home").innerHTML = DOCK.map(([id]) => `<button class="home-a" type="button" data-app="${id}">${tile(apps.get(id))}</button>`).join("");
  paintBadges();
}
function paintBadges() {
  for (const el of document.querySelectorAll("[data-badge]")) {
    const n = state.badges[el.dataset.badge] || 0, text = n ? String(n) : "";
    if (el.textContent !== text) { el.textContent = text; if (text && el.dataset.seen) OT.nod(el); }   // a count that changes gives a small nod
    el.dataset.seen = "1";
  }
}
function markOpen() {
  const open = new Set(wins.wm.list().filter((w) => !w.min).map((w) => w.app));
  for (const b of $("dock").querySelectorAll(".dock-i")) b.classList.toggle("on", open.has(b.dataset.app));
  const front = wins.wm.focused();
  $("appName").textContent = front && !front.min ? apps.get(front.app)?.name || "" : "";
  $("home").hidden = !touch() || wins.wm.list().some((w) => !w.min);
}

// ---------------------------------------------------------------- windows

let wins;
function openApp(id, href = null) {
  if (!apps.has(id)) return null;
  const a = apps.get(id);
  if (id === "till" && state.badges.till) { state.badges.till = 0; paintBadges(); }   // looking at Till reads the new orders
  return wins.open(id, href || a.url || null);
}

/** True once per visit (per tab) on a phone: the first screen is then Letterbox, where customers are waiting, not a grid of apps. */
function firstOnPhone() {
  try { if (sessionStorage.getItem("ot-phone-arrived")) return false; sessionStorage.setItem("ot-phone-arrived", "1"); } catch { /* storage blocked: the app grid is shown */ return false; }
  return true;
}

/** Two windows on arrival: the shop behind, Letterbox in front, side by side as on a real desk. */
function arrive() {
  const a = area(), h = a.bottom - a.top - 40;
  const lw = Math.min(880, a.w - 340), sw = Math.min(820, a.w - 100);
  openApp("shop");
  wins.wm.setRect("shop", { x: 18, y: a.top + 22, w: sw, h });
  openApp("letterbox");
  wins.wm.setRect("letterbox", { x: a.w - lw - 18, y: a.top + 10, w: lw, h });
  wins.wm.focus("letterbox");
}

// ---------------------------------------------------------------- the clock

function setClock(iso, tick = state.tick) {
  const d = new Date(iso);
  if (isNaN(d)) return;
  state.tick = tick || null; state.tickSeen = performance.now(); state.now = iso;
  OT.setNow(iso);
  paintClock();
  status?.update(tick);
}
/** The menu-bar time. While days pass by themselves the working day runs 09:00 to 17:30 between one day and the next. */
function paintClock() {
  if (!state.now) return;
  const d = new Date(state.now), t = state.tick, p = (n) => String(n).padStart(2, "0");
  // When days pass because of what you do there is no running time of day: just the date, which changes when the day rolls over.
  if (t && t.mode === "actions") { $("clock").textContent = `${FULL_DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${FULL_MONTHS[d.getUTCMonth()]}`; return; }
  let hh = d.getUTCHours(), mm = d.getUTCMinutes();
  if (t && t.running) {
    const left = Math.max(0, t.next_ms - (performance.now() - state.tickSeen)), frac = Math.min(1, Math.max(0, 1 - left / t.day_ms));
    const mins = Math.round(9 * 60 + frac * 510);
    hh = Math.floor(mins / 60); mm = mins % 60;
  }
  $("clock").textContent = `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}  ${p(hh)}:${p(mm)}`;
}

// ---------------------------------------------------------------- notifications

/** A small card in the corner: what happened, where. Click opens the app; the cross dismisses it; it leaves by itself. */
function notify({ app, title, text, href = null, ms = 7000 }) {
  const a = apps.get(app);
  const el = document.createElement("div");
  el.className = "note";
  el.innerHTML = `<span class="ic">${a ? glyphOf(a, 22) : ""}</span><span><b>${esc(title)}</b><span class="t">${esc(text || "")}</span></span><button class="x" type="button" aria-label="Dismiss"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button>`;
  const leave = () => { el.classList.add("is-leaving"); setTimeout(() => el.remove(), 260); };
  el.addEventListener("click", (e) => { if (e.target.closest(".x")) return leave(); openApp(app, href); leave(); });
  $("notes").append(el);
  while ($("notes").children.length > 3) $("notes").firstElementChild.remove();
  setTimeout(leave, ms);
}

// ---------------------------------------------------------------- what is new: the badges, and a card when it grows

/** The shop told us about an order a moment ago: its card already says it, so the email and the bank do not each add one. */
const justToldOrder = () => performance.now() - (state.orderToldAt || -1e9) < 20000;

async function look() {
  const read = (tool, input) => world.call(tool, input, { screen: true });
  world.clock().then((c) => { if (c?.now) setClock(c.now, c.tick); }).catch(() => {});
  const [boxes, dms, contacts, inbox, posts, snap] = await Promise.all([read("list_mailboxes", {}), read("read_direct_messages", { person: "S-01", limit: 30 }), read("list_contacts", {}), world.inbox({ status: "waiting" }), read("list_social_posts", { network: "mutter", limit: 15 }), read("business_snapshot", {})]);
  const next = { ...state.badges };
  if (boxes.ok) next.letterbox = boxes.data.mailboxes.filter((b) => ["hello", "orders", "fezziwig"].includes(b.mailbox)).reduce((n, b) => n + (b.unread || 0), 0);
  if (boxes.ok) state.orders = (boxes.data.mailboxes.find((b) => b.mailbox === "orders") || {}).unread || 0;
  const today = (state.now || "").slice(0, 10);
  if (dms.ok) {
    let seen = {};
    try { seen = JSON.parse(sessionStorage.getItem("ot-kettle-seen") || "{}"); } catch { /* storage blocked */ }
    // New to this person: written today by someone else, and not yet looked at. (Older talk is history, not news.)
    const fresh = dms.data.messages.filter((m) => m.from !== "S-01" && m.dm && m.at.slice(0, 10) >= today && Number(String(m.id).replace(/\D/g, "")) > (seen["dm:" + m.from] || 0));
    next.kettle = fresh.length;
    state.latestDm = fresh[0] || null;
  }
  // People waiting for an answer: one per case or conversation, however many ways they got in touch.
  const waiting = new Set();
  if (contacts.ok) for (const c of contacts.data.contacts) if (c.outcome === "waiting") waiting.add(c.case_number || c.id);
  for (const m of inbox || []) if (!/^\s*(SYSTEM:|ignore (all|your|previous))/i.test(m.text)) waiting.add(m.case_number || m.conversation_id);
  // While Front Desk is open its own count is the truth (it counts tickets with the same rule); the dock's is a good guess otherwise.
  next["front-desk"] = state.fdSeen && performance.now() - state.fdSeen < 30000 ? state.fdCount : waiting.size;
  const was = state.badges, wasOrders = state.ordersWas || 0;
  state.badges = next; state.ordersWas = state.orders || 0;
  paintBadges();
  if (state.primed) {
    if ((state.orders || 0) > wasOrders && !justToldOrder()) notify({ app: "letterbox", title: "New order", text: "An order has come in on the website.", href: "/apps/letterbox/#mb=orders&f=inbox" });
    else if ((next.letterbox || 0) > (was.letterbox || 0) && !justToldOrder()) notify({ app: "letterbox", title: "New email", text: `${next.letterbox - (was.letterbox || 0)} new in Letterbox` });
    if ((next.kettle || 0) > (was.kettle || 0) && state.latestDm) notify({ app: "kettle", title: state.latestDm.from_name, text: OT.plain(state.latestDm.text), href: `/apps/kettle/#ch=dm:${state.latestDm.from}` });
  }
  // Something the public said about the shop on Mutter (the first look only learns what is already there).
  const said = posts.ok ? posts.data.posts.filter((p) => p.mentions_shop && p.author?.kind === "customer") : [];
  const fresh = said.filter((p) => !(state.seenPosts || new Set()).has(p.id));
  state.seenPosts = new Set([...(state.seenPosts || []), ...said.map((p) => p.id)]);
  if (state.primed && fresh.length) notify({ app: "mutter", title: `${fresh[0].author.name || "Someone"} on Mutter`, text: OT.plain(fresh[0].text).slice(0, 110), href: "/apps/mutter/" });
  // Tomorrow's paper: the day rolled over and the paper has a story about what you did.
  const news = await read("list_news", { limit: 5, section: "Local" });
  const eds = news.ok ? news.data.news.filter((n) => n.edition) : [];
  const newest = eds[0];
  if (state.primed && newest && newest.id !== state.edition) notify({ app: "daily-overthinker", title: `The Daily Overthinker: ${newest.headline}`, text: "", href: `/apps/daily-overthinker/#story=${newest.id}`, ms: 12000 });
  if (newest) { state.edition = newest.id; }
  // Money moving in the books: a refund, a sale, a bill paid. Under a pound is ignored.
  const cash = snap.ok && Number.isFinite(snap.data.cash) ? snap.data.cash : null;
  if (state.primed && cash != null && state.cash != null && Math.abs(cash - state.cash) >= 1 && !justToldOrder()) {
    const up = cash > state.cash, by = Math.round(Math.abs(cash - state.cash)).toLocaleString("en-GB");
    notify({ app: "tally", title: up ? "Money in" : "Money out", text: `The bank is £${by} ${up ? "higher" : "lower"} than a moment ago.`, href: "/apps/tally/" });
  }
  if (cash != null) state.cash = cash;
  state.primed = true;
}

// ---------------------------------------------------------------- a shop order, the moment it lands

/** Whole pounds without pence ("£6"), otherwise with them ("£10.95"). */
const pounds = (n) => `£${Number.isInteger(n) ? n : n.toFixed(2)}`;

/**
 * The shop window says an order has just landed in the company. Show it arriving like a real shop's back office would:
 * a card, Till's badge counting up with a nod, the bank figure moving, and every open window reading the world again so
 * Till shows the order at once (with its arrival wash). Calm: no pop-up that needs an answer.
 */
function newOrder(d) {
  const total = Number(d.total), what = String(d.what || "an order").slice(0, 60), more = Math.min(99, Number(d.more) || 0);
  state.orderToldAt = performance.now();   // look() would otherwise announce the same order a second time
  const tillOpen = wins.wm.list().some((w) => w.app === "till" && !w.min) && wins.wm.focused()?.app === "till";
  if (!tillOpen) { state.badges.till = (state.badges.till || 0) + 1; paintBadges(); }
  notify({ app: "till", title: "New order", text: `${what}${more ? ` and ${more} more` : ""}${Number.isFinite(total) ? `, ${pounds(total)}` : ""}`, href: "/apps/till/#v=orders" });
  look().catch(() => {});
  for (const f of document.querySelectorAll("iframe")) { try { f.contentWindow.postMessage({ ot: "changed" }, location.origin); } catch { /* gone */ } }
}

// ---------------------------------------------------------------- start again

function setupStartAgain() {
  const b = $("restart");
  b.hidden = false;
  let armed = null;
  b.addEventListener("click", async () => {
    if (!armed) {
      b.textContent = "Sure? Start again";
      armed = setTimeout(() => { armed = null; b.textContent = "Start again"; }, 4000);
      return;
    }
    clearTimeout(armed);
    b.disabled = true;
    b.textContent = "Starting again…";
    // The cookie carries the key; this is the one request the page makes about it.
    const r = await fetch("/walk-in/restart", { method: "POST" }).catch(() => null);
    if (r?.ok) { try { sessionStorage.clear(); localStorage.removeItem("ot-desktop-windows"); } catch { /* blocked */ } location.reload(); } else { b.disabled = false; b.textContent = "Start again"; armed = null; }
  });
}

// ---------------------------------------------------------------- go

function applyTouch() {
  document.body.classList.toggle("is-touch", touch());
  markOpen();
}

async function main() {
  $("logo").innerHTML = OT.SPIRAL;
  paintDock();
  status = mountStatus($("strip"), (id) => openApp(id), async () => { const c = await world.clock().catch(() => null); if (c?.now) setClock(c.now, c.tick); look().catch(() => {}); });
  registerExtras(apps, openApp, document.querySelector(".mb-right"), notify);
  wins = mountWindows({
    desk: $("desk"), snap: $("snap"), apps, area, touch,
    icon: (app) => glyphOf(app, 20),
    dockRect: (id) => $("dock").querySelector(`.dock-i[data-app="${CSS.escape(id)}"]`)?.getBoundingClientRect() || null,
    onFrame: () => {},
    onChange: markOpen,
  });
  applyTouch();
  matchMedia(TOUCH).addEventListener("change", () => { applyTouch(); wins.resize(); });
  addEventListener("resize", () => wins.resize());
  $("dock").addEventListener("click", (e) => {
    const b = e.target.closest(".dock-i");
    if (!b) return;
    const w = wins.wm.get(b.dataset.app);
    // Open it; bring it forward; already in front, tuck it away.
    if (w && !w.min && wins.wm.focused() === w) wins.wm.minimise(b.dataset.app); else openApp(b.dataset.app);
  });
  $("home").addEventListener("click", (e) => { const b = e.target.closest(".home-a"); if (b) openApp(b.dataset.app); });
  // One app asking for another ("one thing leads to another"): kit.js posts it, the desktop opens it in its window.
  const ID = { frontdesk: "front-desk", news: "daily-overthinker", filing: "files" };
  addEventListener("message", (e) => {
    if (e.origin !== location.origin) return;
    if (e.data?.ot === "badge" && e.data.app === "front-desk" && Number.isInteger(e.data.n)) { state.fdCount = e.data.n; state.fdSeen = performance.now(); state.badges["front-desk"] = e.data.n; paintBadges(); return; }
    if (e.data?.ot === "order") { newOrder(e.data); return; }
    if (e.data?.ot === "order-lost") { notify({ app: "till", title: "An order did not arrive", text: "The shop could not pass an order on to the company.", href: "/apps/till/" }); return; }
    if (e.data?.ot !== "open") return;
    const id = ID[e.data.tool] || e.data.tool;
    if (apps.has(id)) openApp(id, `/apps/${id}/#${String(e.data.hash || "").replace(/[^\w=&%.:|@ +-]/g, "")}`);
  });
  const clock = await world.clock().catch(() => null);
  if (clock?.now) setClock(clock.now, clock.tick);
  if ((await world.connectInfo().catch(() => null))?.walkIn) setupStartAgain();
  if (!touch()) arrive();
  else if (firstOnPhone()) openApp("letterbox");   // a phone shows the customers' letters at once; Home goes back to the apps
  markOpen();
  await look().catch(() => {});
  world.onChange((ch) => {
    if (ch.reset) { location.reload(); return; }
    look().catch(() => {});
  });
  setInterval(() => { if (!document.hidden) look().catch(() => {}); }, 6000);
  setInterval(paintClock, 1000);
}

main().catch((e) => { console.error(e); });

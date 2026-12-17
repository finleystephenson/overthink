// People, in one place for every app: who can be written to, a "To" box that suggests them as you type, and the small
// contact card that opens from any name or picture. Everyone is read from the company's own records (customers, the team,
// suppliers, the shared boxes); nothing outside the sandbox can be written to.
//
//   const people = createPeople(world);                       // world = getClient()
//   people.suggest(inputEl, { onPick, multi })                 // suggestions under a text box; arrows + Enter pick one
//   await people.resolve("Mr Toad, mo@x.com")                  // -> { to: ["toad@..."], unknown: ["mo@x.com"] }
//   people.cards(document)                                     // any [data-person="Name"] opens the card on click
//
// A card's buttons ask the desktop to open the other app (OT.open): Email, Message, Tickets, Orders.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const HOST = "overthought.example";

// The team: job, who they report to, the book they come from, and (for five) a photo from /apps/lib/site/photos/.
export const TEAM = [
  { id: "S-01", name: "Mr Fezziwig", job: "Manager", box: "fezziwig", book: "A Christmas Carol", photo: "fezziwig-sock.jpg" },
  { id: "S-02", name: "Ebenezer Scrooge", job: "Finance", box: "scrooge", book: "A Christmas Carol", boss: "Mr Fezziwig", photo: "scrooge-receipts.jpg" },
  { id: "S-03", name: "Bob Cratchit", job: "Bookkeeping", box: "cratchit", book: "A Christmas Carol", boss: "Ebenezer Scrooge", photo: "cratchit-asleep.jpg" },
  { id: "S-04", name: "Phileas Fogg", job: "Deliveries and dispatch", box: "fogg", book: "Around the World in Eighty Days", boss: "Mr Fezziwig" },
  { id: "S-05", name: "Mole", job: "Stock room", box: "mole", book: "The Wind in the Willows", boss: "Phileas Fogg" },
  { id: "S-06", name: "Mrs Hudson", job: "Customer service lead", box: "hudson", book: "The Sherlock Holmes stories", boss: "Mr Fezziwig", photo: "hudson-tea.jpg" },
  { id: "S-07", name: "Sam Weller", job: "Customer service", box: "weller", book: "The Pickwick Papers", boss: "Mrs Hudson" },
  { id: "S-08", name: "Esther Summerson", job: "Customer service", box: "summerson", book: "Bleak House", boss: "Mrs Hudson" },
  { id: "S-09", name: "Robinson Crusoe", job: "Buying", box: "crusoe", book: "Robinson Crusoe", boss: "Mr Fezziwig" },
  { id: "S-10", name: "Mr Toad", job: "Marketing", box: "toad", book: "The Wind in the Willows", boss: "Mr Fezziwig", photo: "toad-megaphone.jpg" },
  { id: "S-11", name: "Hephaestus", job: "Fix Club bench", box: "hephaestus", book: "The Iliad", boss: "Mr Fezziwig" },
];
// The shared boxes people write to as a group.
export const SHARED = [
  { box: "hello", name: "hello@", job: "Customers write here" }, { box: "orders", name: "orders@", job: "Order and dispatch notes" },
  { box: "suppliers", name: "suppliers@", job: "Suppliers and purchase orders" }, { box: "accounts", name: "accounts@", job: "Invoices and payments" },
  { box: "press", name: "press@", job: "Press and partnerships" },
];
const addrOf = (box) => `${box}@${HOST}`;
const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const words = (s) => String(s || "").toLowerCase().split(/[^a-z0-9@.]+/).filter(Boolean);
const hits = (hay, q) => { const h = String(hay).toLowerCase(); return words(q).every((w) => h.includes(w)); };

export function createPeople(world) {
  const read = (tool, input) => world.call(tool, input, { screen: true });
  let suppliers = null, books = null;
  const customers = new Map();   // email -> person

  const staffPerson = (t) => ({ kind: "staff", id: t.id, name: t.name, line: t.job, email: addrOf(t.box), box: t.box, book: t.book, boss: t.boss, photo: t.photo });
  const sharedPerson = (s) => ({ kind: "box", id: s.box, name: s.name, line: s.job, email: addrOf(s.box), box: s.box });
  const customerPerson = (c) => ({ kind: "customer", id: c.id, name: c.name, email: c.email, orders: c.orders || 0, joined: c.joined, line: `Customer, ${c.orders || 0} ${c.orders === 1 ? "order" : "orders"}` });

  async function loadSuppliers() {
    if (!suppliers) {
      const r = await read("list_suppliers", {});
      suppliers = (r.ok ? r.data.suppliers : []).map((s) => ({ kind: "supplier", id: s.id, name: s.name, line: `Supplier${s.products?.length ? `, ${s.products.map((p) => p.replace(/-/g, " ")).slice(0, 2).join(" and ")}` : ""}`, email: `hello@${slug(s.name)}.example`, town: s.town }));
    }
    return suppliers;
  }
  async function loadBooks() {
    if (!books) books = await fetch("/apps/lib/site-kit/books.json").then((r) => r.json()).catch(() => ({}));
    return books;
  }
  const remember = (list) => { for (const p of list) if (p.kind === "customer") customers.set(p.email.toLowerCase(), p); return list; };

  /** Everyone matching what has been typed: the team and the boxes first, then suppliers, then customers. */
  async function find(q, limit = 7, only = null) {
    q = String(q || "").trim();
    const local = [...TEAM.map(staffPerson), ...(only ? [] : SHARED.map(sharedPerson))].filter((p) => !q || hits(`${p.name} ${p.line} ${p.email}`, q));
    if (!q || only === "staff") return local.slice(0, limit);
    const [sup, cus] = await Promise.all([loadSuppliers(), read("list_customers", { search: q, limit: 40 })]);
    const s = sup.filter((p) => hits(`${p.name} ${p.line} ${p.email}`, q));
    // Names that start with what was typed come first (a colleague, then the others), then names with the word inside.
    const first = String(q).toLowerCase(), rank = (p) => (p.name.toLowerCase().startsWith(first) ? 0 : p.name.toLowerCase().split(/\s+/).some((w) => w.startsWith(first.split(/\s+/)[0])) ? 1 : 2);
    const c = remember(cus.ok ? cus.data.customers.map(customerPerson) : []).sort((a, b) => rank(a) - rank(b));
    return [...local, ...s, ...c].slice(0, limit);
  }

  /** One name or address, turned into a person who is really in the company's records (or null). */
  async function lookup(token) {
    token = String(token || "").trim().replace(/^.*<|>$/g, "").trim();
    if (!token) return null;
    const t = token.toLowerCase();
    const near = [...TEAM.map(staffPerson), ...SHARED.map(sharedPerson)].find((p) => p.email === t || p.name.toLowerCase() === t || `${p.box}@` === t || p.box === t);
    if (near) return near;
    const sup = (await loadSuppliers()).find((p) => p.email === t || p.name.toLowerCase() === t);
    if (sup) return sup;
    if (customers.has(t)) return customers.get(t);
    const r = await read("list_customers", { search: token, limit: 8 });
    const list = remember(r.ok ? r.data.customers.map(customerPerson) : []);
    return list.find((p) => p.email.toLowerCase() === t || p.name.toLowerCase() === t) || null;
  }

  /** "Mr Toad, jo@x.com" -> the addresses that exist, and the words that matched nobody. */
  async function resolve(text) {
    const parts = String(text || "").split(/[,;]/).map((x) => x.trim()).filter(Boolean);
    const found = await Promise.all(parts.map(lookup));
    return { to: found.filter(Boolean).map((p) => p.email), people: found.filter(Boolean), unknown: parts.filter((_, i) => !found[i]) };
  }

  // ------------------------------------------------------------ suggestions under a text box

  /** Suggests people under a text box as the last word is typed. onPick(person) runs when one is chosen. */
  function suggest(input, { onPick = null, multi = true, only = null } = {}) {
    const box = document.createElement("div");
    box.className = "pp-list"; box.setAttribute("role", "listbox"); box.hidden = true;
    input.setAttribute("role", "combobox"); input.setAttribute("aria-autocomplete", "list"); input.setAttribute("autocomplete", "off");
    (input.parentElement.style.position ? input.parentElement : (input.parentElement.style.position = "relative", input.parentElement)).append(box);
    let items = [], at = -1, seq = 0, timer;
    const token = () => (multi ? input.value.split(/[,;]/).pop() : input.value).trim();
    const close = () => { box.hidden = true; at = -1; input.setAttribute("aria-expanded", "false"); };
    function paint() {
      box.innerHTML = items.length ? items.map((p, i) => `<div class="pp-item${i === at ? " on" : ""}" role="option" data-i="${i}" aria-selected="${i === at}">${avatar(p, 30)}<span class="pp-t"><b>${esc(p.name)}</b><span>${esc(p.line)}</span></span><span class="pp-a">${esc(p.email)}</span></div>`).join("")
        : `<div class="pp-none">No one here by that name.</div>`;
      box.hidden = false; input.setAttribute("aria-expanded", "true");
    }
    function pick(p) {
      if (multi) { const keep = input.value.split(/[,;]/).slice(0, -1).map((x) => x.trim()).filter(Boolean); input.value = [...keep, p.email].join(", ") + ", "; } else input.value = p.email;
      close(); input.focus(); input.dispatchEvent(new Event("input", { bubbles: true }));
      if (onPick) onPick(p);
    }
    input.addEventListener("input", () => {
      clearTimeout(timer);
      const q = token(), mine = ++seq;
      if (!q) { close(); return; }
      timer = setTimeout(async () => { const got = await find(q, 7, only); if (mine !== seq) return; items = got; at = got.length ? 0 : -1; paint(); }, 120);
    });
    if (only) input.addEventListener("focus", async () => { if (!input.value) { items = await find("", 7, only); at = 0; paint(); } });
    input.addEventListener("keydown", (e) => {
      if (box.hidden) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (items.length) { at = (at + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length; paint(); box.querySelector(".on")?.scrollIntoView({ block: "nearest" }); } }
      else if ((e.key === "Enter" || e.key === "Tab") && at >= 0 && items[at]) { e.preventDefault(); pick(items[at]); }
      else if (e.key === "Escape") { e.stopPropagation(); close(); }
    });
    box.addEventListener("pointerdown", (e) => { const it = e.target.closest(".pp-item"); if (it) { e.preventDefault(); pick(items[Number(it.dataset.i)]); } });
    input.addEventListener("blur", () => setTimeout(close, 120));
  }

  // ------------------------------------------------------------ the contact card

  function avatar(p, size) {
    const initials = String(p.name).replace(/^(Mr|Mrs|Miss|Ms|Dr|Sir|Lady|The|Lord)\s+/i, "").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
    return `<span class="pp-av" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px;background:${OT.tint ? OT.tint(p.name) : "#E3E6EB"}">${esc(initials || "?")}</span>`;
  }

  let card = null, anchor = null;
  function closeCard() { if (card) { card.remove(); card = null; anchor = null; } }
  async function personByName(name) {
    const t = TEAM.find((x) => x.name.toLowerCase() === String(name).toLowerCase());
    if (t) return staffPerson(t);
    const sh = SHARED.find((x) => x.name.toLowerCase() === String(name).toLowerCase());
    if (sh) return sharedPerson(sh);
    const r = await read("list_customers", { search: name, limit: 8 });
    const list = remember(r.ok ? r.data.customers.map(customerPerson) : []);
    return list.find((p) => p.name.toLowerCase() === String(name).toLowerCase()) || (await loadSuppliers()).find((p) => p.name.toLowerCase() === String(name).toLowerCase()) || null;
  }
  async function show(el) {
    if (anchor === el) { closeCard(); return; }
    closeCard(); anchor = el;
    const name = el.dataset.person;
    const p = await personByName(name);
    if (anchor !== el) return;
    const b = await loadBooks();
    const book = p && (p.book || (p.kind === "customer" && b[p.name]));
    card = document.createElement("div");
    card.className = "pp-card"; card.setAttribute("role", "dialog"); card.setAttribute("aria-label", name);
    const first = String(name).split(/\s+/).pop();
    const lines = !p ? [] : p.kind === "customer" ? [`Customer since ${esc(OT.day ? OT.day(p.joined) : p.joined)}`, `${p.orders} ${p.orders === 1 ? "order" : "orders"}`]
      : p.kind === "staff" ? [esc(p.job), p.boss ? `Reports to ${esc(p.boss)}` : "Runs the shop"] : [esc(p.line)];
    const pic = p && p.photo ? `<span class="pp-photo"><img src="/apps/lib/site/photos/${esc(p.photo)}" alt=""></span>` : "";
    const acts = !p ? "" : p.kind === "customer"
      ? `<button data-a="mail">Email</button><button data-a="tickets">Tickets</button><button data-a="orders">Orders</button>`
      : p.kind === "staff" ? `<button data-a="mail">Email</button><button data-a="dm">Message</button>` : `<button data-a="mail">Email</button>`;
    card.innerHTML = `<div class="pp-head">${pic || avatar(p || { name }, 52)}<span class="pp-t"><b>${esc(name)}</b>${lines.map((l) => `<span>${l}</span>`).join("")}</span></div>${p ? `<div class="pp-mail">${esc(p.email)}</div>` : `<div class="pp-mail">Nothing more is known about ${esc(first)}.</div>`}${acts ? `<div class="pp-acts">${acts}</div>` : ""}${book ? `<div class="pp-book">From ${esc(book)}</div>` : ""}`;
    document.body.append(card);
    const r = el.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    card.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.left))}px`;
    card.style.top = `${r.bottom + 8 + h > innerHeight ? Math.max(8, r.top - h - 8) : r.bottom + 8}px`;
    card.addEventListener("click", (e) => {
      const a = e.target.closest("button")?.dataset.a;
      if (!a || !p) return;
      if (a === "mail") OT.open("letterbox", { to: p.email });
      if (a === "dm") OT.open("kettle", { ch: `dm:${p.id}` });
      if (a === "tickets") OT.open("frontdesk", { customer: p.id });
      if (a === "orders") OT.open("letterbox", { q: p.name });
      closeCard();
    });
  }

  /** Any element marked data-person="Name" (a name or a picture) opens the card on click, Enter or Space. */
  function cards(root = document) {
    root.addEventListener("click", (e) => { const el = e.target.closest("[data-person]"); if (el) { e.preventDefault(); e.stopPropagation(); show(el); } else if (card && !card.contains(e.target)) closeCard(); }, true);
    root.addEventListener("keydown", (e) => { if (e.key === "Escape") closeCard(); });
    addEventListener("blur", closeCard); addEventListener("scroll", closeCard, true);
  }

  return { find, lookup, resolve, suggest, cards, show, closeCard, TEAM, SHARED };
}

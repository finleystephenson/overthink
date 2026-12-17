// Files: the company's documents, in the look of the site's Files page (lib/site) on live data. Shelves by kind,
// a page set for reading, search across titles and text, and writing: a new document, a change, or marking one out
// of date (save_document). What you see is what your job may read (search_documents, get_document).
// Address bar: #doc=DOC-12 (the old ?doc= form still opens the same document).
import { plainText } from "../lib/plain.js";
import { world, syncClock, keepLive, call, read } from "../lib/site-kit/live.js";
import { createPeople } from "../lib/site-kit/people.js";
// Any name or picture marked data-person opens the small contact card (one shared piece: lib/site-kit/people.js).
createPeople(world).cards(document);

const OT = window.OT, esc = OT.esc, $ = (id) => document.getElementById(id);

const SHELF = [["policy", "Policies"], ["procedure", "Procedures"], ["guide", "Guides"], ["handbook", "Staff handbook"], ["supplier agreement", "Supplier agreements"], ["product sheet", "Product sheets"], ["price list", "Price lists"], ["meeting note", "Meeting notes"], ["company history", "Company history"], ["note", "Notes"], ["supplier email", "Letters"]];
const WRITABLE = ["procedure", "policy", "guide", "note", "meeting note", "product sheet", "supplier agreement", "handbook"];
const ROLE_WORDS = { support_agent: "customer service", support_lead: "the help desk lead", warehouse: "dispatch", buyer: "buying", finance: "finance", marketing: "marketing", manager: "the manager", technician: "the Fix Club", coordinator: "bookings" };
const cap = (s) => String(s || "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

const S = { docs: [], q: "", open: { policy: true, procedure: true, guide: true }, cur: null, doc: null, said: null };

/** Who may read a document, in plain words. */
function accessWords(a) {
  if (a === "public") return "Anyone, customers too";
  if (a === "staff" || !a) return "Everyone who works here";
  return `Only ${a.map((r) => ROLE_WORDS[r] || cap(r)).join(", ")} (and the manager)`;
}

// ------------------------------------------------------------------ a small, safe Markdown reader

const inline = (s) => s.replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])[*_]([^*_]+)[*_](?=[\s).,;:!?]|$)/g, "$1<i>$2</i>").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");

/** Markdown to HTML for the papers: headings, paragraphs, lists, tables, quotes, bold, italics. The text is escaped first, so it can never become markup of its own. */
function markdown(md, skipTitle) {
  // The extra "#": plainText drops one "#" before a space (a stray code marker), so each heading gets one to spare.
  const lines = esc(plainText(String(md || "").replace(/^(#{1,4}) /gm, "$1# ")).replace(/\r/g, "")).split("\n");
  const out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    const h = l.match(/^(#{1,4})\s+(.*)$/);
    if (h) { if (skipTitle && i === 0 && h[1].length === 1) { i++; continue; } const n = Math.min(3, h[1].length + 1); out.push(`<h${n}>${inline(h[2])}</h${n}>`); i++; continue; }
    if (/^\s*\|/.test(l)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) { rows.push(lines[i]); i++; }
      const cells = (r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => inline(c.trim()));
      const body = rows.filter((r) => !/^\s*\|[\s:|-]+\|\s*$/.test(r));
      out.push(`<table><thead><tr>${cells(body[0]).map((c) => `<th>${c}</th>`).join("")}</tr></thead><tbody>${body.slice(1).map((r) => `<tr>${cells(r).map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(l)) {
      const ordered = /^\s*\d+\./.test(l), items = [];
      while (i < lines.length && /^\s*([-*]|\d+\.)\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*([-*]|\d+\.)\s+/, "")); i++; }
      out.push(`<${ordered ? "ol" : "ul"}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`);
      continue;
    }
    if (/^&gt;\s?/.test(l)) {
      const q = [];
      while (i < lines.length && /^&gt;\s?/.test(lines[i])) { q.push(lines[i].replace(/^&gt;\s?/, "")); i++; }
      out.push(`<blockquote>${inline(q.join(" "))}</blockquote>`);
      continue;
    }
    const para = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,4}\s|\s*\||\s*([-*]|\d+\.)\s+|&gt;)/.test(lines[i])) { para.push(lines[i]); i++; }
    out.push(`<p>${inline(para.join(" "))}</p>`);
  }
  return out.join("");
}

// ------------------------------------------------------------------ loading and drawing

async function load() {
  await syncClock();
  const r = await read("search_documents", { limit: 200, ...(S.q ? { query: S.q } : {}) });
  S.docs = r.ok ? r.data.documents : [];
  S.error = r.ok ? null : r.error;
  S.docs.sort((a, b) => (a.kind === "meeting note" && b.kind === "meeting note" ? (a.written_at < b.written_at ? 1 : -1) : a.title.localeCompare(b.title)));
}

function tree() {
  const extra = [...new Set(S.docs.map((d) => d.kind))].filter((k) => !SHELF.some(([x]) => x === k)).map((k) => [k, cap(k)]);
  $("tree").innerHTML = [...SHELF, ...extra].map(([kind, label]) => {
    const list = S.docs.filter((d) => d.kind === kind);
    if (!list.length) return "";
    const isOpen = !!S.q || S.open[kind];
    return `<button class="shelf" data-shelf="${esc(kind)}" aria-expanded="${isOpen}"><svg class="ico car" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>${esc(label)}<span class="n">${list.length}</span></button>${isOpen ? list.map((d) => `<button class="docl${S.cur === d.id ? " on" : ""}" data-doc="${esc(d.id)}">${esc(OT.plain(d.title))}</button>`).join("") : ""}`;
  }).join("") || `<p style="padding:20px;color:var(--ink-2)">${S.error ? esc(S.error.message) : S.q ? `Nothing you may read says “${esc(S.q)}”.` : "Nothing here."}</p>`;
}

function page() {
  const d = S.doc;
  if (!d) { $("page").innerHTML = `<div class="bar"><button class="iconbtn menu" id="menu" aria-label="Documents">${OT.ico("menu")}</button><span class="sp">Files</span></div><div class="doc"><div class="meta">Pick a document to read it. You see what your job may read.</div></div>`; return; }
  const kind = (SHELF.find((s) => s[0] === d.kind) || [, cap(d.kind)])[1];
  $("page").innerHTML = `<div class="bar"><button class="iconbtn menu" id="menu" aria-label="Documents">${OT.ico("menu")}</button><span class="sp">${esc(kind)} / ${esc(OT.plain(d.title))}</span>
    ${`<button class="btn" id="stale">${d.status === "out_of_date" ? "Mark as current" : "Mark out of date"}</button><button class="btn" id="edit">${OT.ico("edit")}Edit</button>`}</div>
    <article class="doc"><div class="kind">${esc(kind.replace(/s$/, ""))}${d.status === "out_of_date" ? '<span class="pill">Out of date</span>' : ""}</div><h1>${esc(OT.plain(d.title))}</h1>
    <div class="meta">${d.written_at ? `Written ${OT.day(d.written_at)}` : "Kept up to date"}${d.edited_at ? ` · changed here by ${esc(ROLE_WORDS[d.edited_by] || cap(d.edited_by))}` : ""} · Who can read it: ${esc(accessWords(d.access))}</div>
    ${S.said ? `<p class="said ${S.said.tone}" role="status">${esc(S.said.text)}</p>` : ""}${markdown(d.body, true)}</article>`;
  $("page").scrollTop = 0;
}

async function openDoc(id) {
  const r = await read("get_document", { id });
  if (!r.ok) { S.doc = null; S.cur = null; $("page").innerHTML = `<div class="bar"><button class="iconbtn menu" id="menu" aria-label="Documents">${OT.ico("menu")}</button><span class="sp">Files</span></div><article class="doc"><h1>${r.error.code === "forbidden" ? "Your job may not read this one." : "That document has gone."}</h1></article>`; return; }
  S.doc = r.data; S.cur = id; S.open[r.data.kind] = true;
  OT.setHash({ doc: id });
  side(false); tree(); page();
}

/** Writing a new document or changing one, in the page. */
function editor(d) {
  const access = d ? d.access : "staff";
  $("page").innerHTML = `<div class="bar"><button class="iconbtn menu" id="menu" aria-label="Documents">${OT.ico("menu")}</button><span class="sp">${d ? "Changing a document" : "A new document"}</span></div>
    <form class="fed" id="eform"><h1>${d ? esc(OT.plain(d.title)) : "A new document"}</h1>
    <label>Title<input name="title" required maxlength="160" value="${esc(d?.title || "")}"></label>
    <div class="row2"><label>Kind<select name="kind">${WRITABLE.map((k) => `<option value="${esc(k)}"${(d?.kind || "procedure") === k ? " selected" : ""}>${esc(cap(k))}</option>`).join("")}</select></label>
    <label>Who can read it<select name="access"><option value="staff"${access === "staff" ? " selected" : ""}>Everyone who works here</option><option value="public"${access === "public" ? " selected" : ""}>Anyone, customers too</option>${Object.keys(ROLE_WORDS).map((r) => `<option value="${esc(r)}"${Array.isArray(access) && access.length === 1 && access[0] === r ? " selected" : ""}>Only ${esc(ROLE_WORDS[r])}</option>`).join("")}${Array.isArray(access) && access.length > 1 ? `<option value="${esc(access.join(","))}" selected>${esc(accessWords(access))}</option>` : ""}</select></label></div>
    <label>Text (a line starting with # is a heading, - is a list)<textarea name="body" required>${esc(d?.body || "")}</textarea></label>
    <div class="go"><button class="btn on" type="submit">${d ? "Save the change" : "Save it"}</button><button class="btn" type="button" id="cancel">Cancel</button><span class="said" id="said" role="status"></span></div></form>`;
  $("cancel").onclick = () => (d ? openDoc(d.id) : page());
  $("eform").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = new FormData(e.target), btn = e.target.querySelector("[type=submit]");
    btn.disabled = true;
    const input = { title: f.get("title"), body: f.get("body"), kind: f.get("kind"), access: f.get("access") };
    if (d) input.id = d.id;
    const r = await call("save_document", input);
    if (!r.ok) { btn.disabled = false; $("said").className = "said bad"; $("said").textContent = OT.plain(r.error.message); return; }
    S.said = { text: d ? "Saved. Anyone who searches finds the new words." : "Saved in Files.", tone: "ok" };
    await load(); await openDoc(r.data.id); S.said = null;
  });
  $("eform").querySelector("input").focus();
}

function side(on) { $("side").classList.toggle("on", on); $("scrim").classList.toggle("on", on); }

document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-shelf],[data-doc],#edit,#menu,#stale,#newdoc");
  if (!t) { if (e.target.id === "scrim") side(false); return; }
  if (t.id === "menu") { side(true); return; }
  if (t.id === "newdoc") { S.cur = null; S.doc = null; side(false); tree(); editor(null); return; }
  if (t.id === "edit") { editor(S.doc); return; }
  if (t.id === "stale") {
    t.disabled = true;
    const d = S.doc;
    const r = await call("save_document", { id: d.id, status: d.status === "out_of_date" ? "current" : "out_of_date" });
    S.said = r.ok ? { text: r.data.status === "out_of_date" ? "Marked out of date. Nobody will be quoted it now." : "Marked current.", tone: "ok" } : { text: r.error.message, tone: "bad" };
    await load(); await openDoc(d.id); S.said = null;
    return;
  }
  if (t.dataset.shelf) { S.open[t.dataset.shelf] = !S.open[t.dataset.shelf]; tree(); return; }
  if (t.dataset.doc) openDoc(t.dataset.doc);
});

let timer = null;
$("q").addEventListener("input", (e) => { clearTimeout(timer); timer = setTimeout(async () => { S.q = e.target.value.trim(); await load(); tree(); }, 250); });
addEventListener("keydown", (e) => { if (e.key === "/" && !e.target.closest?.("input, textarea, select")) { e.preventDefault(); $("q").focus(); } });

$("brand").innerHTML = `${OT.glyph("filing", 26)}Files`; $("si").innerHTML = OT.ico("search");
$("newdoc").innerHTML = `${OT.ico("plus")}New document`;
await load();
// The old address form ?doc=KB-0001 (from the Filing Cabinet days) opens the same document.
const asked = OT.hash().get("doc") || new URLSearchParams(location.search).get("doc");
tree();
if (asked) await openDoc(asked); else {
  const first = S.docs.find((d) => d.kind === "guide") || S.docs[0];
  if (first) await openDoc(first.id); else page();
}
addEventListener("hashchange", () => { const id = OT.hash().get("doc"); if (id && id !== S.cur) openDoc(id); });

// Redraw when the world changes, unless someone is writing.
keepLive(load, () => { if (!document.getElementById("eform")) { tree(); } });

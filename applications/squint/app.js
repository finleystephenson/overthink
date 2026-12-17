// Squint: the shop's picture account, in the look of the site's Squint page (lib/site) on live data. The shop's
// photographs in a grid, each opening onto its comments; what customers posted about the shop; messages. Real tool
// calls: list_social_posts, create_social_post (a product picture and a caption), reply_social_post, like_social_post,
// list_social_messages, send_social_message, list_post_pictures.
// Address bar: #view=home|profile|tagged|messages, #post=SP-002755.
import { readNetwork, childrenOf } from "../lib/social.js";
import { world, syncClock, keepLive, call, read } from "../lib/site-kit/live.js";
import { createPeople } from "../lib/site-kit/people.js";
import { loadPhotos } from "../lib/site-kit/photos.js";
// Any name or picture marked data-person opens the small contact card (one shared piece: lib/site-kit/people.js).
createPeople(world).cards(document);

const OT = window.OT, esc = OT.esc, $ = (id) => document.getElementById(id);
const NET = "squint", CAPTION_MAX = 2200;

const S = {
  posts: [], byId: new Map(), kids: new Map(), shop: [], tagged: [],
  view: "profile", post: null, liked: {}, pictures: [], pick: null,
  convos: [], thread: null, msgs: [], compose: false, said: "", following: true,
};

/** A post's picture: the branded render the shop posted (a path like img/branded/blip.jpg). */
const img = (p) => `/${String(p.image).replace(/^\//, "")}`;
const comments = (p) => S.kids.get(p.id) || [];
const handleOf = (a) => a.handle || (a.kind === "company" ? "overthoughtco" : a.name);

async function load() {
  await syncClock();
  const [net, dms] = await Promise.all([readNetwork(world, NET, { maxPages: 4 }), read("list_social_messages", { network: NET, limit: 60 })]);
  if (net.ok) {
    S.posts = net.records.sort((a, b) => (a.at < b.at ? 1 : -1));
    S.byId = new Map(S.posts.map((p) => [p.id, p]));
    S.kids = childrenOf(S.posts);
    S.shop = S.posts.filter((p) => p.author.kind === "company" && p.kind === "post" && p.image);
    S.tagged = S.posts.filter((p) => p.author.kind === "customer" && p.kind === "post");
  }
  S.convos = dms.ok ? dms.data.conversations : [];
  if (S.thread) { const r = await read("list_social_messages", { thread: S.thread }); S.msgs = r.ok ? r.data.messages : []; }
}

// ------------------------------------------------------------------ pieces

function nav() {
  const items = [["home", "home", "Home"], ["profile", "grid", "Profile"], ["messages", "mail", "Messages"]];
  $("nav").innerHTML = `<div class="brand">${OT.glyph("squint", 28)}<span>Squint</span></div>` + items.map((i) => `<button class="nb${S.view === i[0] || (i[0] === "profile" && S.view === "tagged") ? " on" : ""}" data-view="${i[0]}">${OT.ico(i[1])}<span>${i[2]}</span></button>`).join("") + `<button class="nb" data-new>${OT.ico("plus")}<span>New post</span></button>`;
  $("bottom").innerHTML = items.map((i) => `<button data-view="${i[0]}" aria-label="${i[2]}">${OT.ico(i[1])}</button>`).join("") + `<button data-new aria-label="New post">${OT.ico("plus")}</button>`;
}
function profile() {
  const tab = S.view === "tagged" ? "tagged" : "posts";
  return `<div class="prof"><div class="ph2">${OT.av("Overthought & Co.")}<div><h1>overthoughtco <button class="btn blue" data-follow>${S.following ? "Following" : "Follow"}</button></h1><div class="fl"><span><b>${S.shop.length}</b> posts</span><span><b>${S.tagged.length}</b> tagged</span></div><div class="bio desk-only"><b>Overthought &amp; Co.</b>Ordinary things, properly thought through.</div></div><div class="bio mobile-only"><b>Overthought &amp; Co.</b>Ordinary things, properly thought through.</div></div>
    <div class="tabs"><button class="${tab === "posts" ? "on" : ""}" data-view="profile">${OT.ico("grid")}POSTS</button><button class="${tab === "tagged" ? "on" : ""}" data-view="tagged">${OT.ico("person")}TAGGED</button></div>
    <div class="grid">${tab === "posts" ? S.shop.map((p) => `<button class="tile" data-open="${esc(p.id)}" aria-label="Open post"><img src="${esc(img(p))}" alt="" loading="lazy"><span class="ov"><span>${OT.ico("heart")}${p.likes || 0}</span><span>${OT.ico("reply")}${comments(p).length}</span></span></button>`).join("")
      : S.tagged.map((p) => `<button class="tag" data-open="${esc(p.id)}"><p>${esc(OT.plain(p.text))}</p><small>${OT.av(p.author.name)}${esc(p.author.name)}</small></button>`).join("")}</div></div>`;
}
function home() {
  return `<div class="feed">${S.shop.slice(0, 30).map((p) => { const cs = comments(p); return `<article class="fp"><div class="fh">${OT.av("Overthought & Co.")}overthoughtco <span>· ${OT.ago(p.at)}</span></div><img src="${esc(img(p))}" alt="" loading="lazy" data-open="${esc(p.id)}">
    <div class="ac"><button data-open="${esc(p.id)}" aria-label="Comments">${OT.ico("reply")}</button></div><div class="cap"><b>${p.likes || 0} likes</b></div><div class="cap"><b>overthoughtco</b>${esc(OT.plain(p.text))}</div>${cs.length ? `<button class="more" data-open="${esc(p.id)}">View all ${cs.length} comments</button>` : ""}</article>`; }).join("")}</div>`;
}
function messages() {
  if (S.thread) {
    const them = S.convos.find((c) => c.thread === S.thread)?.with || { name: "A customer", handle: "" };
    return `<div class="dms"><button class="btn" data-back>← All messages</button><h1 style="margin-top:14px">${esc(them.name)} <span style="color:var(--ink-2);font-weight:400;font-size:15px">${them.handle ? `@${esc(them.handle)}` : ""}</span></h1>
      ${S.msgs.map((m) => `<div class="bub${m.author.kind === "company" ? " me" : ""}">${esc(OT.plain(m.text))}<small>${OT.rel(m.at)}</small></div>`).join("")}
      <form class="dmf" id="dmform"><textarea id="dmtext" maxlength="${CAPTION_MAX}" placeholder="Write back as the shop" aria-label="Message"></textarea><button class="btn blue" type="submit" disabled>Send</button></form>${S.said ? `<p class="merr" role="status">${esc(S.said)}</p>` : ""}</div>`;
  }
  const people = [...new Map(S.posts.filter((p) => p.author.kind === "customer").map((p) => [p.author.handle, p.author])).values()].slice(0, 30);
  return `<div class="dms"><h1>Messages</h1>${S.compose ? `<form class="newm" id="newm"><input name="handle" list="people" autocomplete="off" placeholder="To: a handle" aria-label="To" required><datalist id="people">${people.map((a) => `<option value="${esc(a.handle)}">${esc(a.name)}</option>`).join("")}</datalist><textarea name="text" rows="3" placeholder="Write as the shop" aria-label="Message" required></textarea><div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn" type="button" data-nomsg>Not now</button><button class="btn blue" type="submit">Send</button></div>${S.said ? `<p class="merr" role="status">${esc(S.said)}</p>` : ""}</form>` : '<p><button class="btn" data-newmsg>New message</button></p>'}
    ${S.convos.slice(0, 60).map((c) => `<button class="thr" data-thread="${esc(c.thread)}">${OT.av(c.with.name)}<span><b>${esc(c.with.name)} <span style="color:var(--ink-2);font-weight:400">· ${OT.ago(c.last_at)}</span></b><span class="l">${esc(OT.plain(c.last_text || ""))}</span></span></button>`).join("") || '<p style="color:var(--ink-2)">No messages.</p>'}</div>`;
}

/** The open picture: the photograph on the left, the post and its comments on the right. */
function open(p) {
  const cs = thread(p), isShop = p.author.kind === "company";
  const likeBtn = (id, cls) => (isShop && id === p.id ? "" : `<button class="${cls}${S.liked[id] ? " on" : ""}" data-like="${esc(id)}" aria-label="Like">${OT.ico("heart")}</button>`);
  $("card").innerHTML = (p.image ? `<div class="pic"><img src="${esc(img(p))}" alt=""></div>` : `<div class="pic" style="background:#F7F1F4;color:var(--ink);padding:40px;font-size:22px;line-height:1.4">${esc(OT.plain(p.text))}</div>`) +
    `<div class="rt"><div class="rh">${OT.av(p.author.name)}${isShop ? "overthoughtco" : esc(handleOf(p.author))}</div><div class="cms">
    <div class="c">${OT.av(p.author.name)}<p><b>${esc(isShop ? "overthoughtco" : handleOf(p.author))}</b>${esc(OT.plain(p.text))}<small>${OT.ago(p.at)}</small></p><span></span></div>
    ${cs.map((c) => `<div class="c">${OT.av(c.author.name)}<p><b data-cust="${esc(c.author.customer_id || "")}">${esc(handleOf(c.author))}</b>${esc(OT.plain(c.text))}<small>${OT.ago(c.at)}${c.likes ? ` · ${c.likes} likes` : ""}</small></p>${c.author.kind === "company" ? "<span></span>" : likeBtn(c.id, "lk2")}</div>`).join("")}</div>
    <div class="ft"><div class="ac">${likeBtn(p.id, "lk")}</div><div class="likes">${p.likes || 0} likes</div><div class="when">${OT.day(p.at)}</div></div>
    <div class="add"><input id="cin" maxlength="${CAPTION_MAX}" placeholder="Add a comment…" aria-label="Add a comment"><button data-comment="${esc(p.id)}" disabled>Post</button></div>${S.said ? `<p class="merr" role="status">${esc(S.said)}</p>` : ""}</div>`;
  $("modal").classList.add("on");
}
const thread = (p) => comments(p).flatMap((c) => [c, ...thread(c)]);

/** A new post: pick a product picture (the only kind Squint takes), write a caption, share. */
async function openComposer() {
  // The company's photos come first, then the product pictures.
  if (!S.pictures.length) { const [r, photos] = await Promise.all([read("list_post_pictures", {}), loadPhotos()]); S.pictures = [...photos, ...(r.ok ? r.data.pictures : [])]; }
  S.pick = null; S.said = "";
  $("card").innerHTML = `<div class="pic" id="stage" style="color:var(--ink-2)">Pick a picture</div><div class="rt"><div class="rh">${OT.av("Overthought & Co.")}New post</div>
    <div class="pick" role="listbox" aria-label="Product pictures">${S.pictures.map((pic, i) => `<button type="button" data-pick="${i}" role="option" aria-selected="false" title="${esc(pic.name)}"><img src="/${esc(pic.path)}" alt="${esc(pic.name)}" loading="lazy"></button>`).join("")}</div>
    <textarea class="cap-in" id="capin" maxlength="${CAPTION_MAX}" placeholder="Plain, exact, and one honest caveat." aria-label="Caption"></textarea><div id="perr"></div>
    <div class="add"><span style="flex:1;color:var(--ink-2)" id="pname">Posts as the shop</span><button id="share" data-share disabled>Share</button></div></div>`;
  $("modal").classList.add("on");
}

function render() {
  nav();
  $("page").innerHTML = S.view === "home" ? home() : S.view === "messages" ? messages() : profile();
  const p = S.post && S.byId.get(S.post);
  if (p) open(p); else if (!$("card").querySelector("#capin")) $("modal").classList.remove("on");
}

function close() { S.post = null; S.said = ""; OT.setHash({ view: S.view }); $("modal").classList.remove("on"); }

// ------------------------------------------------------------------ doing things

document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-view],[data-open],[data-like],[data-close],[data-comment],[data-cust],[data-follow],[data-new],[data-pick],[data-share],[data-thread],[data-back],[data-newmsg],[data-nomsg]");
  if (!t) { if (e.target.id === "modal") close(); return; }
  const d = t.dataset;
  if (d.view) { S.view = d.view; S.post = null; S.thread = null; S.compose = false; S.said = ""; OT.setHash({ view: d.view }); $("modal").classList.remove("on"); render(); return; }
  if (d.open) { S.post = d.open; S.said = ""; OT.setHash({ view: S.view, post: d.open }); open(S.byId.get(d.open)); return; }
  if (d.like) {
    t.disabled = true;
    const r = await call("like_social_post", { post_id: d.like });
    if (!r.ok && r.error?.code !== "already_done") { OT.toast(r.error.message); t.disabled = false; return; }
    S.liked[d.like] = true;
    const rec = S.byId.get(d.like); if (rec && r.ok) rec.likes = r.data.likes;
    const sc = document.querySelector(".cms")?.scrollTop || 0;
    const cur = S.post && S.byId.get(S.post); if (cur) { open(cur); document.querySelector(".cms").scrollTop = sc; }
    return;
  }
  if ("close" in d) { close(); return; }
  if (d.cust) { if (t.dataset.cust) OT.open("frontdesk", { customer: d.cust }); return; }
  if ("follow" in d) { S.following = !S.following; t.textContent = S.following ? "Following" : "Follow"; return; }
  if ("new" in d) { openComposer(); return; }
  if (d.pick !== undefined) {
    S.pick = S.pictures[Number(d.pick)];
    document.querySelectorAll("[data-pick]").forEach((b) => b.setAttribute("aria-selected", String(b === t)));
    $("stage").innerHTML = `<img src="/${esc(S.pick.path)}" alt="" style="width:100%;height:100%;object-fit:cover">`; $("pname").textContent = S.pick.name;
    $("share").disabled = !$("capin").value.trim();
    return;
  }
  if ("share" in d) {
    t.disabled = true;
    const r = await call("create_social_post", { network: NET, text: $("capin").value.trim(), image: S.pick.path, ...(S.pick.product_id ? { product_id: S.pick.product_id } : {}) });
    if (!r.ok) { $("perr").innerHTML = `<p class="merr" role="status">${esc(r.error.message)}</p>`; t.disabled = false; return; }
    $("card").innerHTML = ""; $("modal").classList.remove("on");
    await load(); S.view = "profile"; render();
    OT.toast("Posted. Move on a day to see what it did.");
    return;
  }
  if (d.comment) {
    const v = $("cin").value.trim();
    if (!v) return;
    t.disabled = true;
    const r = await call("reply_social_post", { post_id: d.comment, text: v });
    if (!r.ok) { S.said = r.error.message; open(S.byId.get(d.comment)); return; }
    S.said = "";
    await load();
    open(S.byId.get(d.comment));
    const c = document.querySelector(".cms"); c.scrollTop = c.scrollHeight;
    return;
  }
  if (d.thread) { S.thread = d.thread; await load(); render(); return; }
  if ("back" in d) { S.thread = null; render(); return; }
  if ("newmsg" in d) { S.compose = true; render(); return; }
  if ("nomsg" in d) { S.compose = false; render(); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
document.addEventListener("input", (e) => {
  if (e.target.id === "cin") document.querySelector("[data-comment]").disabled = !e.target.value.trim();
  if (e.target.id === "capin") $("share").disabled = !S.pick || !e.target.value.trim();
  if (e.target.id === "dmtext") { const b = document.querySelector("#dmform button"); if (b) b.disabled = !e.target.value.trim(); }
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector("[type=submit]");
  btn.disabled = true;
  if (f.id === "dmform") {
    const r = await call("send_social_message", { thread: S.thread, text: $("dmtext").value.trim() });
    S.said = r.ok ? "" : r.error.message; await load(); render();
  }
  if (f.id === "newm") {
    const fd = new FormData(f);
    const r = await call("send_social_message", { network: NET, handle: String(fd.get("handle")).trim().replace(/^@/, ""), text: String(fd.get("text")).trim() });
    if (!r.ok) { S.said = r.error.message; render(); return; }
    S.said = ""; S.compose = false; await load();
    if (r.data?.thread) S.thread = r.data.thread;
    await load(); render(); OT.toast("Message sent.");
  }
});

function route() {
  const h = OT.hash();
  S.view = h.get("view") || "profile"; S.post = h.get("post");
  const p = S.post && S.byId.get(S.post);
  if (p && p.author.kind === "customer" && !h.get("view")) S.view = "tagged";
  render();
}

$("modal").querySelector(".mx").innerHTML = OT.ico("x");
await load();
addEventListener("hashchange", route);
route();

// Redraw when the world changes, unless someone is typing or a picture is open.
keepLive(load, () => { const a = document.activeElement; if (!(a && /TEXTAREA|INPUT/.test(a.tagName) && a.value) && !$("modal").classList.contains("on")) render(); });

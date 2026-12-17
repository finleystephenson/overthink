// Mutter: the shop's short-post account, in the look of the site's Mutter page (lib/site) but on live data.
// Posts, replies, likes, reposts and direct messages are all real tool calls (list_social_posts, create_social_post,
// reply_social_post, like_social_post, repost_social_post, list_social_messages, send_social_message), so a customer's
// reply, or anything an outside AI posts, shows here within seconds.
// Address bar: #post=SP-002235, #user=handle, #view=home|search|messages|profile, #q=words.
import { readNetwork, childrenOf } from "../lib/social.js";
import { world, syncClock, keepLive, call, read } from "../lib/site-kit/live.js";
import { createPeople } from "../lib/site-kit/people.js";
import { loadPhotos } from "../lib/site-kit/photos.js";
// Any name or picture marked data-person opens the small contact card (one shared piece: lib/site-kit/people.js).
createPeople(world).cards(document);

const OT = window.OT, esc = OT.esc, $ = (id) => document.getElementById(id);
const NET = "mutter", CO = "overthoughtco", LIMIT = 280;

const S = {
  posts: [], byId: new Map(), kids: new Map(),
  mine: { like: {}, rep: {} },        // what this person has done, so the buttons stay lit
  view: "home", tab: "all", post: null, user: null, q: "",
  photos: [], photo: null, photoOpen: false, draft: "",
  convos: [], thread: null, msgs: [], compose: false,
  news: [], trends: [], said: "",
};

const handle = (a) => a.handle || CO;
const TICK = '<svg class="tick" viewBox="0 0 24 24" aria-label="The shop’s own account"><path fill="currentColor" d="M12 2.5 14.2 4l2.7-.2 1.1 2.5 2.4 1.3-.4 2.7 1.3 2.4-1.9 1.9-.2 2.7-2.6.8-1.5 2.3-2.6-.8-2.5 1.1-1.8-2-2.7-.4-.5-2.7L2.7 15l1-2.5-1-2.5 2.2-1.6.5-2.7 2.7-.4 1.8-2 2.5 1.1Z"/><path d="m8.5 12.2 2.4 2.4 4.6-5" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
/** Post text for the page: plain words (no codes), escaped, with @names marked. */
const rich = (t) => esc(OT.plain(t)).replace(/(@[A-Za-z0-9_.]+)/g, '<span class="at">$1</span>');

// ------------------------------------------------------------------ loading

async function load() {
  await syncClock();
  const [net, news, trends, dms] = await Promise.all([
    readNetwork(world, NET, { maxPages: 5 }), read("list_news", { limit: 5 }), read("list_trends", { weeks: 2 }), read("list_social_messages", { network: NET, limit: 60 }),
  ]);
  if (net.ok) {
    S.posts = net.records.sort((a, b) => (a.at < b.at ? 1 : -1));
    S.byId = new Map(S.posts.map((p) => [p.id, p]));
    S.kids = childrenOf(S.posts);
  }
  S.news = news.ok ? news.data.news : [];
  S.trends = trends.ok ? trends.data.trends : [];
  S.convos = dms.ok ? dms.data.conversations : [];
  if (S.thread) { const r = await read("list_social_messages", { thread: S.thread }); S.msgs = r.ok ? r.data.messages : []; }
}

/** Everything under a post, oldest first, at any depth. */
const thread = (p) => (S.kids.get(p.id) || []).flatMap((c) => [c, ...thread(c)]);

// ------------------------------------------------------------------ pieces

function acts(p) {
  const n = thread(p).length, L = p.likes || 0, R = p.reposts || 0;
  return `<div class="acts"><button class="cm" data-open="${esc(p.id)}" aria-label="Replies">${OT.ico("reply")}${n || ""}</button><button class="rp${S.mine.rep[p.id] ? " on" : ""}" data-rep="${esc(p.id)}" aria-label="Repost">${OT.ico("repost")}${R || ""}</button><button class="lk${S.mine.like[p.id] ? " on" : ""}" data-like="${esc(p.id)}" aria-label="Like">${OT.ico("heart")}${L || ""}</button><button class="sh" data-share aria-label="Share">${OT.ico("share")}</button></div>`;
}
function card(p) {
  const par = p.parent && S.byId.get(p.parent);
  return `<article class="p" data-open="${esc(p.id)}">${OT.av(p.author.name)}<div style="min-width:0"><div class="nm"><b data-user="${esc(handle(p.author))}">${esc(p.author.name)}</b>${p.author.kind === "company" ? TICK : ""}<span>@${esc(handle(p.author))} · ${OT.ago(p.at)}</span></div>
    ${par ? `<div class="rep">Replying to <span class="at">@${esc(handle(par.author))}</span></div>` : ""}<div class="tx">${rich(p.text)}</div>${p.image ? `<img class="pimg" src="/${esc(p.image)}" alt="" loading="lazy">` : ""}${acts(p)}</div></article>`;
}
function composer(replyTo) {
  // A new post may carry one of the company's photos (not a reply); the draft is kept while the photo shelf opens and shuts.
  const ph = !replyTo && S.photos.length;
  const draft = replyTo ? "" : S.draft;
  return `<div class="cmp">${OT.av("Overthought & Co.")}<div><textarea id="ta" maxlength="${LIMIT}" placeholder="${replyTo ? "Post your reply" : "What’s new at the shop?"}" aria-label="${replyTo ? "Reply" : "New post"}">${esc(draft)}</textarea>
    ${ph && S.photo ? `<div class="chosen"><img src="/${esc(S.photo.path)}" alt="${esc(S.photo.name)}"><button type="button" data-nophoto aria-label="Take the photo off">${OT.ico("x")}</button></div>` : ""}
    ${ph && S.photoOpen ? `<div class="shelf" role="listbox" aria-label="Photos">${S.photos.map((x, i) => `<button type="button" data-pickph="${i}" role="option" aria-selected="${S.photo === x}" title="${esc(x.name)}"><img src="/${esc(x.path)}" alt="${esc(x.name)}" loading="lazy"></button>`).join("")}</div>` : ""}
    <div class="row">${ph ? `<button type="button" class="phb${S.photoOpen ? " on" : ""}" data-photo aria-label="Add a photo" aria-expanded="${S.photoOpen}">${OT.ico("grid")}<span>Photo</span></button>` : ""}<span style="flex:1"></span><span class="cnt" id="cnt"></span><button class="pill" data-post="${esc(replyTo || "")}"${draft.trim() ? "" : " disabled"}>${replyTo ? "Reply" : "Post"}</button></div>${S.said ? `<p class="err" role="status">${esc(S.said)}</p>` : ""}</div></div>`;
}

function nav() {
  const items = [["home", "home", "Home"], ["search", "search", "Explore"], ["messages", "mail", "Messages"], ["profile", "person", "Profile"]];
  $("nav").innerHTML = `<button class="logo" data-view="home" aria-label="Mutter home">${OT.glyph("mutter", 30)}</button>` + items.map((i) => `<button class="nb${S.view === i[0] && !S.post && !S.user ? " on" : ""}" data-view="${i[0]}">${OT.ico(i[1])}<span>${i[2]}</span></button>`).join("") + '<button class="postb" data-compose>Post</button>';
  $("bottom").innerHTML = items.map((i) => `<button data-view="${i[0]}" aria-label="${i[2]}">${OT.ico(i[1])}</button>`).join("");
}
function right() {
  const max = Math.max(1, ...S.trends.map((t) => t.interest_now || 0));
  $("right").innerHTML = `<label class="sr">${OT.ico("search")}<input id="rq" type="search" placeholder="Search Mutter" aria-label="Search Mutter" value="${esc(S.q)}"></label>
    ${S.news.length ? `<div class="box"><h3>What’s happening</h3>${S.news.map((n) => `<button class="tr" data-story="${esc(n.id)}"><small>${esc(n.section)} · ${OT.day(n.at)}</small><b>${esc(n.headline)}</b></button>`).join("")}</div>` : ""}
    ${new Set(S.trends.map((t) => t.interest_now)).size > 1 ? `<div class="box"><h3>What people want this week</h3>${S.trends.slice().sort((a, b) => b.interest_now - a.interest_now).map((t) => `<div class="tr"><b>${esc((t.in_words || t.category).replace(/^./, (c) => c.toUpperCase()))}</b><div class="bar"><i style="width:${Math.round(((t.interest_now || 0) / max) * 100)}%"></i></div></div>`).join("")}</div>` : ""}`;
}

// ------------------------------------------------------------------ views

function feed() {
  let top = S.posts.filter((p) => !p.parent);
  if (S.tab === "shop") top = top.filter((p) => p.author.kind === "company");
  if (S.tab === "people") top = top.filter((p) => p.author.kind !== "company");
  return `<div class="hd"><h1>Home</h1></div><div class="tabs">${[["all", "For you"], ["people", "Customers"], ["shop", "The shop"]].map((t) => `<button class="${S.tab === t[0] ? "on" : ""}" data-tab="${t[0]}">${t[1]}</button>`).join("")}</div>${composer("")}${top.slice(0, 80).map(card).join("") || '<div class="empty">No posts yet.</div>'}`;
}
function detail(p) {
  const par = p.parent && S.byId.get(p.parent);
  return `<div class="hd"><button class="iconbtn" data-back aria-label="Back">${OT.ico("back")}</button><h1>Post</h1></div>${par ? card(par) : ""}
    <div class="big"><div style="display:flex;gap:12px;align-items:center">${OT.av(p.author.name)}<div class="nm" style="display:block"><b data-user="${esc(handle(p.author))}" style="display:flex;gap:4px;align-items:center;cursor:pointer">${esc(p.author.name)}${p.author.kind === "company" ? TICK : ""}</b><span style="color:var(--ink-2)">@${esc(handle(p.author))}</span></div></div>
    <div class="tx">${rich(p.text)}</div>${p.image ? `<img class="pimg" src="/${esc(p.image)}" alt="">` : ""}<div class="when">${OT.time(p.at)} · ${OT.day(p.at)}</div>${acts(p)}</div>${composer(p.id)}${thread(p).map(card).join("")}`;
}
function profile(h) {
  const list = S.posts.filter((p) => handle(p.author) === h), a = list[0] ? list[0].author : { name: h, kind: "customer" };
  const isCo = h === CO, cid = a.customer_id;
  return `<div class="hd"><button class="iconbtn" data-back aria-label="Back">${OT.ico("back")}</button><h1>${esc(a.name)}<small>${list.length} posts</small></h1></div>
    <div class="prof"><div class="ban" style="${isCo ? `background:#F5F3EF ${banner()} 0 50%/auto 100% repeat-x` : `background:${OT.tint(a.name)}`}"></div><div class="pa">${OT.av(a.name)}${cid ? `<button class="ob" data-cust="${esc(cid)}">${OT.glyph("frontdesk", 18)}Customer page</button>` : ""}</div>
    <div class="pi"><h2>${esc(a.name)}${isCo ? TICK : ""}</h2><span>@${esc(h)}</span>${isCo ? "<p>Ordinary things, properly thought through.</p>" : ""}</div></div>${list.map(card).join("") || '<div class="empty">No posts yet.</div>'}`;
}
/** The shop's banner: its spiral mark, repeated in the product colours, turned a little each time (a tile that repeats across). */
function banner() {
  const C = ["#FF7A33", "#2FA8B8", "#F45BA6", "#6F8F5B", "#FEC93C", "#17181A", "#B9DEF9", "#FF7A33", "#6F8F5B", "#F45BA6"];
  const d = OT.SPIRAL.match(/d="([^"]+)"/)[1];
  let g = "";
  for (let i = 0; i < 10; i++) {
    const x = 30 + (i % 5) * 60, y = i < 5 ? 42 : 108, r = (i * 47) % 360;
    g += `<g transform="translate(${x - 21} ${y - 21}) rotate(${r} 21 21) scale(1.75)"><path d="${d}" fill="none" stroke="${C[i]}" stroke-width="3.2" stroke-linecap="round"/></g>`;
  }
  return `url('data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150" viewBox="0 0 300 150">${g}</svg>`)}')`;
}
function search() {
  const q = S.q.toLowerCase();
  const list = q ? S.posts.filter((p) => `${OT.plain(p.text)} ${p.author.name} @${handle(p.author)}`.toLowerCase().includes(q)) : [];
  return `<div class="hd"><label class="sr" style="flex:1;position:static">${OT.ico("search")}<input id="cq" type="search" placeholder="Search Mutter" aria-label="Search Mutter" value="${esc(S.q)}"></label></div>${q ? (list.length ? list.slice(0, 60).map(card).join("") : `<div class="empty">Nothing for “${esc(S.q)}”.</div>`) : '<div class="empty">Try a product, a name or a word.</div>'}`;
}
function messages() {
  if (S.thread) {
    const them = S.convos.find((c) => c.thread === S.thread)?.with || S.msgs.find((m) => m.author.kind === "customer")?.author || { name: "A customer", handle: "" };
    return `<div class="hd"><button class="iconbtn" data-back aria-label="Back">${OT.ico("back")}</button><h1>${esc(them.name)}<small>${them.handle ? `@${esc(them.handle)}` : ""}</small></h1></div>
      <div class="msg">${S.msgs.map((m) => `<div class="bub${m.author.kind === "company" ? " me" : ""}">${esc(OT.plain(m.text))}<small>${OT.rel(m.at)}</small></div>`).join("")}</div>
      <form class="dmform" id="dmform"><textarea id="dmtext" maxlength="${LIMIT}" placeholder="Write back as the shop" aria-label="Message"></textarea><button class="pill" type="submit" disabled>Send</button></form>${S.said ? `<p class="err" role="status">${esc(S.said)}</p>` : ""}`;
  }
  const people = [...new Map(S.posts.filter((p) => p.author.kind === "customer").map((p) => [p.author.handle, p.author])).values()].slice(0, 30);
  return `<div class="hd"><h1>Messages</h1></div>
    ${S.compose ? `<form class="newm" id="newm"><input name="handle" list="people" autocomplete="off" placeholder="To: a handle" aria-label="To" required><datalist id="people">${people.map((a) => `<option value="${esc(a.handle)}">${esc(a.name)}</option>`).join("")}</datalist><textarea name="text" rows="3" maxlength="${LIMIT}" placeholder="Write as the shop" aria-label="Message" required></textarea><div class="row" style="display:flex;justify-content:flex-end;gap:10px"><button class="ob" type="button" data-nomsg>Not now</button><button class="pill" type="submit">Send</button></div>${S.said ? `<p class="err" role="status">${esc(S.said)}</p>` : ""}</form>`
      : '<div style="padding:12px 16px;border-bottom:1px solid var(--rule)"><button class="ob" data-newmsg>New message</button></div>'}
    ${S.convos.slice(0, 60).map((c) => `<button class="thr" data-thread="${esc(c.thread)}">${OT.av(c.with.name)}<span><b>${esc(c.with.name)} <span style="color:var(--ink-2);font-weight:400">@${esc(c.with.handle || "")} · ${OT.ago(c.last_at)}</span></b><span class="l">${esc(OT.plain(c.last_text || ""))}</span></span></button>`).join("") || '<div class="empty">No messages.</div>'}`;
}

function render(keepFocus) {
  nav();
  if (!keepFocus) right();
  const p = S.post && S.byId.get(S.post);
  $("col").innerHTML = p ? detail(p) : S.user ? profile(S.user) : S.view === "search" ? search() : S.view === "profile" ? profile(CO) : S.view === "messages" ? messages() : feed();
  OT.arrive($("col"), "article.p", (el) => el.dataset.open, `${S.view}|${S.post}|${S.user}|${S.tab}`);
  if (keepFocus) { const i = $(keepFocus); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } } else $("col").scrollTop = 0;
}

// ------------------------------------------------------------------ doing things

/** Like or repost: the real tool. "Already done" is the world agreeing with the button, not an error. */
async function react(kind, id, btn) {
  btn.disabled = true;
  const r = await call(kind === "rep" ? "repost_social_post" : "like_social_post", { post_id: id });
  const already = r.error?.code === "already_done";
  if (!r.ok && !already) { btn.disabled = false; OT.toast(r.error.message); return; }
  S.mine[kind === "rep" ? "rep" : "like"][id] = true;
  const p = S.byId.get(id);
  if (p && r.ok) { if (kind === "rep") p.reposts = r.data.reposts; else p.likes = r.data.likes; }
  render("none");
  if (kind === "rep") OT.toast("Reposted.");
}

async function send(button, replyTo) {
  const ta = $("ta"), text = ta.value.trim();
  if (!text) return;
  button.disabled = true;
  const r = replyTo ? await call("reply_social_post", { post_id: replyTo, text }) : await call("create_social_post", { network: NET, text, ...(S.photo ? { image: S.photo.path } : {}) });
  if (!r.ok) { S.said = r.error.message; button.disabled = false; render("ta"); return; }
  S.said = ""; if (!replyTo) { S.draft = ""; S.photo = null; S.photoOpen = false; }
  await load();
  render();
  OT.toast(replyTo ? "Reply posted." : "Posted.");
}

document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-photo],[data-pickph],[data-nophoto],[data-user],[data-like],[data-rep],[data-share],[data-open],[data-view],[data-tab],[data-back],[data-post],[data-story],[data-cust],[data-compose],[data-thread],[data-newmsg],[data-nomsg]");
  if (!t) return;
  const d = t.dataset;
  e.stopPropagation();
  if ("photo" in d) { S.draft = $("ta") ? $("ta").value : S.draft; S.photoOpen = !S.photoOpen; render("none"); return; }
  if (d.pickph !== undefined) { S.draft = $("ta") ? $("ta").value : S.draft; S.photo = S.photos[Number(d.pickph)]; S.photoOpen = false; render("none"); return; }
  if ("nophoto" in d) { S.draft = $("ta") ? $("ta").value : S.draft; S.photo = null; render("none"); return; }
  if (d.user) { S.user = d.user; S.post = null; OT.setHash({ user: d.user }); render(); return; }
  if (d.like) { react("like", d.like, t); return; }
  if (d.rep) { react("rep", d.rep, t); return; }
  if ("share" in d) { OT.toast("Link copied."); return; }
  if (d.story) { OT.open("news", { story: d.story }); return; }
  if (d.cust) { OT.open("frontdesk", { customer: d.cust }); return; }
  if (d.open) { S.post = d.open; S.user = null; S.said = ""; OT.setHash({ post: d.open }); render(); return; }
  if (d.view) { S.view = d.view; S.post = null; S.user = null; S.thread = null; S.compose = false; S.said = ""; OT.setHash({ view: d.view }); render(); return; }
  if (d.tab) { S.tab = d.tab; render(); return; }
  if ("back" in d) { S.post = null; S.user = null; S.thread = null; OT.setHash({ view: S.view }); render(); return; }
  if ("compose" in d) { S.view = "home"; S.post = null; S.user = null; render(); $("ta").focus(); return; }
  if ("post" in d) { send(t, d.post); return; }
  if (d.thread) { S.thread = d.thread; await load(); render(); const l = $("col"); l.scrollTop = l.scrollHeight; return; }
  if ("newmsg" in d) { S.compose = true; render(); return; }
  if ("nomsg" in d) { S.compose = false; render(); }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "ta") {
    if (!document.querySelector("[data-post]:not([data-post=''])")) S.draft = e.target.value;
    const b = document.querySelector("[data-post]");
    if (b) b.disabled = !e.target.value.trim();
    const c = $("cnt"); if (c) c.textContent = e.target.value.length > LIMIT - 40 ? `${LIMIT - e.target.value.length}` : "";
  }
  if (e.target.id === "dmtext") { const b = document.querySelector("#dmform button"); if (b) b.disabled = !e.target.value.trim(); }
  if (e.target.id === "rq" || e.target.id === "cq") { S.q = e.target.value; S.view = "search"; S.post = null; S.user = null; render(e.target.id); }
});
document.addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target;
  const btn = f.querySelector("[type=submit]");
  btn.disabled = true;
  if (f.id === "dmform") {
    const r = await call("send_social_message", { thread: S.thread, text: $("dmtext").value.trim() });
    S.said = r.ok ? "" : r.error.message;
    await load(); render();
  }
  if (f.id === "newm") {
    const fd = new FormData(f);
    const r = await call("send_social_message", { network: NET, handle: String(fd.get("handle")).trim().replace(/^@/, ""), text: String(fd.get("text")).trim() });
    if (!r.ok) { S.said = r.error.message; btn.disabled = false; render(); return; }
    S.said = ""; S.compose = false;
    await load();
    if (r.data?.thread) S.thread = r.data.thread;
    await load(); render();
    OT.toast("Message sent.");
  }
});

function route() {
  const h = OT.hash();
  S.post = h.get("post"); S.user = h.get("user"); S.q = h.get("q") || ""; S.view = h.get("view") || (S.q ? "search" : "home");
  render();
}

S.photos = await loadPhotos();
await load();
addEventListener("hashchange", route);
route();

// Redraw when the world changes, unless someone is in the middle of typing.
keepLive(load, () => { const a = document.activeElement; if (!(a && /TEXTAREA|INPUT/.test(a.tagName) && a.value)) render(a && a.id && a.tagName === "INPUT" ? a.id : undefined); });

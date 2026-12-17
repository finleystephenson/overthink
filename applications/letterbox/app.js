// Letterbox: the company's email, to the look of tools/letterbox.html on the public site, working on the live sandbox.
// Every list, thread and record is read through the shared client (lib/client.js); every action is a real tool call, so
// people write back (the walk-in voices answer a few seconds after a reply). Codes are never shown: OT.plain makes words.
// State lives in the URL hash (#mb=hello&f=inbox&t=THREAD or #q=order 14887), so other apps can link straight in.
import { getClient } from "../lib/client.js";
import { createPeople } from "../lib/site-kit/people.js";

(function () {
  var world = getClient();
  // Records fetched on demand (orders, cases, customers); same shapes as the engine's get_order / get_case / get_customer.
  var D = { orders: {}, cases: {}, customers: {}, suppliers: [] };
  var P = OT.plain;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var ME = 'fezziwig';

  // Mailboxes: the shared ones first, then the people who have shared theirs.
  var BOXES = [
    { id: 'hello', name: 'hello@', full: 'hello@overthought.example', icon: 'inbox' },
    { id: 'orders', name: 'orders@', full: 'orders@overthought.example', icon: 'box' },
    { id: 'suppliers', name: 'suppliers@', full: 'suppliers@overthought.example', icon: 'truck' },
    { id: 'accounts', name: 'accounts@', full: 'accounts@overthought.example', icon: 'pound' },
    { id: 'press', name: 'press@', full: 'press@overthought.example', icon: 'paper' },
    { id: 'fezziwig', name: 'Mr Fezziwig', full: 'fezziwig@overthought.example', person: 'MF' },
    { id: 'cratchit', name: 'Bob Cratchit', full: 'cratchit@overthought.example', person: 'BC' },
    { id: 'scrooge', name: 'Ebenezer Scrooge', full: 'scrooge@overthought.example', person: 'ES' },
    { id: 'toad', name: 'Mr Toad', full: 'toad@overthought.example', person: 'MT' }
  ];
  var FOLDERS = [['inbox', 'Inbox'], ['sent', 'Sent'], ['junk', 'Junk']];
  var ICONS = {
    inbox: '<path d="M4 13.5 6.3 6a2 2 0 0 1 1.9-1.4h7.6A2 2 0 0 1 17.7 6l2.3 7.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="M4 13.5h4.5l1.2 2.2h4.6l1.2-2.2H20"/>',
    box: '<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5Z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/>',
    truck: '<path d="M3 6.5h11v9H3zM14 10h4l3 3v2.5h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
    pound: '<path d="M16.5 6.8A3.8 3.8 0 0 0 9.5 8.8V19M7 19h10M7 13h7"/>',
    paper: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 9h8M8 13h8M8 17h5"/>',
    sent: '<path d="M4 12 20 4l-4 16-4-6.5Z"/><path d="m12 13.5 8-9.5"/>',
    truck2: '<path d="M3 6.5h11v9H3zM14 10h4l3 3v2.5h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>',
    junk: '<circle cx="12" cy="12" r="8"/><path d="m6.5 6.5 11 11"/>',
    order: '<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5Z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/>',
    case: '<path d="M5 7h14v12H5z"/><path d="M9 7V5h6v2M5 12h14"/>',
    person: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5"/>',
    reply: '<path d="M10 7 4 12l6 5"/><path d="M4 12h9a7 7 0 0 1 7 7"/>',
    fwd: '<path d="m14 7 6 5-6 5"/><path d="M20 12h-9a7 7 0 0 0-7 7"/>'
  };
  var ico = function (k, cls) { return '<svg class="ico ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[k] + '</svg>'; };
  var SPIRAL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C12.49 2.11 14.02 2.3 14.93 2.65C15.84 3.01 16.73 3.52 17.47 4.12C18.22 4.72 18.9 5.47 19.42 6.25C19.94 7.03 20.35 7.92 20.61 8.8C20.87 9.68 20.98 10.63 20.97 11.53C20.95 12.43 20.78 13.35 20.5 14.18C20.22 15.01 19.79 15.82 19.28 16.52C18.78 17.21 18.14 17.84 17.47 18.33C16.79 18.83 16.01 19.23 15.24 19.49C14.47 19.75 13.63 19.9 12.83 19.91C12.04 19.93 11.21 19.82 10.47 19.6C9.72 19.38 8.99 19.04 8.36 18.62C7.73 18.2 7.16 17.66 6.7 17.08C6.24 16.51 5.86 15.84 5.6 15.18C5.34 14.51 5.19 13.78 5.15 13.09C5.1 12.39 5.18 11.67 5.34 11.02C5.5 10.36 5.78 9.72 6.12 9.16C6.46 8.6 6.91 8.09 7.39 7.67C7.87 7.26 8.43 6.91 9 6.67C9.56 6.42 10.18 6.27 10.77 6.21C11.36 6.15 11.98 6.19 12.54 6.31C13.1 6.43 13.65 6.65 14.13 6.92C14.62 7.19 15.06 7.56 15.42 7.95C15.79 8.34 16.16 9.05 16.31 9.27" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';

  // ---- data shaping ----
  // ALL is every letter the page has seen (newest first). Lists bring a snippet; opening a conversation brings full bodies.
  var ALL = [], DIR = {}, PAGE = 60, more = {};
  function norm(e) { e.t = new Date(e.at); if (e.body == null) e.body = e.snippet || ''; if (e.wasRead === undefined) e.wasRead = e.read; return e; }
  // Puts letters into ALL (replacing ones with the same id) and keeps the newest first.
  function merge(list) {
    var byId = {}; ALL.forEach(function (e) { byId[e.id] = e; });
    list.forEach(function (e) {
      var old = byId[e.id];
      if (old) { var wasRead = old.wasRead; Object.assign(old, e); old.wasRead = wasRead; norm(old); return; }
      norm(e); ALL.push(e); byId[e.id] = e;
    });
    dropSettled(list);
    ALL.sort(function (a, b) { return older(b, a); });
  }
  // Reads for drawing only: left out of the record of actions.
  function read(tool, input) { return world.call(tool, input, { screen: true }); }
  function threadsOf(mb) {
    var m = {};
    ALL.forEach(function (e) { if (e.mailbox === mb) (m[e.thread_id] = m[e.thread_id] || []).push(e); });
    return m;
  }
  // Several letters can share a time (the company's clock only moves when the day does), so the later number is the later
  // letter; one still being sent has no number yet and is the latest of all.
  function older(a, b) { return (a.t - b.t) || (num(a) - num(b)); }
  function num(e) { return e.pending || e.failed ? 1e12 : Number(String(e.id).replace(/\D/g, '')) || 0; }
  function msgsIn(mb, tid) {
    return ALL.filter(function (e) { return e.mailbox === mb && e.thread_id === tid; }).sort(older);
  }
  // Conversations in a folder: newest message in that folder decides the order and what the row shows.
  function convos(mb, folder) {
    var seen = {}, out = [];
    ALL.forEach(function (e) {
      if (e.mailbox !== mb || e.folder !== folder || seen[e.thread_id]) return;
      seen[e.thread_id] = 1;
      var all = msgsIn(mb, e.thread_id);
      out.push({ tid: e.thread_id, mb: mb, head: e, n: all.length, unread: all.some(function (x) { return !x.read && x.folder !== 'sent'; }) });
    });
    return out;
  }
  function unreadCount(mb, folder) { return (folder || 'inbox') === 'inbox' ? (DIR[mb] || 0) : 0; }

  // ---- formatting ----
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
  function short(t) {
    t = OT.at(t);
    var sameDay = t.toISOString().slice(0, 10) === OT.NOW.toISOString().slice(0, 10);
    if (sameDay) return p2(t.getUTCHours()) + ':' + p2(t.getUTCMinutes());
    if (t.getUTCFullYear() === OT.NOW.getUTCFullYear()) return t.getUTCDate() + ' ' + MON[t.getUTCMonth()];
    return t.getUTCDate() + ' ' + MON[t.getUTCMonth()] + ' ' + t.getUTCFullYear();
  }
  function long(t) {
    t = OT.at(t);
    var days = Math.round((OT.NOW - t) / 864e5);
    var mins = Math.round((OT.NOW - t) / 6e4), hrs = Math.round(mins / 60);
    // The company's clock stands still while you work, so anything sent today by you or answered since is "just now".
    var ago = mins < 2 ? 'just now' : mins < 55 ? mins + ' minutes ago' : days < 1 ? (hrs === 1 ? '1 hour ago' : hrs + ' hours ago') : days === 1 ? 'yesterday' : days < 31 ? days + ' days ago' : '';
    return DAY[t.getUTCDay()].slice(0, 3) + ' ' + t.getUTCDate() + ' ' + MON[t.getUTCMonth()] + ' ' + t.getUTCFullYear() + ', ' + p2(t.getUTCHours()) + ':' + p2(t.getUTCMinutes()) + (ago ? ' (' + ago + ')' : '');
  }
  function dateOnly(s) { if (!s) return ''; var t = OT.at(s); return t.getUTCDate() + ' ' + MON[t.getUTCMonth()] + ' ' + t.getUTCFullYear(); }
  function initials(n) {
    var w = String(n).replace(/^(Mr|Mrs|Miss|Ms|Dr|Sir|Lady|The|Captain|Lord)\s+/i, '').replace(/[^A-Za-z\s-]/g, '').trim().split(/\s+/);
    return ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : (w[0] || '')[1] || '')).toUpperCase();
  }
  // `card`: the picture opens the person's contact card (message headers only; in lists a click opens the conversation).
  function avatar(p, card) {
    var staff = /^(fezziwig|cratchit|scrooge|toad|hudson|weller|summerson|crusoe|fogg|mole|hephaestus)@/.test(p.address);
    if (/@overthought\.example$/.test(p.address) && !staff) return '<span class="av co">' + SPIRAL + '</span>';
    return '<span class="av"' + (card ? ' data-person="' + esc(p.name) + '"' : '') + '>' + esc(initials(p.name)) + '</span>';
  }
  var money = function (n) { return '£' + Number(n).toFixed(2).replace(/\.00$/, ''); };
  function bodyHtml(b) { // footnotes (the shop's house style) set in a quieter voice
    return esc(b).replace(/(^|\n)(¹[^\n]*)/g, '$1<span class="fn">$2</span>');
  }

  // ---- state ----
  var S = { mb: 'hello', f: 'inbox', t: null, q: '' };
  var shown = []; // the conversations currently listed
  var REPLY = {}; // per conversation: the reply box left open (kind, from, to, body), so no refresh closes or empties it
  var HITS = []; // letters matching the search, from every box

  function readHash() {
    var h = new URLSearchParams(location.hash.slice(1));
    S.mb = BOXES.some(function (b) { return b.id === h.get('mb'); }) ? h.get('mb') : 'hello';
    S.f = ['inbox', 'sent', 'junk'].indexOf(h.get('f')) >= 0 ? h.get('f') : 'inbox';
    S.q = h.get('q') || '';
    S.t = h.get('t');
    if (h.get('to')) setTimeout(function () { openComposer(h.get('to')); }, 0);
    $('q').value = S.q; $('searchWrap').classList.toggle('has', !!S.q);
  }
  function writeHash(replace) {
    var h = new URLSearchParams();
    if (S.q) h.set('q', S.q); else { h.set('mb', S.mb); h.set('f', S.f); }
    if (S.t) h.set('t', S.t);
    var url = '#' + h.toString();
    if (replace || window.top !== window) history.replaceState(null, '', url); else if (location.hash !== url) history.pushState(null, '', url);
  }

  // ---- rail ----
  function renderRail() {
    var shared = BOXES.filter(function (b) { return !b.person; }), people = BOXES.filter(function (b) { return b.person; });
    function row(b) {
      var n = unreadCount(b.id), on = !S.q && S.mb === b.id;
      var html = '<button class="box' + (on && S.f === 'inbox' ? ' on' : '') + (n ? ' unread' : '') + '" data-mb="' + b.id + '" data-f="inbox">' +
        (b.person ? '<span class="av">' + b.person + '</span>' : ico(b.icon)) + '<span class="t">' + esc(b.name) + '</span>' + (n ? '<span class="n">' + n + '</span>' : '') + '</button>';
      if (on) FOLDERS.slice(1).forEach(function (f) {
        var c = convos(b.id, f[0]).length;
        html += '<button class="box sub' + (S.f === f[0] ? ' on' : '') + '" data-mb="' + b.id + '" data-f="' + f[0] + '">' + ico(f[0]) + '<span class="t">' + f[1] + '</span>' + (f[0] === 'junk' && c && !more[b.id + '|junk'] ? '<span class="n" style="color:var(--ink-3)">' + c + '</span>' : '') + '</button>';
      });
      return html;
    }
    $('boxes').innerHTML = '<div class="sect">Shared</div>' + shared.map(row).join('') + '<div class="sect">People</div>' + people.map(row).join('');
  }

  // ---- list ----
  function matches(e, words) {
    var hay = (e.from.name + ' ' + e.from.address + ' ' + e.to.map(function (p) { return p.name + ' ' + p.address; }).join(' ') + ' ' + e.subject + ' ' + e.body + ' ' + Object.values(e.links || {}).join(' ') + ' ' + P(e.subject + ' ' + e.body) + (e.links && e.links.order ? ' order ' + e.links.order.replace(/\D/g, '') : '')).toLowerCase();
    return words.every(function (w) { return hay.indexOf(w) >= 0; });
  }
  function hl(s) {
    if (!S.q) return esc(s);
    var out = esc(s);
    S.q.trim().split(/\s+/).forEach(function (w) { if (w.length < 2) return; out = out.replace(new RegExp('(' + esc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>'); });
    return out;
  }
  function renderList() {
    var box = BOXES.find(function (b) { return b.id === S.mb; });
    if (S.q) {
      var seen = {};
      shown = [];
      HITS.forEach(function (e) {
        var k = e.mailbox + '|' + e.thread_id;
        if (seen[k]) return;
        seen[k] = 1;
        var all = msgsIn(e.mailbox, e.thread_id);
        shown.push({ tid: e.thread_id, mb: e.mailbox, head: e, n: all.length, unread: all.some(function (x) { return !x.read && x.folder !== 'sent'; }) });
      });
      $('lt').textContent = 'Search results'; $('ls').textContent = '“' + S.q + '” in every box';
      $('tabs').innerHTML = '';
    } else {
      shown = convos(S.mb, S.f);
      $('lt').textContent = FOLDERS.find(function (f) { return f[0] === S.f; })[1];
      $('ls').textContent = box.full;
      $('tabs').innerHTML = FOLDERS.map(function (f) {
        var n = f[0] === 'inbox' ? unreadCount(S.mb) : 0;
        return '<button class="tab' + (S.f === f[0] ? ' on' : '') + '" role="tab" aria-selected="' + (S.f === f[0]) + '" data-f="' + f[0] + '">' + f[1] + (n ? '<span class="n">' + n + ' new</span>' : '') + '</button>';
      }).join('');
    }
    $('lc').textContent = !shown.length ? '' : (!S.q && more[S.mb + '|' + S.f]) ? shown.length + ' newest' : '1–' + shown.length + ' of ' + shown.length;
    if (!shown.length) {
      $('list').innerHTML = S.q ? '<div class="empty"><b>No mail matches “' + esc(S.q) + '”.</b>Try a name, a product, or a word from the message.</div>'
        : '<div class="empty"><b>Nothing here.</b>' + (S.f === 'inbox' ? 'This box only sends. Its letters are in Sent.' : 'This folder is empty.') + '</div>';
      return;
    }
    $('list').innerHTML = shown.map(function (c, i) {
      var e = c.head, sent = e.folder === 'sent';
      var who = sent ? 'To: ' + (e.to[0] ? e.to[0].name : '') : e.from.name;
      var snip = P(e.body).replace(/\s+/g, ' ').replace(/¹.*$/, '').trim();
      return '<button class="row' + (c.unread ? ' unread' : '') + (S.t === c.tid && (S.q || S.mb === c.mb) ? ' on' : '') + '" role="option" data-i="' + i + '">' +
        avatar(sent ? (e.to[0] || e.from) : e.from) +
        '<span class="who">' + hl(who) + (c.n > 1 ? '<i>' + c.n + '</i>' : '') + '</span><time datetime="' + e.at + '">' + short(e.t) + '</time>' +
        '<span class="sub">' + (S.q ? '<span class="mbx">' + esc(BOXES.find(function (b) { return b.id === c.mb; }).name) + '</span>' : '') + hl(P(e.subject)) + '</span>' +
        '<span class="snip">' + hl(snip) + '</span></button>';
    }).join('');
    OT.arrive($('list'), '.row', function (el) { var c = shown[+el.dataset.i]; return c ? c.mb + '|' + c.tid + '|' + c.n : el.dataset.i; }, S.mb + '|' + S.f + '|' + S.q);
  }

  // ---- reading pane ----
  function current() { return shown.findIndex(function (c) { return c.tid === S.t && (S.q ? true : c.mb === S.mb); }); }
  function renderRead() {
    var i = current(), c = shown[i];
    $('app').classList.toggle('reading', !!c);
    $('prevBtn').disabled = !c || i <= 0; $('nextBtn').disabled = !c || i >= shown.length - 1; $('unreadBtn').disabled = !c;
    $('pos').textContent = c ? (i + 1) + ' of ' + shown.length : '';
    if (!c) {
      $('read').innerHTML = '<div class="nothing"><div><svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="13" rx="2.6" fill="#E3E8EE"/><path d="M5.6 8.6 12 13.1l6.4-4.5" stroke="#fff" stroke-width="1.5" fill="none" stroke-linecap="round"/><circle cx="19.4" cy="6.4" r="3.1" fill="#5FC3EC" stroke="#fff" stroke-width="1.5"/></svg><b style="display:block;color:var(--ink);font-weight:500">Choose a conversation to read</b><p class="keys" style="margin:8px 0 0"><kbd>J</kbd> <kbd>K</kbd> to move, <kbd>/</kbd> to search</p></div></div>';
      return;
    }
    var msgs = msgsIn(c.mb, c.tid);
    // The same conversation drawn again (a refresh, a letter arriving): nothing is closed, emptied or scrolled. Only when
    // its letters change is the page drawn again, and then the scroll place and an open reply box are put back.
    var key = c.mb + '|' + c.tid, sig = key + '|' + msgs.map(function (m) { var l = m.links || {};
      // WHY the length and the records: a letter is first drawn from its 160-letter preview; its full words and chips come after.
      return m.id + (m.pending ? 'p' : '') + (m.failed ? 'f' : '') + (m.sent ? 's' : '') + String(m.body || '').length + (D.orders[l.order] ? 'o' : '') + (D.cases[l.case] ? 'c' : '') + (D.customers[l.customer_id] ? 'u' : '');
    }).join(',');
    if ($('read').dataset.sig === sig) return;
    var rd = $('read'), sameThread = rd.dataset.key === key, top = sameThread ? rd.scrollTop : 0, hadFocus = sameThread && rd.contains(document.activeElement) ? document.activeElement.id : '';
    var wasEnd = sameThread && rd.scrollTop + rd.clientHeight >= rd.scrollHeight - 30;
    rd.dataset.sig = sig; rd.dataset.key = key;
    var L = {}; msgs.forEach(function (m) { Object.keys(m.links || {}).forEach(function (k) { L[k] = m.links[k]; }); });
    var chips = '<span class="chip tagbox">' + esc(BOXES.find(function (b) { return b.id === c.mb; }).name) + '</span>';
    if (L.order && D.orders[L.order]) chips += '<button class="chip" data-rec="order" data-id="' + L.order + '">' + ico('order') + '<span class="k">Order</span>' + esc(OT.orderLabel(D.orders[L.order])) + '</button>';
    if (L.case && D.cases[L.case]) chips += '<button class="chip" data-go="frontdesk" data-k="case" data-id="' + L.case + '">' + OT.glyph('frontdesk', 16) + esc(D.cases[L.case].subject) + '</button>';
    var cid = L.customer_id || (L.order && D.orders[L.order] && D.orders[L.order].customer_id);
    if (cid && D.customers[cid]) chips += '<button class="chip" data-go="frontdesk" data-k="customer" data-id="' + cid + '">' + OT.glyph('frontdesk', 16) + esc(D.customers[cid].name) + '</button>';
    var last = msgs[msgs.length - 1], replyTo = msgs.slice().reverse().find(function (m) { return m.folder !== 'sent'; }) || last;
    $('read').innerHTML = '<div class="rin"><h2 class="subj">' + esc(P(msgs[0].subject).replace(/^Re:\s*/i, '')) + '</h2><div class="chips">' + chips + '</div>' +
      msgs.map(function (m, k) {
        var open = k === msgs.length - 1 || (m.folder !== 'sent' && !m.wasRead);
        return '<article class="msg' + (open ? '' : ' closed') + (m.pending ? ' is-sending' : '') + (m.failed ? ' is-failed' : '') + '"><button class="mh" data-tog>' + avatar(m.from, true) +
          '<span style="min-width:0"><span class="from"><span data-person="' + esc(m.from.name) + '">' + esc(m.from.name) + '</span><span>&lt;' + esc(m.from.address) + '&gt;</span></span>' +
          '<span class="to when-open">to ' + esc(m.to.map(function (p) { return p.name; }).join(', ')) + '</span><span class="to when-closed">' + esc(P(m.body).replace(/\s+/g, ' ').slice(0, 120)) + '</span></span>' +
          '<time datetime="' + m.at + '">' + (m.pending ? 'Sending…' : m.failed ? 'Not sent' : m.sent ? 'Sent' : long(m.t)) + '</time></button><div class="txt">' + bodyHtml(P(m.body)) + (m.failed ? '<p class="lb-fail">' + esc(P(m.error || 'That did not send.')) + ' <button class="btn" data-retry="' + m.id + '">Try again</button></p>' : '') + '</div></article>';
      }).join('') +
      '<div class="acts" id="acts"><button class="btn" data-reply="reply">' + ico('reply') + 'Reply</button><button class="btn" data-reply="fwd">' + ico('fwd') + 'Forward</button></div><div id="replyBox"></div></div>';
    $('read').dataset.replyTo = JSON.stringify({ name: replyTo.folder === 'sent' ? (replyTo.to[0] || {}).name : replyTo.from.name, address: replyTo.folder === 'sent' ? (replyTo.to[0] || {}).address : replyTo.from.address, subject: msgs[0].subject.replace(/^Re:\s*/i, ''), mb: c.mb, tid: c.tid, last: replyTo.id });
    msgs.forEach(function (m) { m.wasRead = true; });
    // Put things back as they were: an open reply box with what was typed, and the place in the conversation.
    if (REPLY[key]) openReply(REPLY[key].kind, true, hadFocus);
    rd.scrollTop = !sameThread ? 0 : wasEnd && msgs.length ? rd.scrollHeight : top;
  }

  function renderAll() {
    if (S.t) ALL.forEach(function (e) { if (e.thread_id === S.t) e.read = true; });
    renderRail(); renderList(); renderRead();
  }

  // ---- the record drawer ----
  var SLUGS = [['sandwich', 'emergency-sandwich'], ['bubble', 'bubble-wrap'], ['aeroplane', 'paper-aeroplane'], ['ice by post', 'ice-by-post'], ['sock', 'spare-sock'], ['trophy', 'trophy'], ['helmet', 'indoor-helmet'], ['jungle', 'pocket-jungle'], ['boombox', 'boombox-mini'], ['daypack', 'daypack'], ['pen', 'one-good-pen'], ['umbrella', 'other-umbrella'], ['stones', 'skimming-stones'], ['puddle', 'starter-puddle'], ['biscuit', 'biscuit-tin'], ['blip', 'blip']];
  function pic(name) { var n = name.toLowerCase(), s = SLUGS.find(function (x) { return n.indexOf(x[0]) >= 0; }); return s ? '<img src="/apps/lib/site/img/' + s[1] + '.jpg" alt="" loading="lazy">' : '<span class="ph"></span>'; }
  function emailsAbout(key, val) {
    var seen = {}, out = [];
    ALL.forEach(function (e) { if ((e.links || {})[key] === val && !seen[e.mailbox + e.thread_id]) { seen[e.mailbox + e.thread_id] = 1; out.push(e); } });
    return out;
  }
  function mailList(list) {
    if (!list.length) return '<p style="color:var(--ink-2);margin:0">None in these boxes.</p>';
    return list.map(function (e) { return '<button class="linkrow" data-open="' + e.mailbox + '|' + e.thread_id + '">' + ico(e.folder === 'sent' ? 'sent' : 'inbox') + '<span class="s">' + esc(P(e.subject)) + '</span><time>' + short(e.t) + '</time></button>'; }).join('');
  }
  function statusPill(s) { var bad = /late|lost|cancel|refund|open|escalat/i.test(s), ok = /deliver|resolv|paid|closed/i.test(s); return '<span class="pill ' + (bad ? 'bad' : ok ? 'ok' : 'sky') + '">' + esc(s.replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); })) + '</span>'; }
  // Fetches what a drawer needs (the engine's own order, customer or case), then draws it.
  async function openRecord(kind, id) {
    try {
      if (kind === 'order') {
        var o = await getRec('order', id);
        if (o) { await getRec('customer', o.customer_id); await mailAbout('order', id, o.number.replace(/\D/g, '')); }
      } else if (kind === 'customer') { await getRec('customer', id); await getRec('orders', id); }
      else if (kind === 'case') { await getRec('case', id); }
    } catch (err) { toast('That record will not open.'); return; }
    if (kind === 'order' && !D.orders[id] || kind === 'customer' && !D.customers[id] || kind === 'case' && !D.cases[id]) { toast('That record will not open.'); return; }
    drawRecord(kind, id);
  }
  // One record from the engine, kept in D in the shape the drawer draws.
  async function getRec(kind, id) {
    if (!id) return null;
    var res;
    if (kind === 'order') { if (D.orders[id]) return D.orders[id]; res = await read('get_order', { order_number: id }); if (res.ok) D.orders[id] = res.data; return D.orders[id]; }
    if (kind === 'case') { if (D.cases[id]) return D.cases[id]; res = await read('get_case', { case_number: id }); if (res.ok) D.cases[id] = res.data; return D.cases[id]; }
    if (kind === 'customer') {
      if (D.customers[id]) return D.customers[id];
      res = await read('get_customer', { customer_id: id });
      if (res.ok) { var c = res.data, a = (c.addresses || [])[0] || {}; D.customers[id] = { id: c.id, name: c.name, email: c.email, town: a.town || '', since: c.created_at, orders: 0 }; }
      return D.customers[id];
    }
    if (kind === 'orders') {
      if (D.customers[id] && D.customers[id].list) return D.customers[id].list;
      res = await read('list_orders', { customer_id: id });
      if (res.ok && D.customers[id]) { D.customers[id].list = res.data.orders; D.customers[id].orders = res.data.orders.length; }
      return res.ok ? res.data.orders : [];
    }
  }
  // Mail mentioning an order, found by its number in the shop's own boxes, so the drawer lists it.
  async function mailAbout(key, id, digits) {
    var got = await Promise.all(['hello', 'orders'].map(function (mb) { return read('list_emails', { mailbox: mb, search: digits, limit: 8 }); }));
    got.forEach(function (r) { if (r.ok) merge(r.data.emails); });
  }
  function drawRecord(kind, id) {
    var h = '', title = '', k = '';
    if (kind === 'order') {
      var o = D.orders[id], cu = D.customers[o.customer_id]; k = 'Order'; title = OT.orderLabel(o);
      var steps = '<li class="done"><b>Ordered</b><span>' + long(new Date(o.placed_at)) + '</span></li>';
      (o.shipments || []).forEach(function (s) {
        if (s.dispatched_at) steps += '<li class="done"><b>Handed to ' + esc(s.carrier) + '</b><span>' + long(new Date(s.dispatched_at)) + '</span></li>';
        if (s.eta) steps += '<li class="' + (s.delivered_at ? 'done' : '') + '"><b>Expected</b><span>' + dateOnly(s.eta) + '</span></li>';
        if (s.delivered_at) steps += '<li class="' + (s.note ? 'warn' : 'done') + '"><b>Delivered</b><span>' + long(new Date(s.delivered_at)) + '</span>' + (s.note ? '<span class="note">' + esc(s.note) + '</span>' : '') + '</li>';
        else steps += '<li><b>' + esc(s.status.replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); })) + '</b>' + (s.note ? '<span class="note">' + esc(s.note) + '</span>' : '') + '</li>';
      });
      h = '<div>' + statusPill(o.status) + '</div>' +
        '<div class="dsec"><h3>Items</h3><div class="items">' + o.items.map(function (it) {
          var parts = it.name.split(', '); return '<div class="item">' + pic(it.name) + '<div><b>' + esc(parts[0]) + '</b><span>' + esc(parts.slice(1).join(', ')) + ' · ' + it.qty + ' × ' + money(it.unit_price) + '</span></div><span class="p">' + money(it.qty * it.unit_price) + '</span></div>';
        }).join('') + '</div><div class="sum"><div><span>Items</span><span>' + money(o.totals.items) + '</span></div><div><span>Delivery</span><span>' + money(o.totals.delivery) + '</span></div>' + (o.totals.discount ? '<div><span>Discount</span><span>−' + money(o.totals.discount) + '</span></div>' : '') + '<div><span>Total</span><span>' + money(o.totals.total) + '</span></div></div></div>' +
        '<div class="dsec"><h3>Delivery</h3><ul class="track">' + steps + '</ul></div>' +
        '<div class="dsec"><h3>Details</h3><dl class="kv"><dt>Customer</dt><dd>' + (cu ? '<button class="more" data-rec="customer" data-id="' + cu.id + '" style="text-decoration:underline;text-underline-offset:3px">' + esc(cu.name) + '</button>' : '') + '</dd><dt>Paid with</dt><dd>' + esc(o.payment.method) + (o.payment.refunded ? ' · ' + money(o.payment.refunded) + ' refunded' : '') + '</dd><dt>Send to</dt><dd>' + esc([o.delivery.address.line1, o.delivery.address.town, o.delivery.address.postcode].join(', ')) + '</dd><dt>Service</dt><dd>' + esc(o.delivery.method.replace(/^./, function (c) { return c.toUpperCase(); })) + '</dd></dl></div>' +
        '<div class="dsec"><h3>Mail about this order</h3>' + mailList(emailsAbout('order', id)) + '</div>' + leads(o);
    } else if (kind === 'customer') {
      var c = D.customers[id]; k = 'Customer'; title = c.name;
      var ords = c.list || [];
      h = '<dl class="kv"><dt>Email</dt><dd>' + esc(c.email) + '</dd><dt>Town</dt><dd>' + esc(c.town) + '</dd><dt>Customer since</dt><dd>' + dateOnly(c.since) + '</dd><dt>Orders</dt><dd>' + c.orders + '</dd></dl>' +
        (ords.length ? '<div class="dsec"><h3>Recent orders</h3>' + ords.map(function (o) { return '<button class="linkrow" data-rec="order" data-id="' + o.number + '">' + ico('order') + '<span class="s">' + esc(o.items.map(function (i) { return String(i).replace(/^\d+ x /, '').split(',')[0]; }).join(', ')) + '</span><time>' + short(new Date(o.placed_at)) + '</time></button>'; }).join('') + '</div>' : '') +
        '<div class="dsec"><h3>Mail</h3>' + mailList(emailsAbout('customer_id', id)) + '</div>';
    } else if (kind === 'case') {
      var cs = D.cases[id]; k = 'Case'; title = cs.subject;
      h = '<div style="display:flex;gap:8px;flex-wrap:wrap">' + statusPill(cs.status) + (cs.is_complaint ? '<span class="pill bad">Complaint' + (cs.complaint_stage ? ', stage ' + cs.complaint_stage : '') + '</span>' : '') + '</div>' +
        '<div class="dsec"><h3>' + esc(cs.subject) + '</h3><dl class="kv"><dt>Opened</dt><dd>' + long(new Date(cs.opened_at)) + '</dd><dt>Type</dt><dd>' + esc(cs.category.replace(/^./, function (x) { return x.toUpperCase(); })) + '</dd>' + (cs.related && cs.related.order ? '<dt>Order</dt><dd><button data-rec="order" data-id="' + cs.related.order + '" style="text-decoration:underline;text-underline-offset:3px">' + P(cs.related.order) + '</button></dd>' : '') + '</dl></div>' +
        '<div class="dsec"><h3>Notes</h3>' + (cs.notes || []).map(function (n) { return '<div class="note2"><span>' + long(new Date(n.at)) + ' · ' + esc(String(n.by).replace(/_/g, ' ')) + '</span>' + esc(P(n.text)) + '</div>'; }).join('') + '</div>';
    }
    $('drawer').innerHTML = '<div class="dhead"><div><div class="k">' + k + '</div><h2>' + esc(title) + '</h2></div><span class="sp"></span><button class="iconbtn" data-close aria-label="Close"><svg class="ico" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div><div class="dbody">' + h + '</div>';
    $('drawer').classList.add('on'); $('drawer').setAttribute('aria-hidden', 'false'); $('scrim').classList.add('on');
    setTimeout(function () { var b = $('drawer').querySelector('[data-close]'); if (b) b.focus(); }, 50);
  }
  function leads(o) {
    var made = [];
    o.items.forEach(function (it) { var sl = OT.slug(it.name); (D.suppliers || []).forEach(function (s) { if (s.products.indexOf(sl) >= 0 && made.indexOf(s) < 0) made.push(s); }); });
    return '<div class="dsec"><h3>Where it leads</h3>' +
      made.map(function (s) { return '<button class="linkrow" data-q="' + esc(s.name) + '">' + ico('truck2') + '<span class="s">Made by ' + esc(s.name) + '</span></button>'; }).join('') +
      '<button class="linkrow" data-go="kettle" data-k="q" data-id="order ' + o.number.replace(/\D/g, '') + '">' + OT.glyph('kettle', 20) + '<span class="s">What the team said about it</span></button>' +
      '<button class="linkrow" data-go="frontdesk" data-k="customer" data-id="' + o.customer_id + '">' + OT.glyph('frontdesk', 20) + '<span class="s">' + esc((D.customers[o.customer_id] || {}).name || 'The customer') + '’s page</span></button></div>';
  }
  function closeDrawer() { $('drawer').classList.remove('on'); $('drawer').setAttribute('aria-hidden', 'true'); $('scrim').classList.remove('on'); }

  // ---- writing ----
  var toastTimer, undo = null;
  function toast(t, u) { $('toastT').textContent = t; undo = u || null; $('toastU').hidden = true; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(function () { $('toast').classList.remove('on'); }, 5000); }
  // ---- people and who a letter is from ----
  var people = createPeople(world), TEAMBOX = {};
  people.cards(document);
  people.TEAM.forEach(function (t) { TEAMBOX[t.box] = t; });
  // The shared boxes can be signed by anyone on the team; a colleague's own box only ever by that colleague.
  function fromHtml(mb, forReply) {
    var own = TEAMBOX[mb], name = function (b) { return (BOXES.find(function (x) { return x.id === b; }) || {}).name || b; };
    if (forReply && own) return '<option value="' + mb + '|' + own.id + '">' + esc(own.name) + '</option>';
    if (forReply) return people.TEAM.map(function (t) { return '<option value="' + mb + '|' + t.id + '"' + (t.id === 'S-01' ? ' selected' : '') + '>' + esc(t.name) + (t.id === 'S-01' ? ' (you)' : '') + '</option>'; }).join('');
    return '<optgroup label="Team">' + people.TEAM.map(function (t) { return '<option value="' + t.box + '|' + t.id + '"' + (own && own.box === t.box || (!own && false) ? ' selected' : '') + '>' + esc(t.name) + '</option>'; }).join('') + '</optgroup>' +
      '<optgroup label="Shared">' + people.SHARED.map(function (b) { return '<option value="' + b.box + '|S-01"' + (b.box === mb ? ' selected' : '') + '>' + esc(b.name) + '</option>'; }).join('') + '</optgroup>';
  }
  function fromParts(v) { var a = String(v || '').split('|'), t = people.TEAM.find(function (x) { return x.id === a[1]; }); return { mb: a[0], as: a[1], name: t ? t.name : 'Mr Fezziwig', address: a[0] + '@overthought.example' }; }
  // A letter on its way: shown in its conversation (and in Sent) at once, marked Sending, then settled or marked not sent.
  var localN = 0;
  function addLocal(o) {
    var f = fromParts(o.from), name = TEAMBOX[f.mb] ? TEAMBOX[f.mb].name : f.name;
    var e = { id: 'local-' + (++localN), local: true, pending: true, mailbox: f.mb, folder: 'sent', thread_id: o.tid || 'local-t' + localN, from: { name: name, address: f.address },
      to: o.to, cc: [], subject: o.subject, body: o.body, at: OT.RAW_NOW, read: true, links: {}, input: o.input };
    norm(e); e.wasRead = true; ALL.push(e); ALL.sort(function (a, b) { return older(b, a); });
    return e;
  }
  function dropLocal(e) { var i = ALL.indexOf(e); if (i >= 0) ALL.splice(i, 1); }
  // The real letter has arrived from the server: the stand-in for it goes.
  function dropSettled(list) {
    ALL = ALL.filter(function (e) {
      if (!e.local || e.pending) return true;
      return !list.some(function (x) { return x.folder === 'sent' && x.id !== e.id && x.mailbox === e.mailbox && P(x.body || '').slice(0, 30) === P(e.body).slice(0, 30); });
    });
  }
  async function sendLocal(e) {
    e.pending = true; e.failed = false; renderAll();
    var res = await world.call(e.input.forward ? 'forward_email' : 'send_email', e.input.forward ? { email_id: e.input.forward, mailbox: e.input.mailbox, to: e.input.to, body: e.input.body, as: e.input.as } : e.input);
    e.pending = false;
    if (!res.ok) { e.failed = true; e.error = res.error && res.error.message || 'That did not send.'; renderAll(); return false; }
    e.sent = true; renderAll();
    await refresh(true);
    return true;
  }
  // A real send: the engine stores the letter, files it in Sent and delivers it. Replies come back on their own.
  async function sendMail(input) {
    var res = await world.call(input.forward ? 'forward_email' : 'send_email', input.forward ? { email_id: input.forward, mailbox: input.mailbox, to: input.to, body: input.body } : input);
    if (!res.ok) { toast(res.error && res.error.message || 'That did not send.'); return null; }
    return res.data;
  }
  // 'Mr Toad', 'toad@' or a full address all become an address the engine accepts.
  function addrs(text) { return String(text || '').split(/[,;]/).map(function (x) { var b = boxFor(x); return b ? b.full : x.trim(); }).filter(Boolean); }
  // 'hello@overthought.example', 'hello@' or 'hello' all mean the hello box
  function boxFor(addr) {
    var a = String(addr || '').trim().toLowerCase().replace(/^.*<|>$/g, '');
    return BOXES.find(function (b) { return a === b.full || a === b.id + '@' || a === b.id || a === b.name.toLowerCase(); }) || null;
  }
  function openReply(kind, restore, focusId) {
    var r = JSON.parse($('read').dataset.replyTo || '{}'), key = r.mb + '|' + r.tid, d = REPLY[key];
    if (d && !restore) { var f0 = $('rBody') || $('rTo'); if (f0) f0.focus(); if (d.kind === kind) return; }
    d = REPLY[key] = (restore && d) || { kind: kind, from: '', to: '', body: '' };
    kind = d.kind;
    $('replyBox').innerHTML = '<div class="reply"><div class="rfrom">From <select id="rFrom" aria-label="From">' + fromHtml(r.mb, true) + '</select></div><div class="to">' + (kind === 'fwd' ? 'To <input id="rTo" style="border:0;outline:0;width:70%" placeholder="A name or an address" autocomplete="off">' : 'To <b data-person="' + esc(r.name) + '">' + esc(r.name) + '</b> &lt;' + esc(r.address) + '&gt;') + '</div><p class="lb-note" id="rNote" role="alert" hidden></p><textarea id="rBody" aria-label="Your reply"></textarea><div class="foot"><button class="btn pri" id="rSend">Send</button><span class="sp"></span><button class="iconbtn" id="rBin" aria-label="Discard"><svg class="ico" viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/></svg></button></div></div>';
    $('acts').style.display = 'none';
    if (d.from) $('rFrom').value = d.from;
    $('rBody').value = d.body; if (kind === 'fwd') { $('rTo').value = d.to; people.suggest($('rTo')); }
    // What is typed is kept as it is typed, so a refresh can put it back.
    $('rBody').addEventListener('input', function () { d.body = this.value; });
    $('rFrom').addEventListener('change', function () { d.from = this.value; });
    if ($('rTo')) $('rTo').addEventListener('input', function () { d.to = this.value; $('rNote').hidden = true; });
    var f = kind === 'fwd' && !d.to ? $('rTo') : $('rBody');
    if (!restore) { f.focus(); $('read').scrollTop = $('read').scrollHeight; } else if (focusId) { var again = $(focusId); if (again) { again.focus(); try { again.setSelectionRange(again.value.length, again.value.length); } catch (e) { /* a select has no caret */ } } }
    $('rBin').onclick = function () { delete REPLY[key]; $('replyBox').innerHTML = ''; $('acts').style.display = ''; };
    $('rSend').onclick = async function () {
      var body = $('rBody').value.trim(); if (!body) { $('rBody').focus(); return; }
      var from = $('rFrom').value, f = fromParts(from), e;
      if (kind === 'fwd') {
        var got = await people.resolve($('rTo').value);
        if (!got.to.length || got.unknown.length) { $('rNote').textContent = got.unknown.length ? 'No one here has the address ' + got.unknown.join(', ') + '.' : 'Say who to send it to.'; $('rNote').hidden = false; $('rTo').focus(); return; }
        e = addLocal({ from: from, to: got.people.map(function (x) { return { name: x.name, address: x.email }; }), subject: 'Fwd: ' + r.subject, body: body, input: { forward: r.last, mailbox: r.mb, to: got.to, body: body, as: f.as } });
      } else e = addLocal({ from: from, tid: r.tid, to: [{ name: r.name, address: r.address }], subject: 'Re: ' + r.subject, body: body, input: { mailbox: r.mb, reply_to_id: r.last, body: body, as: f.as } });
      delete REPLY[key]; $('replyBox').innerHTML = ''; $('acts').style.display = '';
      renderAll();
      if (!(await sendLocal(e))) toast('That did not send. Your letter is still there: try again.');
    };
  }
  function openComposer(to) {
    $('composer').classList.add('on'); $('cFrom').innerHTML = fromHtml(S.mb, false); $('cTo').value = to || ''; $('cSub').value = ''; $('cBody').value = ''; $('cNote').hidden = true; (to ? $('cSub') : $('cTo')).focus();
  }

  // ---- events ----
  document.addEventListener('click', function (ev) {
    var t = ev.target.closest('button,a'); if (!t) { if (!ev.target.closest('.me')) $('meCard').classList.remove('on'); return; }
    if (t.dataset.mb) { S.q = ''; $('q').value = ''; $('searchWrap').classList.remove('has'); S.mb = t.dataset.mb; S.f = t.dataset.f; S.t = null; writeHash(); go(); closeRail(); return; }
    if (t.classList.contains('tab')) { S.f = t.dataset.f; S.t = null; writeHash(); go(); return; }
    if (t.classList.contains('row')) { var c = shown[+t.dataset.i]; S.t = c.tid; if (S.q) S.mbHit = c.mb; else S.mb = c.mb; writeHash(); go(); $('read').focus && $('read').setAttribute('tabindex', '-1'); return; }
    if (t.hasAttribute('data-tog')) { t.parentNode.classList.toggle('closed'); return; }
    if (t.dataset.go) { var pr = {}; pr[t.dataset.k] = t.dataset.id; OT.open(t.dataset.go, pr); return; }
    if (t.dataset.q) { closeDrawer(); S.q = t.dataset.q; $('q').value = S.q; $('searchWrap').classList.add('has'); S.t = null; writeHash(); go(); return; }
    if (t.dataset.rec) { openRecord(t.dataset.rec, t.dataset.id); return; }
    if (t.dataset.open) { var p = t.dataset.open.split('|'); closeDrawer(); S.q = ''; $('q').value = ''; $('searchWrap').classList.remove('has'); S.mb = p[0]; var m = ALL.find(function (e) { return e.mailbox === p[0] && e.thread_id === p[1]; }); S.f = m.folder; S.t = p[1]; writeHash(); go(); return; }
    if (t.hasAttribute('data-close')) { closeDrawer(); return; }
    if (t.dataset.reply) { openReply(t.dataset.reply); return; }
    if (t.dataset.retry) { var le = ALL.find(function (x) { return x.id === t.dataset.retry; }); if (le) sendLocal(le); return; }
  });
  $('scrim').onclick = closeDrawer;
  $('meBtn').onclick = function (e) { e.stopPropagation(); var on = $('meCard').classList.toggle('on'); this.setAttribute('aria-expanded', on); };
  $('backBtn').onclick = function () { S.t = null; writeHash(); renderList(); renderRead(); };
  $('prevBtn').onclick = function () { step(-1); };
  $('nextBtn').onclick = function () { step(1); };
  $('unreadBtn').onclick = function () {
    var c = shown[current()]; if (!c) return;
    var last = msgsIn(c.mb, c.tid).filter(function (m) { return m.folder !== 'sent'; }).pop(); if (last) { last.read = false; last.wasRead = false; world.call('mark_email', { email_id: last.id, mark: 'unread' }).then(function () { return loadDir(); }).then(renderAll); }
    S.t = null; writeHash(); renderAll(); toast('Marked as unread.');
  };
  function step(d) { var i = current() + d; if (i < 0 || i >= shown.length) return; S.t = shown[i].tid; if (!S.q) S.mb = shown[i].mb; writeHash(true); go(); var r = document.querySelector('.row.on'), l = $('list'); if (r && (r.offsetTop < l.scrollTop || r.offsetTop > l.scrollTop + l.clientHeight - 80)) l.scrollTop = r.offsetTop - 60; }
  var qt;
  $('q').addEventListener('input', function () {
    clearTimeout(qt); var v = this.value; $('searchWrap').classList.toggle('has', !!v);
    qt = setTimeout(function () { S.q = v.trim(); S.t = null; writeHash(true); go(); }, 250);
  });
  $('q').addEventListener('keydown', function (e) { if (e.key === 'Escape') { this.value = ''; S.q = ''; $('searchWrap').classList.remove('has'); writeHash(true); go(); this.blur(); } if (e.key === 'Enter' && shown[0]) { S.t = shown[0].tid; writeHash(); go(); } });
  $('clearQ').onclick = function (e) { e.preventDefault(); $('q').value = ''; S.q = ''; S.t = null; $('searchWrap').classList.remove('has'); writeHash(); go(); $('q').focus(); };
  $('composeBtn').onclick = function () { closeRail(); openComposer(); };
  $('cClose').onclick = $('cBin').onclick = function () { $('composer').classList.remove('on'); };
  people.suggest($('cTo'));
  $('cTo').addEventListener('input', function () { $('cNote').hidden = true; });
  $('cSend').onclick = async function () {
    var got = await people.resolve($('cTo').value);
    if (!got.to.length || got.unknown.length) { $('cNote').textContent = got.unknown.length ? 'No one here has the address ' + got.unknown.join(', ') + '.' : 'Say who it is for.'; $('cNote').hidden = false; $('cTo').focus(); return; }
    var from = $('cFrom').value, f = fromParts(from), subject = $('cSub').value.trim() || '(no subject)', body = $('cBody').value;
    var e = addLocal({ from: from, to: got.people.map(function (x) { return { name: x.name, address: x.email }; }), subject: subject, body: body, input: { mailbox: f.mb, to: got.to, subject: subject, body: body, as: f.as } });
    $('composer').classList.remove('on'); renderAll(); toast('Sending…');
    if (await sendLocal(e)) toast('Message sent.'); else toast('That did not send. It is in Sent: try again there.');
  };
  $('toastU').onclick = function () { if (undo) undo(); $('toast').classList.remove('on'); };
  function closeRail() { $('rail').classList.remove('on'); $('rscrim').classList.remove('on'); }
  $('menuBtn').onclick = function () { $('rail').classList.add('on'); $('rscrim').classList.add('on'); };
  $('rscrim').onclick = closeRail;
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeDrawer(); closeRail(); $('meCard').classList.remove('on'); return; }
    if (/INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key === '/') { e.preventDefault(); $('q').focus(); }
    else if (e.key === 'j') step(1);
    else if (e.key === 'k') step(-1);
    else if (e.key === 'c') { e.preventDefault(); openComposer(); }
    else if (e.key === 'r' && S.t) { e.preventDefault(); openReply('reply'); }
  });
  window.addEventListener('popstate', function () { readHash(); go(); });
  window.addEventListener('hashchange', function () { readHash(); closeDrawer(); go(); });

  // ---- loading from the sandbox ----
  var loadedKey = '', goSeq = 0;
  // Unread letters per box, for the rail.
  async function loadDir() {
    var res = await read('list_mailboxes', {});
    if (res.ok) res.data.mailboxes.forEach(function (b) { DIR[b.mailbox] = b.unread || 0; });
  }
  // The three folders of one box (the newest page of each).
  async function loadBox(mb) {
    var got = await Promise.all(FOLDERS.map(function (f) { return read('list_emails', { mailbox: mb, folder: f[0], limit: PAGE }); }));
    got.forEach(function (r, i) { if (r.ok) { merge(r.data.emails); more[mb + '|' + FOLDERS[i][0]] = r.data.emails.length === PAGE; } });
  }
  // Search runs in every box at once, as the site's does.
  async function runSearch() {
    var got = await Promise.all(BOXES.map(function (b) { return read('list_emails', { mailbox: b.id, search: S.q, limit: 12 }); }));
    HITS = []; got.forEach(function (r) { if (r.ok) { merge(r.data.emails); HITS = HITS.concat(r.data.emails.map(function (e) { return ALL.find(function (x) { return x.id === e.id; }); })); } });
    HITS.sort(function (a, b) { return b.t - a.t; });
  }
  // The open conversation, in full, with the records it links to, so the chips can show.
  async function loadThread() {
    var c = shown[current()], mb = c ? c.mb : S.mb;
    var res = await read('get_email_thread', { thread_id: S.t, mailbox: mb });
    if (!res.ok) return false;
    res.data.messages.forEach(function (m) { m.mailbox = m.mailbox || mb; });
    merge(res.data.messages);
    var L = {}; res.data.messages.forEach(function (m) { Object.assign(L, m.links || {}); });
    await Promise.all([getRec('order', L.order), getRec('case', L.case), getRec('customer', L.customer_id)]);
    return true;
  }
  // Marks what was just read as read, with the real tool, as a person reading mail would.
  async function markRead() {
    var unread = ALL.filter(function (e) { return e.thread_id === S.t && e.folder !== 'sent' && e.folder !== 'drafts' && e.unreadOnServer; });
    if (!unread.length) return;
    unread.forEach(function (e) { e.unreadOnServer = false; });
    await Promise.all(unread.map(function (e) { return world.call('mark_email', { email_id: e.id, mark: 'read' }); }));
    await loadDir(); renderRail();
  }
  // Brings the screen up to date for where the person is: the list, then the conversation.
  async function go(force) {
    var seq = ++goSeq, key = S.q ? 'q:' + S.q : 'b:' + S.mb;
    if (force || key !== loadedKey) { if (S.q) await runSearch(); else await loadBox(S.mb); loadedKey = key; if (seq !== goSeq) return; }
    // Opening straight onto a conversation that is not in the chosen folder: find where it lives.
    if (S.t && !S.q && !convos(S.mb, S.f).some(function (c) { return c.tid === S.t; })) { var hit = ALL.find(function (e) { return e.thread_id === S.t && e.mailbox === S.mb; }); if (hit) S.f = hit.folder; }
    renderAll();
    if (S.t) {
      var ok = await loadThread(); if (seq !== goSeq) return;
      if (ok) { ALL.forEach(function (e) { if (e.thread_id === S.t && e.read === false) e.unreadOnServer = true; }); markRead(); renderAll(); }
    }
  }
  async function refresh(force) { await loadDir(); await go(true); }
  // New mail, someone replying, another app changing things: look again, calmly.
  var timer, lastTotal = null;
  function total() { return Object.keys(DIR).reduce(function (n, k) { return n + DIR[k]; }, 0); }
  world.onChange(function (ch) {
    if (ch.reset) { location.reload(); return; }
    if (ch.entries && !ch.entries.some(function (e) { return !(e.actor && e.actor.session === 'screen'); })) return;
    clearTimeout(timer);
    timer = setTimeout(async function () {
      var before = total(); await loadDir();
      if (total() > before) toast('New mail has arrived.');
      await go(true);
    }, 300);
  });
  window.addEventListener('beforeunload', function () {});

  (async function start() {
    try { var c = await world.clock(); if (c && c.now) OT.setNow(c.now); } catch (e) { /* keep the default clock */ }
    await loadDir();
    readHash();
    await go(true);
    if (!location.hash) writeHash(true);
  })();
})();

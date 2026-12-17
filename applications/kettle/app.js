// Kettle: the staff chat, to the look of tools/kettle.html on the public site, working on the live sandbox.
// Channels and direct messages are read through the shared client; sending and reacting are the engine's own tools,
// so colleagues answer (the walk-in voices). You are Mr Fezziwig, who runs the place.
// Hash: #ch=orders, #ch=dm:S-06, #q=Emilia, #msg=CH-003949
import { getClient } from "../lib/client.js";
import { createPeople } from "../lib/site-kit/people.js";

(function () {
  var world = getClient();
  var pp = createPeople(world);
  pp.cards(document);
  var $ = function (id) { return document.getElementById(id); }, esc = OT.esc, P = OT.plain;
  var ME = 'S-01';
  var STAFF = {};
  var ROLE = { manager: 'Manager', finance: 'Finance', warehouse: 'Warehouse', support_lead: 'Customer help lead', support_agent: 'Customer help', buyer: 'Buyer', marketing: 'Marketing', technician: 'Repairs' };
  var ABOUT = { general: 'Notices for everyone.', orders: 'Orders that need a person: late, wrong, stuck.', customers: 'Complaints, reviews and anything a customer said.', stockroom: 'Stock in, stock out, and the shelves.', money: 'Bills, takings and the bank.', marketing: 'Posts, campaigns and the newsletter.', random: 'Everything else.' };
  var EMO = { thanks: '🙏', seen: '👀', good: '👍', agreed: '✅', ha: '😄', noted: '📝' };
  var PAGE = 100;
  var CH = [];            // channel names, in the engine's order
  var all = [];           // every message seen, oldest first
  var S = { ch: 'general', q: '', thread: null, hit: null, as: 'S-01' };
  var DR = {};            // half-typed messages, per channel or thread, so nothing typed is lost to a refresh
  var seen = {};          // newest message id the person has looked at, per channel (kept for this tab)
  try { seen = JSON.parse(sessionStorage.getItem('ot-kettle-seen') || '{}'); } catch (e) { seen = {}; }
  var saveSeen = function () { try { sessionStorage.setItem('ot-kettle-seen', JSON.stringify(seen)); } catch (e) { /* storage blocked */ } };
  var idNum = function (id) { return parseInt(String(id).replace(/\D/g, ''), 10) || 0; };
  var read = function (tool, input) { return world.call(tool, input, { screen: true }); };
  $('menu').innerHTML = OT.ico('menu'); $('sIco').innerHTML = OT.ico('search');
  $('meAv').outerHTML = OT.av('Mr Fezziwig');
  document.querySelector('.me > span').textContent = 'Mr Fezziwig';

  function merge(list) {
    var byId = {}; all.forEach(function (m) { byId[m.id] = m; });
    list.forEach(function (m) { if (byId[m.id]) Object.assign(byId[m.id], m); else { all.push(m); byId[m.id] = m; } });
    all.sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : idNum(a.id) - idNum(b.id); });
  }
  var dmKey = function (m) { return m.dm ? m.dm.slice().sort().join('|') : null; };
  // The other person in a conversation with me, from a direct message.
  var other = function (m) { return m.dm.filter(function (x) { return x !== ME; })[0] || m.dm[0]; };
  function inCh(m, ch) { return ch.indexOf('dm:') === 0 ? !!m.dm && m.dm.indexOf(ME) >= 0 && other(m) === ch.slice(3) : m.channel === ch; }
  function roots(ch) { return all.filter(function (m) { return inCh(m, ch) && !m.thread_parent; }); }
  function replies(id) { return all.filter(function (m) { return m.thread_parent === id; }); }
  function newest(ch) { var l = all.filter(function (m) { return inCh(m, ch) && m.from !== ME; }); return l.length ? idNum(l[l.length - 1].id) : 0; }
  // New to me: written by someone else after I last looked and, for direct messages, today (older talk is history, not news).
  function unread(ch) { var today = OT.RAW_NOW.slice(0, 10); return all.filter(function (m) { return inCh(m, ch) && m.from !== ME && idNum(m.id) > (seen[ch] || 0) && (ch.indexOf('dm:') !== 0 || m.at.slice(0, 10) >= today); }).length; }
  function markSeen(ch) { seen[ch] = Math.max(seen[ch] || 0, newest(ch)); saveSeen(); }
  var people = function () { return Object.keys(STAFF).filter(function (id) { return id !== ME; }); };
  function lastDm(id) { var l = all.filter(function (m) { return inCh(m, 'dm:' + id); }); return l.length ? l[l.length - 1].at : ''; }

  function side() {
    var h = '<div class="ws">' + OT.glyph('kettle', 26) + 'Overthought &amp; Co.</div><div class="grp">Channels</div>' +
      CH.map(function (c) { var n = unread(c); return '<button class="ch' + (S.ch === c && !S.q ? ' on' : '') + (n ? ' unread' : '') + '" data-ch="' + esc(c) + '">' + OT.ico('hash') + esc(c) + (n ? '<span class="dot"></span>' : '') + '</button>'; }).join('') +
      '<div class="grp">Direct messages</div><button class="ch newdm" data-newdm>' + OT.ico('plus') + 'New message</button>' +
      people().sort(function (a, b) { return lastDm(b).localeCompare(lastDm(a)); }).map(function (id) {
        var p = STAFF[id], n = unread('dm:' + id);
        return '<button class="ch' + (S.ch === 'dm:' + id && !S.q ? ' on' : '') + (n ? ' unread' : '') + '" data-ch="dm:' + id + '">' + OT.av(p.name) + esc(p.name) + (n ? '<span class="dot"></span>' : '') + '</button>';
      }).join('');
    $('side').innerHTML = h;
  }
  // Order mentions become links to the tool that holds them. Codes become words.
  function linkify(m) { return esc(P(m.text)).replace(/\b([Oo]rder) (\d{5})\b/g, '<a data-order="$2">$1 $2</a>'); }
  function msgHtml(m, prev, inThread) {
    var cont = prev && prev.from === m.from && (new Date(m.at) - new Date(prev.at)) < 6 * 6e4 && !inThread;
    var rs = {}; (m.reactions || []).forEach(function (r) { (rs[r.mark] = rs[r.mark] || []).push(r.by); });
    var rh = Object.keys(rs).map(function (k) { return '<button data-react="' + m.id + '|' + k + '" class="' + (rs[k].indexOf(ME) >= 0 ? 'mine' : '') + '" title="' + esc(rs[k].map(function (b) { return STAFF[b] ? STAFF[b].name : b; }).join(', ')) + '">' + (EMO[k] || '') + ' ' + rs[k].length + '</button>'; }).join('');
    var rep = inThread ? [] : replies(m.id);
    return '<div class="msg' + (m.pending ? ' is-sending' : '') + (m.failed ? ' is-failed' : '') + (cont ? ' cont' : '') + (S.hit === m.id ? ' hit' : '') + '" id="m-' + esc(m.id) + '"><time class="side-t">' + OT.time(m.at) + '</time>' + OT.av(m.from_name) +
      '<div><div class="who"><span data-person="' + esc(m.from_name) + '">' + esc(m.from_name) + '</span><time>' + (m.pending ? 'Sending…' : m.failed ? 'Not sent' : OT.time(m.at)) + '</time></div><div class="txt">' + linkify(m) + '</div>' + (m.failed ? '<div class="fail">' + esc(P(m.error)) + ' <button data-retry="' + esc(m.id) + '">Try again</button></div>' : '') +
      (rh ? '<div class="rx">' + rh + '</div>' : '') +
      (rep.length ? '<button class="thr" data-thread="' + esc(m.id) + '">' + rep.slice(0, 3).map(function (r) { return OT.av(r.from_name); }).join('') + rep.length + (rep.length === 1 ? ' reply' : ' replies') + '<span style="color:var(--ink-3);font-weight:400">' + OT.short(rep[rep.length - 1].at) + '</span></button>' : '') + '</div></div>';
  }
  function feedHtml(list, inThread) {
    var h = '', lastDay = '', prev = null;
    list.forEach(function (m) {
      var d = OT.dayName(m.at);
      if (d !== lastDay && !inThread) { h += '<div class="day"><span>' + d + '</span></div>'; lastDay = d; prev = null; }
      h += msgHtml(m, prev, inThread); prev = m;
    });
    return h;
  }
  function main() {
    if (S.q) {
      var q = S.q.toLowerCase(), res = all.filter(function (m) { return (P(m.text) + ' ' + m.text + ' ' + m.from_name).toLowerCase().indexOf(q) >= 0 && (!m.dm || m.dm.indexOf(ME) >= 0); }).reverse().slice(0, 60);
      $('main').innerHTML = '<div class="mh"><h1>' + OT.ico('search') + 'Results</h1><p>' + res.length + ' messages for “' + esc(S.q) + '”</p></div><div class="feed scroll results">' +
        (res.length ? res.map(function (m) { return '<div class="msg" data-jump="' + esc(m.id) + '">' + OT.av(m.from_name) + '<div><div class="who">' + esc(m.from_name) + '<time>' + OT.short(m.at) + '</time></div><div class="txt">' + esc(P(m.text)) + '</div><div class="where">' + (m.channel ? '#' + esc(m.channel) : 'Direct message') + '</div></div></div>'; }).join('') : '<div class="empty">No messages match.</div>') + '</div>';
      return;
    }
    var isDm = S.ch.indexOf('dm:') === 0, who = isDm ? STAFF[S.ch.slice(3)] : null;
    if (isDm && !who) { S.ch = CH[0] || 'general'; isDm = false; }
    var list = roots(S.ch);
    // Drawn again with nothing new: leave it alone. Drawn again with something new: keep the half-typed message, the caret
    // and the place in the feed (stay at the bottom only if that is where the person already was).
    var sig = S.ch + '|' + S.as + '|' + S.hit + '|' + list.map(function (m) { return m.id + (m.pending ? 'p' : '') + (m.failed ? 'f' : '') + replies(m.id).length + (m.reactions || []).length; }).join(',');
    var f0 = $('feed'), ta0 = $('ta'), M = $('main');
    if (M.dataset.sig === sig && ta0) return;
    var same = M.dataset.ch === S.ch && f0, keep = same ? { top: f0.scrollTop, end: f0.scrollTop + f0.clientHeight >= f0.scrollHeight - 30, focus: document.activeElement === ta0, a: ta0 && ta0.selectionStart, b: ta0 && ta0.selectionEnd } : null;
    if (ta0) DR[M.dataset.ch] = ta0.value;
    M.dataset.sig = sig; M.dataset.ch = S.ch;
    $('main').innerHTML = '<div class="mh"><h1>' + (isDm ? esc(who.name) : OT.ico('hash') + esc(S.ch)) + '</h1><p>' + (isDm ? esc(ROLE[who.role] || '') : esc(ABOUT[S.ch] || '')) + '</p></div>' +
      '<div class="feed scroll" id="feed">' + (list.length ? feedHtml(list) : '<div class="empty">' + (isDm ? 'Say hello to ' + esc(who.name.split(' ')[0]) + '.' : 'Nothing here yet.') + '</div>') + '</div>' +
      '<div class="comp" id="comp"><textarea id="ta" rows="1" placeholder="Message ' + (isDm ? esc(who.name) : '#' + esc(S.ch)) + '" aria-label="Message"></textarea>' + (isDm ? '' : '<label class="as">as <select id="as" aria-label="Write as">' + Object.keys(STAFF).map(function (id) { return '<option value="' + id + '"' + (id === (S.as || ME) ? ' selected' : '') + '>' + esc(STAFF[id].name) + (id === ME ? ' (you)' : '') + '</option>'; }).join('') + '</select></label>') + '<button class="send" data-send aria-label="Send">' + OT.ico('send') + '</button></div>';
    var f = $('feed'), hit = S.hit && document.getElementById('m-' + S.hit), ta = $('ta');
    OT.arrive(f, '.msg', function (el) { return el.id; }, S.ch);
    ta.value = DR[S.ch] || ''; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; ta.parentNode.classList.toggle('has', !!ta.value.trim());
    if (keep && keep.focus) { ta.focus(); ta.setSelectionRange(keep.a, keep.b); }
    if (keep && !keep.end && !hit) { f.scrollTop = keep.top; } else if (hit) { f.scrollTop = hit.offsetTop - f.clientHeight / 2 + 40; setTimeout(function () { hit.classList.remove('hit'); S.hit = null; }, 2200); } else f.scrollTop = f.scrollHeight;
  }
  function thread() {
    var m = all.find(function (x) { return x.id === S.thread; });
    $('body').classList.toggle('thread', !!m);
    if (!m) { $('thread').innerHTML = ''; $('thread').dataset.sig = ''; return; }
    var rs0 = replies(m.id), tsig = m.id + '|' + rs0.map(function (r) { return r.id + (r.pending ? 'p' : '') + (r.failed ? 'f' : ''); }).join(','), T = $('thread'), tt0 = $('tta');
    if (T.dataset.sig === tsig && tt0) return;
    var tf = T.querySelector('.feed'), tkeep = T.dataset.m === m.id && tf ? { top: tf.scrollTop, end: tf.scrollTop + tf.clientHeight >= tf.scrollHeight - 30, focus: document.activeElement === tt0, a: tt0 && tt0.selectionStart, b: tt0 && tt0.selectionEnd } : null;
    if (tt0) DR['thread:' + T.dataset.m] = tt0.value;
    T.dataset.sig = tsig; T.dataset.m = m.id;
    $('thread').innerHTML = '<div class="mh"><h1>Thread</h1><p>' + (m.channel ? '#' + esc(m.channel) : '') + '</p><button class="iconbtn" data-closethread aria-label="Close thread">' + OT.ico('x') + '</button></div><div class="feed scroll">' + msgHtml(m, null, true) + '<div class="day" style="position:static"><span>' + replies(m.id).length + ' replies</span></div>' + feedHtml(replies(m.id), true) + '</div>' +
      '<div class="comp" id="tcomp"><textarea id="tta" rows="1" placeholder="Reply…" aria-label="Reply"></textarea><button class="send" data-tsend aria-label="Send">' + OT.ico('send') + '</button></div>';
    var tt = $('tta'), f2 = T.querySelector('.feed'); tt.value = DR['thread:' + m.id] || ''; tt.parentNode.classList.toggle('has', !!tt.value.trim());
    f2.scrollTop = tkeep && !tkeep.end ? tkeep.top : f2.scrollHeight;
    if (tkeep && tkeep.focus) { tt.focus(); tt.setSelectionRange(tkeep.a, tkeep.b); }
  }
  function render() { markSeen(S.ch); side(); main(); thread(); }

  // ---- reading from the sandbox ----
  async function loadCh(ch) {
    var res = ch.indexOf('dm:') === 0 ? await read('read_direct_messages', { person: ME, limit: PAGE }) : await read('read_channel', { channel: ch, limit: PAGE });
    if (res.ok) merge(res.data.messages);
  }
  // Everything the side bar needs to show what is new: the newest lines of every channel and of my direct messages.
  async function loadAll() { await Promise.all(CH.map(loadCh).concat([loadCh('dm:x')])); }
  async function loadSearch() {
    if (!S.q) return;
    var got = await Promise.all(CH.map(function (c) { return read('read_channel', { channel: c, search: S.q, limit: 30 }); }));
    got.forEach(function (r) { if (r.ok) merge(r.data.messages); });
  }

  // ---- doing things ----
  // A message shows in the feed at once, marked as sending, and is settled by what the server then returns.
  var localN = 0;
  async function post(text, parent, again) {
    var dm = S.ch.indexOf('dm:') === 0, as = dm ? ME : (S.as || ME), input = { text: text, as: as };
    if (dm) input.to = S.ch.slice(3); else input.channel = S.ch;
    if (parent) input.thread_parent = parent;
    var m = again || { id: 'local-' + (++localN), local: true, from: as, from_name: (STAFF[as] || {}).name || 'Mr Fezziwig', text: text, at: OT.RAW_NOW, channel: dm ? null : S.ch, dm: dm ? [ME, S.ch.slice(3)] : null, thread_parent: parent || null, reactions: [], ch: S.ch, input: input };
    m.pending = true; m.failed = false;
    if (!again) { all.push(m); DR[parent ? 'thread:' + parent : S.ch] = ''; var box = $(parent ? 'tta' : 'ta'); if (box) { box.value = ''; box.style.height = 'auto'; box.parentNode.classList.remove('has'); } }
    render();
    var f = $('feed'); if (f && !parent) f.scrollTop = f.scrollHeight;
    var res = await world.call('send_chat_message', m.input);
    m.pending = false;
    if (!res.ok) { m.failed = true; m.error = res.error && res.error.message || 'That did not send.'; render(); return; }
    all.splice(all.indexOf(m), 1);
    await loadCh(m.ch); render();
  }
  async function react(id, mark) {
    var res = await world.call('react_to_chat_message', { message_id: id, mark: mark, as: ME });
    if (res.ok) { var m = all.find(function (x) { return x.id === id; }); if (m) m.reactions = res.data.reactions || m.reactions; render(); }
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest('[data-order],[data-cust]');
    if (a) { if (a.dataset.order) OT.open('letterbox', { q: 'order ' + a.dataset.order }); else OT.open('frontdesk', { customer: a.dataset.cust }); return; }
    var t = e.target.closest('button,[data-jump]'); if (!t) return; var d = t.dataset;
    if (d.ch) { S.ch = d.ch; S.q = ''; $('q').value = ''; S.thread = null; $('side').classList.remove('on'); OT.setHash({ ch: S.ch }); render(); loadCh(S.ch).then(render); return; }
    if (d.jump) { var m = all.find(function (x) { return x.id === d.jump; }); var root = m.thread_parent ? all.find(function (x) { return x.id === m.thread_parent; }) : m; S.ch = m.channel || 'dm:' + other(m); S.q = ''; $('q').value = ''; S.hit = root ? root.id : m.id; S.thread = m.thread_parent || null; OT.setHash({ ch: S.ch }); render(); return; }
    if (d.thread) { S.thread = d.thread; thread(); return; }
    if ('closethread' in d) { S.thread = null; thread(); return; }
    if ('newdm' in d) { var nb = $('ndm'); nb.hidden = !nb.hidden; if (!nb.hidden) { nb.querySelector('input').value = ''; nb.querySelector('input').focus(); } return; }
    if (d.retry) { var lm = all.find(function (x) { return x.id === d.retry; }); if (lm) post(lm.text, lm.thread_parent, lm); return; }
    if (d.react) { var p = d.react.split('|'); react(p[0], p[1]); return; }
    if ('send' in d) { var v = $('ta').value.trim(); if (v) post(v); return; }
    if ('tsend' in d) { var v2 = $('tta').value.trim(); if (v2) post(v2, S.thread); return; }
  });
  var qt;
  document.addEventListener('input', function (e) {
    if (e.target.id === 'q') { S.q = e.target.value.trim(); S.thread = null; main(); thread(); side(); clearTimeout(qt); qt = setTimeout(function () { loadSearch().then(function () { if (S.q) main(); }); }, 250); }
    if (e.target.tagName === 'TEXTAREA') { DR[e.target.id === 'tta' ? 'thread:' + S.thread : S.ch] = e.target.value; e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; e.target.parentNode.classList.toggle('has', !!e.target.value.trim()); }
  });
  document.addEventListener('change', function (e) { if (e.target.id === 'as') S.as = e.target.value; });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && e.target.tagName === 'TEXTAREA') { e.preventDefault(); var v = e.target.value.trim(); if (v) post(v, e.target.id === 'tta' ? S.thread : null); }
  });
  // New message: a name, suggested from the team as it is typed; picking one opens the conversation.
  pp.suggest($('ndmIn'), { multi: false, only: 'staff', onPick: function (p) { $('ndm').hidden = true; S.ch = 'dm:' + p.id; S.q = ''; $('q').value = ''; S.thread = null; $('side').classList.remove('on'); OT.setHash({ ch: S.ch }); render(); loadCh(S.ch).then(render); setTimeout(function () { var t = $('ta'); if (t) t.focus(); }, 0); } });
  $('ndmIn').addEventListener('keydown', function (e) { if (e.key === 'Escape') $('ndm').hidden = true; });
  $('menu').onclick = function () { $('side').classList.toggle('on'); };
  function route() {
    var h = OT.hash();
    if (h.get('q')) { S.q = h.get('q'); $('q').value = S.q; loadSearch().then(main); }
    else if (h.get('msg')) { var m = all.find(function (x) { return x.id === h.get('msg'); }); if (m) { S.ch = m.channel || 'dm:' + other(m); S.hit = m.thread_parent || m.id; S.q = ''; } }
    else if (h.get('ch')) { S.ch = h.get('ch'); S.q = ''; }
    render();
  }
  addEventListener('hashchange', route);

  // New lines from colleagues arrive on their own.
  var timer;
  world.onChange(function (ch) {
    if (ch.reset) { location.reload(); return; }
    if (ch.entries && !ch.entries.some(function (e) { return !(e.actor && e.actor.session === 'screen'); })) return;
    clearTimeout(timer); timer = setTimeout(function () { loadAll().then(render); }, 300);
  });

  (async function start() {
    try { var c = await world.clock(); if (c && c.now) OT.setNow(c.now); } catch (e) { /* keep the default clock */ }
    var st = await read('list_staff', {}); if (st.ok) st.data.team.forEach(function (s) { STAFF[s.id] = s; });
    var chs = await read('list_channels', {}); CH = chs.ok ? chs.data.channels.map(function (c) { return c.channel; }) : ['general'];
    await loadAll();
    // Channels start as read (they hold the company's history); only what arrives after that, and unread direct messages, are new.
    if (!sessionStorage.getItem('ot-kettle-seen')) { CH.forEach(function (c) { seen[c] = newest(c); }); saveSeen(); }
    // First day: open on the oldest unread direct message, otherwise the first channel.
    var firstUnread = people().find(function (id) { return unread('dm:' + id); });
    S.ch = firstUnread ? 'dm:' + firstUnread : (CH.indexOf('customers') >= 0 ? 'customers' : CH[0]);
    route();
  })();
})();

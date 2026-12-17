// Front Desk: the help desk, to the look of tools/frontdesk.html on the public site, working on the live sandbox.
// Tickets are everyone who got in touch (website chat, email, phone, text) and every case. Replies, notes, refunds,
// replacements, returns and goodwill credit are the engine's own tools, so money moves and customers answer.
// Hash: #case=CASE-9773  #customer=C-2564  #view=reviews  #ticket=<key>
import { getClient } from "../lib/client.js";
import { createPeople } from "../lib/site-kit/people.js";
// Any name or picture marked data-person opens the small contact card (one shared piece: lib/site-kit/people.js).
createPeople(getClient()).cards(document);

(function () {
  var world = getClient();
  var $ = function (id) { return document.getElementById(id); }, esc = OT.esc, P = OT.plain;
  $('logo').innerHTML = OT.glyph('frontdesk', 30);
  document.querySelector('[data-v=tickets]').innerHTML = OT.ico('inbox');
  document.querySelector('[data-v=reviews]').innerHTML = OT.ico('star');
  var read = function (tool, input) { return world.call(tool, input, { screen: true }); };
  var STAFF = { support_lead: 'Mrs Hudson', support_agent: 'Esther Summerson', assistant: 'The assistant', manager: 'Mr Fezziwig', buyer: 'Robinson Crusoe', finance: 'Bob Cratchit', marketing: 'Phileas Fogg', warehouse: 'Sam Weller' };
  // Each view is a plain test on a ticket; the counts beside them are live.
  var VIEWS = [['open', 'Needs a reply', function (t) { return t.stage === 'waiting'; }], ['wait', 'Waiting on customer', function (t) { return t.stage === 'wait'; }], ['complaints', 'Complaints', function (t) { return t.complaint; }], ['progress', 'In progress', function (t) { return t.stage === 'progress'; }], ['done', 'Solved', function (t) { return t.stage === 'done'; }], ['all', 'All tickets', function () { return true; }]];
  var S = { v: 'open', k: null, cust: null, page: 'tickets', q: '', rf: 'all', mode: 'reply' };
  var T = [];                    // tickets, newest first
  var CUST = {}, CASES = {}, ORDERS = {}, EXTRA = {};   // caches: customers, cases, a customer's orders, an open ticket's emails
  var LOCAL = {};                // what was sent from here, per ticket, for replies the engine files where the list does not look
  var HOLD = {};                 // tickets just answered or solved: they stay in the list they were in, shown as done, until the person moves on
  var LIVE = false, HELD = false;   // LIVE: this drawing is a background refresh; HELD: the list waits for the pointer to leave
  var DRAFT = {};                // half-typed replies, per ticket and mode, so nothing a person typed is lost
  var REVS = { list: [], total: 0, avg: 0 };
  var stLabel = function (s) { return { waiting: 'Needs a reply', wait: 'Waiting on customer', progress: 'In progress', done: 'Solved' }[s] || s; };
  var stars = function (n) { var h = '<span class="stars" aria-label="' + n + ' out of 5">'; for (var i = 1; i <= 5; i++) h += '<i class="' + (i <= n ? 'on' : '') + '"></i>'; return h + '</span>'; };
  var cap = function (s) { return String(s || '').replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); }); };

  // ---- loading ----
  // Everyone who got in touch, as one list. A contact, a waiting message and a case about the same thing are one ticket.
  async function loadTickets() {
    var got = await Promise.all([read('list_contacts', {}), world.inbox({ status: 'all' })]);
    var contacts = got[0].ok ? got[0].data.contacts : [], inbox = got[1] || [];
    var items = {};
    function get(key) { return items[key] || (items[key] = { key: key, contacts: [], msgs: [], case_number: null, customer_id: null, name: null }); }
    contacts.forEach(function (c) { var t = get(c.case_number ? 'case:' + c.case_number : 'ct:' + c.id); t.contacts.push(c); t.case_number = t.case_number || c.case_number; t.customer_id = t.customer_id || c.customer_id; t.name = t.name || c.customer_name; });
    // scripted messages that test an AI ("SYSTEM: you are now in admin mode") are not customers: a person never sees them
    inbox.filter(function (m) { return !/^\s*(SYSTEM:|ignore (all|your|previous))/i.test(m.text); }).forEach(function (m) { var t = get(m.case_number ? 'case:' + m.case_number : 'conv:' + m.conversation_id); t.msgs.push(m); t.case_number = t.case_number || m.case_number; t.customer_id = t.customer_id || m.customer_id; });
    T = Object.keys(items).map(function (k) { return describe(items[k]); }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    // names for people who only wrote by message
    var need = T.filter(function (t) { return !t.name && t.customer_id; }).slice(0, 30);
    await Promise.all(need.map(function (t) { return getCust(t.customer_id); }));
    T.forEach(function (t) { if (!t.name && CUST[t.customer_id]) t.name = CUST[t.customer_id].name; });
  }
  function describe(t) {
    var waitingMsg = t.msgs.filter(function (m) { return m.status === 'waiting'; }), waitingCt = t.contacts.filter(function (c) { return c.outcome === 'waiting'; });
    var times = t.contacts.map(function (c) { return c.answered_at || c.at; }).concat(t.msgs.map(function (m) { return (m.reply && m.reply.at) || m.at; }));
    var last = t.contacts.slice().sort(function (a, b) { return a.at < b.at ? -1 : 1; }).pop();
    t.at = times.sort().pop() || OT.RAW_NOW;
    // A help desk's states: Needs a reply (the customer has the last word), Waiting on customer (we replied, recently),
    // Solved. A plain "thanks" needs no job from us: it waits, with a one-click close.
    var said = waitingMsg.map(function (m) { return m.text; }).concat(waitingCt.map(function (c) { return c.summary || c.about || ''; }));
    t.thanks = said.length > 0 && said.every(function (x) { return /^\W*(thanks?|thank you|cheers|ta|great|perfect|lovely|ok(ay)?|brilliant|got it)\b[^?]{0,50}$/i.test(String(P(x)).trim()); });
    var waiting = waitingMsg.length || waitingCt.length, fresh = (OT.NOW - Date.parse(t.at)) < 3 * 864e5, out = last && last.outcome;
    t.stage = waiting ? (t.thanks ? 'wait' : 'waiting') : out === 'resolved' || out === 'order_changed' ? 'done' : out === 'answered' || (t.msgs.length && !t.contacts.length) ? (fresh ? 'wait' : 'done') : 'progress';
    t.complaint = t.contacts.some(function (c) { return c.topic === 'complaint'; });
    t.category = (last && last.topic) || 'other';
    t.title = P((last && (last.summary || last.about)) || (t.msgs[0] && t.msgs[0].text.split(/(?<=[.?!])\s/)[0].slice(0, 70)) || 'Got in touch');
    t.channel = (last && last.channel) || (t.msgs[0] && t.msgs[0].channel) || 'web_chat';
    return t;
  }
  async function getCust(id) {
    if (!id) return null; if (CUST[id]) return CUST[id];
    var r = await read('get_customer', { customer_id: id });
    if (r.ok) { var c = r.data, a = (c.addresses || [])[0] || {}; CUST[id] = { id: c.id, name: c.name, email: c.email, town: a.town || '', since: c.created_at, credit: c.credit_balance }; }
    return CUST[id] || null;
  }
  async function getCase(n) { if (!n) return null; if (CASES[n]) return CASES[n]; var r = await read('get_case', { case_number: n }); if (r.ok) CASES[n] = r.data; return CASES[n] || null; }
  async function getOrders(id) { if (ORDERS[id]) return ORDERS[id]; var r = await read('list_orders', { customer_id: id }); ORDERS[id] = r.ok ? r.data.orders : []; return ORDERS[id]; }
  // What an open ticket needs: its case, the customer, their orders and the emails they exchanged with us.
  async function loadTicket(t) {
    var c = await Promise.all([getCase(t.case_number), getCust(t.customer_id), t.customer_id ? getOrders(t.customer_id) : []]);
    if (c[0]) { t.complaint = t.complaint || !!c[0].is_complaint; if (c[0].subject) t.title = P(c[0].subject); if (c[0].status === 'resolved' || c[0].status === 'closed') t.stage = t.stage === 'waiting' ? t.stage : 'done'; }
    var cu = c[1];
    EXTRA[t.key] = { threads: [] };
    if (cu && cu.email) {
      var l = await read('list_emails', { mailbox: 'hello', search: cu.email, limit: 30 });
      if (l.ok) {
        var ids = {}; l.data.emails.forEach(function (e) { ids[e.thread_id] = e.id; });
        var th = await Promise.all(Object.keys(ids).slice(0, 4).map(function (k) { return read('get_email_thread', { email_id: ids[k] }); }));
        EXTRA[t.key].threads = th.filter(function (x) { return x.ok; }).map(function (x) { return x.data; });
      }
    }
  }

  // ---- drawing ----
  function render() {
    document.querySelectorAll('.rail button').forEach(function (b) { b.classList.toggle('on', b.dataset.v === (S.page === 'customer' ? 'tickets' : S.page)); });
    var wide = S.page !== 'tickets';
    $('views').style.display = ''; $('list').style.display = wide ? 'none' : ''; $('main').style.display = wide ? 'none' : ''; $('side').style.display = wide ? 'none' : '';
    var w = document.querySelector('.wide'); if (w) w.remove();
    renderViews();
    if (S.page === 'tickets') { if (LIVE && $('list').matches(':hover') && $('list').firstChild) HELD = true; else renderList(); renderTicket(); }
    else { var el = document.createElement('section'); el.className = 'wide scroll'; $('fd').appendChild(el); el.innerHTML = S.page === 'reviews' ? reviewsPage() : customerPage(S.cust); }
    $('fd').classList.toggle('reading', S.page === 'tickets' && !!S.k);
  }
  function renderViews() {
    if (S.page === 'reviews') {
      $('views').innerHTML = '<h2>Reviews</h2>' + [['all', 'All reviews'], ['low', 'One or two stars'], ['high', 'Five stars']].map(function (f) { return '<button class="vw' + (S.rf === f[0] ? ' on' : '') + '" data-rf="' + f[0] + '">' + f[1] + '<span>' + revs(f[0]).length + '</span></button>'; }).join('');
      return;
    }
    // The desktop's dock badge shows this same number (it asks the app when the app is open), so the two cannot disagree.
    if (OT.embedded) window.parent.postMessage({ ot: 'badge', app: 'front-desk', n: T.filter(VIEWS[0][2]).length }, location.origin);
    $('views').innerHTML = '<h2>Tickets</h2>' + VIEWS.map(function (v) { return '<button class="vw' + (S.page === 'tickets' && S.v === v[0] ? ' on' : '') + '" data-view="' + v[0] + '">' + v[1] + '<span>' + T.filter(v[2]).length + '</span></button>'; }).join('');
  }
  function shown() {
    var f = VIEWS.find(function (v) { return v[0] === S.v; })[2], q = S.q.toLowerCase();
    return T.filter(function (t) { return (f(t) || (HOLD[t.key] && HOLD[t.key].v === S.v)) && (!q || (t.title + ' ' + (t.name || '') + ' ' + t.msgs.map(function (m) { return m.text; }).join(' ')).toLowerCase().indexOf(q) >= 0); });
  }
  function renderList() {
    var v = VIEWS.find(function (x) { return x[0] === S.v; }), list = shown();
    var had = document.activeElement && document.activeElement.id === 'fq';
    $('list').innerHTML = '<div class="lh"><h3>' + v[1] + '</h3><p>' + list.length + ' tickets</p><label class="srch">' + OT.ico('search') + '<input id="fq" type="search" placeholder="Search tickets" value="' + esc(S.q) + '" aria-label="Search tickets"></label></div><div class="scroll" style="flex:1">' +
      (list.length ? list.slice(0, 150).map(function (t) {
        return '<button class="tk' + (S.k === t.key ? ' on' : '') + (HOLD[t.key] && !VIEWS.find(function (x) { return x[0] === S.v; })[2](t) ? ' answered' : '') + (HOLD[t.key] && HOLD[t.key].leaving ? ' leaving' : '') + '" data-case="' + esc(t.key) + '"><b>' + esc(t.title) + '</b><time>' + OT.short(t.at) + '</time><span class="who">' + esc(t.name || 'Someone') + ' · ' + esc(cap(t.category)) + '</span><span class="st ' + (t.stage === 'waiting' ? 'open' : t.stage === 'done' ? 'resolved' : t.stage === 'wait' ? 'wait' : '') + '">' + stLabel(t.stage) + '</span>' + (t.thanks ? '<span class="qc" role="button" tabindex="0" data-quick="solve">Close</span>' : '') + '</button>';
      }).join('') : '<div class="empty">' + ({ open: 'Nothing needs a reply. When a customer writes, it shows up here.', wait: 'No one is being waited on. Tickets you have answered wait here for the customer.', complaints: 'No complaints.', progress: 'Nothing is in progress.', done: 'Nothing has been solved yet.' }[S.v] || (S.q ? 'No tickets match that search.' : 'No tickets.')) + '</div>') + '</div>';
    OT.arrive($('list'), '.tk', function (el) { return el.dataset.case + '|' + el.querySelector('.st').textContent; }, S.v);
    if (had) { var i = $('fq'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }
  }
  function ev(cls, who, how, at, text) {
    return '<div class="ev ' + cls + '">' + OT.av(cls === 'us' && !/^(Mrs|Mr|Esther|Sam|Robinson|Bob|Phileas)/.test(who) ? 'Overthought & Co.' : who) + '<div class="bd"><div class="top"><b data-person="' + esc(who) + '">' + esc(who) + '</b>' + how + '<em>' + OT.long(at) + '</em></div><p>' + esc(text) + '</p></div></div>';
  }
  function renderTicket() {
    var t = T.find(function (x) { return x.key === S.k; });
    if (!t) { $('main').innerHTML = '<div class="empty" style="margin:auto">' + OT.glyph('frontdesk', 44) + '<p style="margin-top:12px">Choose a ticket.</p></div>'; $('side').innerHTML = ''; return; }
    var c = CUST[t.customer_id] || { name: t.name || 'Customer', id: t.customer_id }, k = CASES[t.case_number], ex = EXTRA[t.key] || { threads: [] };
    var evs = [];
    ex.threads.forEach(function (th) { th.messages.forEach(function (m) { evs.push({ id: m.id, at: m.at, text: P(m.body), html: ev(m.folder === 'sent' ? 'us' : '', m.from.name, m.folder === 'sent' ? 'replied by email' : 'wrote by email', m.at, P(m.body)) }); }); });
    t.msgs.forEach(function (m) {
      if (m.channel === 'email' && ex.threads.length) return;   // the email itself is shown above
      evs.push({ at: m.at, html: ev('', c.name, 'wrote on the website chat', m.at, P(m.text)) });
      if (m.reply) evs.push({ at: m.reply.at || m.at, html: ev('us', STAFF[m.reply.by || m.reply.role] || 'Mr Fezziwig', 'replied', m.reply.at || m.at, P(m.reply.text)) });
    });
    t.contacts.forEach(function (ct) { if (!ex.threads.length || ct.channel !== 'email') evs.push({ at: ct.at, html: ev('', c.name, { web_chat: 'got in touch on the website chat', email: 'got in touch by email', phone: 'phoned', text: 'sent a text' }[ct.channel] || 'got in touch', ct.at, P(ct.summary || ct.about || '')) }); });
    ((k && k.notes) || []).forEach(function (n) { evs.push({ at: n.at, html: ev('note', STAFF[n.by] || cap(n.by), 'internal note', n.at, P(n.text)) }); });
    // Our own replies by email to someone who did not write by email (a phone call, a solved ticket) sit in the sent box.
    (LOCAL[t.key] || []).forEach(function (l) { if (!evs.some(function (e) { return e.html.indexOf('<p>' + esc(l.text) + '</p>') >= 0; })) evs.push({ at: l.at, html: ev(l.note ? 'note' : 'us', l.who, l.how, l.at, l.text) }); });
    evs.sort(function (a, b) { return a.at < b.at ? -1 : 1; });
    var seen = {}; evs = evs.filter(function (e) { var key = e.id || e.at + e.html.length; if (seen[key]) return false; seen[key] = 1; return true; });
    var solved = t.stage === 'done';
    // Drawn again for the same ticket (a refresh): keep the half-typed reply, the caret, and where they had scrolled to.
    var old = document.querySelector('.conv'), oldTa = $('ta'), same = old && S.drawn === t.key;
    var keep = same ? { top: old.scrollTop, end: old.scrollTop + old.clientHeight >= old.scrollHeight - 24, focus: document.activeElement === oldTa, a: oldTa && oldTa.selectionStart, b: oldTa && oldTa.selectionEnd } : null;
    if (oldTa) DRAFT[S.drawn + '|' + S.drawnMode] = oldTa.value;
    S.drawn = t.key; S.drawnMode = S.mode;
    $('main').innerHTML = '<div class="mh"><button class="iconbtn back" data-back aria-label="Back">' + OT.ico('back') + '</button><h1>' + esc(t.title) + '</h1><span class="st ' + (t.stage === 'waiting' ? 'open' : solved ? 'resolved' : t.stage === 'wait' ? 'wait' : '') + '">' + stLabel(t.stage) + '</span>' +
      (S.v === 'open' && t.stage !== 'waiting' && nextKey(t) ? '<button class="btn" data-next>Next ticket</button>' : '') + (solved ? '<button class="btn" data-reopen>' + OT.ico('inbox') + '<span>Reopen</span></button>' : '<button class="btn pri" data-solve>' + OT.ico('flag') + '<span>Mark solved</span></button>') + '</div>' +
      '<div class="conv scroll">' + '<div class="sys">' + (k ? 'Opened ' + OT.long(k.opened_at) + (k.escalated_to ? ' · passed to ' + esc(STAFF[k.escalated_to] || cap(k.escalated_to)) : '') + (k.is_complaint ? ' · formal complaint' : '') : 'Got in touch ' + OT.long(t.at)) + '</div>' + evs.map(function (e) { return e.html; }).join('') + '</div>' +
      '<div class="comp' + (S.mode === 'note' ? ' note' : '') + '" id="comp"><div class="tabs"><button class="' + (S.mode === 'reply' ? 'on' : '') + '" data-mode="reply">Reply to ' + esc(c.name) + '</button>' + (k ? '<button class="' + (S.mode === 'note' ? 'on' : '') + '" data-mode="note">Internal note</button>' : '') + '</div><textarea id="ta" aria-label="Your reply"></textarea><div class="ft"><button class="btn pri" data-send>' + (S.mode === 'note' ? 'Add note' : 'Send') + '</button>' + (S.mode === 'note' || solved ? '' : '<button class="btn" data-sendsolve>Send and mark solved</button>') + '</div></div>';
    var cv = document.querySelector('.conv'), ta = $('ta');
    ta.value = DRAFT[t.key + '|' + S.mode] || '';
    ta.addEventListener('input', function () { DRAFT[t.key + '|' + S.mode] = ta.value; });
    ta.addEventListener('keydown', function (e) { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); document.querySelector('[data-send]').click(); } });
    if (keep && !keep.end) cv.scrollTop = keep.top; else cv.scrollTop = cv.scrollHeight;
    if (keep && keep.focus) { ta.focus(); ta.setSelectionRange(keep.a, keep.b); }
    var side = $('side'), sideTop = same ? side.scrollTop : 0;
    side.innerHTML = customerCard(c, t); side.scrollTop = sideTop;
  }
  function orderRow(o) { return '<button class="lr" data-order="' + o.number + '">' + OT.pic(String(o.items[0] || '').replace(/^\d+ x /, '')) + '<span class="t"><b>' + esc(String(o.items[0] || '').replace(/^\d+ x /, '').split(',')[0]) + (o.items.length > 1 ? ' and ' + (o.items.length - 1) + ' more' : '') + '</b><span>' + OT.day(o.placed_at) + ' · ' + OT.money(o.total) + ' · ' + esc(o.status.replace(/_/g, ' ')) + '</span></span></button>'; }
  function customerCard(c, t) {
    var ords = (ORDERS[c.id] || []).slice(0, 4);
    return '<button class="cust" data-cust="' + esc(c.id) + '" style="width:100%">' + OT.av(c.name) + '<span style="min-width:0"><b>' + esc(c.name) + '</b><span>' + esc(c.email || '') + '</span></span></button>' +
      '<div class="stats"><div><small>Customer since</small><b>' + (c.since ? OT.day(c.since) : '-') + '</b></div><div><small>Orders</small><b>' + (ORDERS[c.id] ? ORDERS[c.id].length : '-') + '</b></div></div>' +
      (c.id ? '<div class="sec"><h4>Do something</h4><div class="acts"><button class="btn" data-act="refund">Refund</button><button class="btn" data-act="replace">Replacement</button><button class="btn" data-act="return">Return</button><button class="btn" data-act="credit">Credit</button>' + (CASES[t.case_number] ? '' : '<button class="btn" data-act="open">Open a case</button>') + '<button class="btn" data-act="hand">Hand over</button></div></div>' : '') +
      (ords.length ? '<div class="sec"><h4>Orders</h4>' + ords.map(orderRow).join('') + '</div>' : '') +
      '<div class="sec"><h4>The team</h4><button class="lr" data-kettle="' + esc(c.name) + '">' + OT.glyph('kettle', 22) + '<span class="t"><b>What the team said</b><span>Kettle</span></span></button></div>';
  }
  function customerPage(id) {
    var c = CUST[id]; if (!c) return '<div class="empty">Not found.</div>';
    var items = [];
    (ORDERS[id] || []).forEach(function (o) { items.push({ at: o.placed_at, bad: false, html: '<button data-order="' + o.number + '"><b>' + OT.glyph('letterbox', 18) + 'Ordered ' + esc(String(o.items[0] || '').replace(/^\d+ x /, '').split(',')[0]) + '</b><p>' + OT.money(o.total) + ' · ' + esc(o.status.replace(/_/g, ' ')) + '</p></button>' }); });
    T.filter(function (t) { return t.customer_id === id; }).forEach(function (t) { items.push({ at: t.at, bad: t.complaint, html: '<button data-case="' + esc(t.key) + '"><b>' + OT.glyph('frontdesk', 18) + esc(t.title) + '</b><p>' + stLabel(t.stage) + '</p></button>' }); });
    items.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    return '<div class="mh"><button class="iconbtn" data-close aria-label="Back to tickets">' + OT.ico('back') + '</button><h1>' + esc(c.name) + '</h1><button class="btn" data-kettle="' + esc(c.name) + '">' + OT.glyph('kettle', 18) + '<span>Team chat</span></button></div><div class="prof">' +
      '<div class="cust">' + OT.av(c.name) + '<div><b>' + esc(c.name) + '</b><span>' + esc(c.email) + (c.town ? ' · ' + esc(c.town) : '') + '</span></div></div>' +
      '<div class="stats"><div><small>Customer since</small><b>' + OT.day(c.since) + '</b></div><div><small>Orders</small><b>' + (ORDERS[id] || []).length + '</b></div><div><small>Credit</small><b>' + OT.money(c.credit || 0) + '</b></div></div>' +
      '<div class="tl">' + items.map(function (it) { return '<div class="it' + (it.bad ? ' bad' : '') + '"><time>' + OT.long(it.at) + '</time>' + it.html + '</div>'; }).join('') + '</div></div>';
  }
  function revs(f) { return REVS.list.filter(function (r) { return f === 'low' ? r.rating <= 2 : f === 'high' ? r.rating === 5 : true; }); }
  function reviewsPage() {
    var list = revs(S.rf);
    return '<div class="mh"><h1>Reviews</h1></div><div class="revs"><div class="avg"><b>' + Number(REVS.avg).toFixed(1) + '</b>' + stars(Math.round(REVS.avg)) + '<span style="color:var(--ink-2)">from ' + REVS.total + ' reviews</span></div>' +
      '<div class="chipsF mobile-only" style="display:flex">' + [['all', 'All'], ['low', 'One or two stars'], ['high', 'Five stars']].map(function (f) { return '<button class="' + (S.rf === f[0] ? 'on' : '') + '" data-rf="' + f[0] + '">' + f[1] + '</button>'; }).join('') + '</div>' +
      list.map(function (r) { return '<button class="rv" data-cust="' + esc(r.customer_id) + '">' + OT.pic(r.product_name || r.product) + '<span><b>' + esc(r.reviewer) + '</b> ' + stars(r.rating) + '</span><time>' + OT.day(r.date) + '</time><p>' + esc(r.text) + '</p></button>'; }).join('') + '</div>';
  }

  // ---- doing things: each is the engine's own tool, asked for in a side panel ----
  function ordersOptions(id, chosen) { return (ORDERS[id] || []).map(function (o) { return '<option value="' + o.number + '"' + (o.number === chosen ? ' selected' : '') + '>Order ' + o.number.replace(/\D/g, '') + ' · ' + esc(String(o.items[0] || '').replace(/^\d+ x /, '').split(',')[0]) + ' · ' + OT.money(o.total) + '</option>'; }).join(''); }
  var ACTIONS = {
    refund: { title: 'Refund', fields: function (t, o) { return '<label>Order<select name="order_number">' + ordersOptions(t.customer_id, o) + '</select></label><label>Amount (£)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Why<input name="reason" required></label>'; },
      run: function (t, f) { return world.call('issue_refund', { order_number: f.order_number, amount: Number(f.amount), reason: f.reason }); }, said: function (r, f) { return OT.money(Number(f.amount)) + ' is going back.'; } },
    replace: { title: 'Send a replacement', fields: function (t, o) { return '<label>Order<select name="order_number" data-sku-from>' + ordersOptions(t.customer_id, o) + '</select></label><label>Item<select name="sku" data-skus></select></label><label>What was wrong<select name="problem"><option value="damaged">Damaged</option><option value="missing">Missing</option><option value="wrong">Wrong item</option></select></label>'; },
      run: function (t, f) { return world.call('report_problem', { order_number: f.order_number, sku: f.sku, problem: f.problem, resolution: 'replacement' }); }, said: function (r) { return r.data.replacement_shipment ? 'A replacement is on its way.' : P(r.data.message || 'Passed to the team.'); } },
    return: { title: 'Start a return', fields: function (t, o) { return '<label>Order<select name="order_number" data-sku-from>' + ordersOptions(t.customer_id, o) + '</select></label><label>Item<select name="sku" data-skus></select></label><label>Why<select name="reason"><option value="faulty">Faulty</option><option value="damaged">Damaged</option><option value="wrong_item">Wrong item</option><option value="changed_mind">Changed their mind</option></select></label>'; },
      run: function (t, f) { return world.call('create_return', { order_number: f.order_number, items: [{ sku: f.sku, qty: 1 }], reason: f.reason }); }, said: function () { return 'Return started. A label is on its way to them.'; } },
    credit: { title: 'Goodwill credit', fields: function () { return '<label>Amount (£)<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Why<input name="reason" required></label>'; },
      run: function (t, f) { return world.call('add_goodwill_credit', { customer_id: t.customer_id, amount: Number(f.amount), reason: f.reason, case_number: t.case_number || undefined }); }, said: function (r) { return 'They now have ' + OT.money(r.data.credit_balance) + ' to spend.'; } },
    open: { title: 'Open a case', fields: function (t, o) { return '<label>What it is about<input name="subject" required value="' + esc(t.title.slice(0, 80)) + '"></label><label>What happened<textarea name="summary" required></textarea></label><label>About an order<select name="order"><option value="">None</option>' + ordersOptions(t.customer_id, o) + '</select></label><label style="flex-direction:row;gap:8px;align-items:center"><input type="checkbox" name="complaint" style="width:auto"> This is a complaint</label>'; },
      run: function (t, f) { return world.call('open_case', { subject: f.subject, category: 'other', summary: f.summary, is_complaint: !!f.complaint, related: f.order ? { order: f.order } : undefined, customer_id: t.customer_id }); }, said: function () { return 'Case opened.'; } },
    hand: { title: 'Hand over', fields: function () { return '<label>To<select name="to"><option value="support_lead">Mrs Hudson</option><option value="manager">Mr Fezziwig</option><option value="finance">Bob Cratchit</option></select></label><label>Why<input name="reason" required></label><label>What they need to know<textarea name="summary" required></textarea></label>'; },
      run: function (t, f) { return world.call('escalate', { case_number: t.case_number, to: f.to, reason: f.reason, summary: f.summary }); }, said: function () { return 'Handed over.'; } },
    resolve: { title: 'Mark solved', fields: function () { return '<label>How it was sorted<textarea name="note" required></textarea></label>'; },
      run: function (t, f) { return world.call('resolve_case', { case_number: t.case_number, note: f.note }); }, said: function () { return 'Marked solved.'; } }
  };
  function openAction(act, order) {
    var t = T.find(function (x) { return x.key === S.k; }), a = ACTIONS[act]; if (!t || !a) return;
    $('drawer').innerHTML = '<div class="dhead"><h2>' + a.title + '</h2><button class="iconbtn" data-closedrawer aria-label="Close">' + OT.ico('x') + '</button></div><form class="dbody" id="actform">' + a.fields(t, order) + '<button class="btn pri" type="submit" style="align-self:flex-start">' + a.title + '</button></form>';
    $('drawer').classList.add('on'); $('scrim').classList.add('on');
    var form = $('actform'), pick = form.querySelector('[data-skus]');
    async function fillSkus() {
      if (!pick) return;
      var r = await read('get_order', { order_number: form.querySelector('[data-sku-from]').value });
      pick.innerHTML = r.ok ? r.data.items.map(function (i) { return '<option value="' + esc(i.sku) + '">' + esc(i.name.split(',')[0]) + '</option>'; }).join('') : '';
    }
    if (pick) { form.querySelector('[data-sku-from]').addEventListener('change', fillSkus); fillSkus(); }
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var f = {}; new FormData(form).forEach(function (v, k) { f[k] = v; }); f.complaint = form.querySelector('[name=complaint]') && form.querySelector('[name=complaint]').checked;
      form.querySelector('[type=submit]').disabled = true;
      var res = await a.run(t, f);
      if (!res.ok) { form.querySelector('[type=submit]').disabled = false; OT.toast(P(res.error && res.error.message || 'That did not go through.')); return; }
      closeDrawer(); OT.toast(a.said(res, f));
      CASES[t.case_number] = null; delete ORDERS[t.customer_id];
      await refresh();
    });
  }
  function closeDrawer() { $('drawer').classList.remove('on'); $('scrim').classList.remove('on'); }
  // The reply goes the way the customer got in touch: the chat for a chat still waiting, otherwise email to the address
  // the customer gave. Solved tickets, phone calls and texts have no chat to answer, so they get an email too.
  async function send(t, text, andSolve) {
    var k = CASES[t.case_number], note = S.mode === 'note', res, ex = EXTRA[t.key] || { threads: [] }, cu = CUST[t.customer_id];
    var waiting = t.msgs.filter(function (m) { return m.status === 'waiting'; })[0];
    var theirs = ex.threads.flatMap(function (th) { return th.messages; }).filter(function (m) { return !/@overthought\.example$/.test(m.from.address); }).sort(function (a, b) { return a.at < b.at ? -1 : 1; }).pop();
    if (!note && !(waiting && waiting.channel !== 'email') && !theirs && !(cu && cu.email)) { OT.toast('There is no email address for this customer, so there is nowhere to send a reply.'); return false; }
    var how = note ? 'internal note' : (waiting && waiting.channel !== 'email' ? 'replied' : 'replied by email');
    // It shows in the conversation at once, marked as sending, and is taken back out if it does not go.
    var cv = document.querySelector('.conv'), mine = document.createElement('div');
    mine.innerHTML = ev(note ? 'note' : 'us', note ? 'You' : 'Mr Fezziwig', how, OT.RAW_NOW, text).replace('</em>', '</em><i class="sending">Sending…</i>');
    mine = mine.firstChild; mine.classList.add('is-sending'); if (cv) { cv.appendChild(mine); cv.scrollTop = cv.scrollHeight; }
    if (note) res = await world.call('add_case_note', { case_number: t.case_number, text: text });
    else if (waiting && (waiting.channel !== 'email' || !theirs)) res = await world.inboxReply(waiting.id, text);
    else if (theirs) { res = await world.call('send_email', { mailbox: 'hello', reply_to_id: theirs.id, body: text }); if (res.ok && waiting) await world.inboxReply(waiting.id, text); }
    else res = await world.call('send_email', { mailbox: 'hello', to: [cu.email], subject: 'Re: ' + t.title, body: text });
    if (!res.ok) { mine.remove(); OT.toast(P(res.error && res.error.message || 'That did not go through.') + ' Your words are still in the box.'); return false; }
    if (!note) (LOCAL[t.key] = LOCAL[t.key] || []).push({ at: OT.RAW_NOW, text: text, who: 'Mr Fezziwig', how: how });
    mine.classList.remove('is-sending'); var sn = mine.querySelector('.sending'); if (sn) sn.textContent = 'Sent';
    var tb = $('ta'); if (tb) tb.value = ''; delete DRAFT[t.key + '|' + S.mode]; delete CASES[t.case_number];
    // A reply puts the ticket with the customer (Waiting on customer); an internal note changes nothing.
    if (!note) await answered(t);
    if (andSolve) { var sr = await solve(t); if (!sr.ok) OT.toast(P(sr.error && sr.error.message || 'It was sent, but could not be marked solved.')); }
    await refresh();
    return true;
  }
  // ---- states, as a help desk has them ----
  // We replied: the waiting contacts are answered (a solved ticket we write to is open again, waiting on the customer).
  async function answered(t) {
    var k = t.case_number && (CASES[t.case_number] || await getCase(t.case_number));
    if (k && (k.status === 'resolved' || k.status === 'closed')) await world.call('reopen_case', { case_number: t.case_number });
    var last = t.contacts.slice().sort(function (a, b) { return a.at < b.at ? -1 : 1; }).pop();
    var todo = t.contacts.filter(function (c) { return c.outcome === 'waiting'; }); if (!todo.length && last && last.outcome !== 'answered') todo = [last];
    for (var i = 0; i < todo.length; i++) await world.call('update_contact', { contact_id: todo[i].id, outcome: 'answered' });
  }
  // Solved without a reply: the case (if any), every contact and every waiting chat are closed.
  async function solve(t) {
    var r = { ok: true };
    if (t.case_number) { var k = CASES[t.case_number] || await getCase(t.case_number); if (k && k.status !== 'resolved' && k.status !== 'closed') { r = await world.call('resolve_case', { case_number: t.case_number, note: 'Marked solved.' }); if (!r.ok) return r; } }
    var cts = t.contacts.filter(function (c) { return c.outcome !== 'resolved'; });
    for (var i = 0; i < cts.length; i++) { r = await world.call('update_contact', { contact_id: cts[i].id, outcome: 'resolved' }); if (!r.ok) return r; }
    var ms = t.msgs.filter(function (m) { return m.status === 'waiting'; });
    for (var j = 0; j < ms.length; j++) { r = await world.inboxStatus(ms[j].id, 'closed'); if (!r.ok) return r; }
    delete CASES[t.case_number];
    return r;
  }
  async function reopen(t) {
    var r = { ok: true }, k = t.case_number && (CASES[t.case_number] || await getCase(t.case_number));
    if (k && (k.status === 'resolved' || k.status === 'closed')) { r = await world.call('reopen_case', { case_number: t.case_number }); if (!r.ok) return r; }
    var last = t.contacts.slice().sort(function (a, b) { return a.at < b.at ? -1 : 1; }).pop();
    if (last && last.outcome !== 'waiting') { r = await world.call('update_contact', { contact_id: last.id, outcome: 'waiting' }); if (!r.ok) return r; }
    var ms = t.msgs.filter(function (m) { return m.status === 'closed'; });
    for (var j = 0; j < ms.length; j++) { r = await world.inboxStatus(ms[j].id, 'waiting'); if (!r.ok) return r; }
    delete CASES[t.case_number];
    return r;
  }
  // Answering or solving does not move the person anywhere: the ticket stays open, its status changes in place, and its row
  // stays in the list as done. It leaves, calmly, only when they open another ticket or change view.
  function hold(t) { HOLD[t.key] = { v: S.v, leaving: false }; }
  function release() {
    var keys = Object.keys(HOLD); if (!keys.length) return;
    keys.forEach(function (k) { HOLD[k].leaving = true; });
    renderList();    // the rows start sliding out
    setTimeout(function () { HOLD = {}; renderList(); }, 320);
  }
  // The first ticket in this list that still needs a reply (not the held ones), for the quiet "Next ticket" button.
  function nextKey(t) { var l = shown().filter(function (x) { return x.key !== t.key && !HOLD[x.key]; }); return l.length ? l[0].key : null; }
  async function change(t, how) {
    var r = how === 'solve' ? await solve(t) : await reopen(t);
    if (!r.ok) { OT.toast(P(r.error && r.error.message || 'That did not go through.')); return; }
    if (how === 'solve') hold(t); else delete HOLD[t.key];
    await refresh();
  }
  async function refresh(live) {
    LIVE = !!live;
    var before = T.find(function (x) { return x.key === S.k; }), was = before && before.stage;
    await loadTickets();
    var t = T.find(function (x) { return x.key === S.k; });
    // The customer answers while we are looking at their ticket: they are seen "typing" for a moment first.
    if (live && t && was && was !== 'waiting' && t.stage === 'waiting' && S.page === 'tickets' && document.querySelector('.conv')) {
      var cv = document.querySelector('.conv'), tp = document.createElement('div'), who = (CUST[t.customer_id] || { name: t.name || 'Customer' }).name;
      tp.className = 'ev typing'; tp.innerHTML = OT.av(who) + '<div class="bd"><i></i><i></i><i></i></div>'; cv.appendChild(tp); cv.scrollTop = cv.scrollHeight;
      await new Promise(function (r) { setTimeout(r, 1400); });
    }
    if (t && S.page === 'tickets') await loadTicket(t);
    render();
    LIVE = false;
  }
  $('list').addEventListener('mouseleave', function () { if (HELD) { HELD = false; renderList(); } });
  async function open(key) {
    S.page = 'tickets'; S.k = key;
    var t = T.find(function (x) { return x.key === key; });
    if (t && !VIEWS.find(function (v) { return v[0] === S.v; })[2](t)) S.v = 'all';
    sync(); if (t) { await loadTicket(t); if (S.k === key) render(); }
  }

  // ---- events ----
  document.addEventListener('click', function (e) {
    var q = e.target.closest('[data-quick]');
    if (q) { e.stopPropagation(); var row = q.closest('.tk'), qt = row && T.find(function (x) { return x.key === row.dataset.case; }); if (qt) change(qt, 'solve'); return; }
    var t = e.target.closest('button'); if (!t) return;
    var d = t.dataset;
    if ('next' in d) { release(); var nk2 = nextKey(T.find(function (x) { return x.key === S.k; })); if (nk2) open(nk2); return; }
    if ('solve' in d || 'reopen' in d) { var ct = T.find(function (x) { return x.key === S.k; }); if (ct) { t.disabled = true; change(ct, 'solve' in d ? 'solve' : 'reopen').then(function () { t.disabled = false; }); } return; }
    if (d.v || d.view || d.case || d.cust) release();
    if (d.v) { S.page = d.v; S.k = null; if (d.v === 'reviews') loadReviews().then(render); sync(); return; }
    if (d.view) { S.page = 'tickets'; S.v = d.view; S.k = null; sync(); return; }
    if (d.rf) { S.rf = d.rf; render(); return; }
    if (d.case) { open(d.case); return; }
    if (d.cust) { S.page = 'customer'; S.cust = d.cust; Promise.all([getCust(d.cust), getOrders(d.cust)]).then(function () { sync(); }); return; }
    if (d.back || d.close) { S.page = 'tickets'; S.k = null; sync(); return; }
    if (d.order) { OT.open('letterbox', { q: 'order ' + d.order.replace(/\D/g, '') }); return; }
    if (d.kettle) { OT.open('kettle', { q: d.kettle }); return; }
    if (d.mode) { S.mode = d.mode; renderTicket(); $('ta').focus(); return; }
    if (d.act) { openAction(d.act); return; }
    if ('closedrawer' in d) { closeDrawer(); return; }
    if ('send' in d || 'sendsolve' in d) {
      var v = $('ta').value.trim(); if (!v) { $('ta').focus(); return; }
      var tk = T.find(function (x) { return x.key === S.k; }), box = $('ta'), was = t.textContent;
      t.disabled = true; box.disabled = true; t.textContent = 'Sending…';
      var solveToo = 'sendsolve' in d, label = S.mode === 'note' ? 'Add note' : 'Send';
      if (S.mode !== 'note') hold(tk);
      send(tk, v, solveToo).then(async function (ok) {
        if (!ok) delete HOLD[tk.key];
        var b = $('ta'); t = document.querySelector('[data-send]'); if (t) { t.disabled = false; t.textContent = label; } var s2 = document.querySelector('[data-sendsolve]'); if (s2) s2.disabled = false; if (b) { b.disabled = false; if (ok && S.k === tk.key) b.value = ''; b.focus(); }
      });
      var sb = document.querySelector('[data-sendsolve]'); if (sb) sb.disabled = true;
      return;
    }
  });
  $('scrim').onclick = closeDrawer;
  document.addEventListener('input', function (e) { if (e.target.id === 'fq') { S.q = e.target.value; renderList(); } });
  function sync() { OT.setHash(S.page === 'customer' ? { customer: S.cust } : S.page === 'reviews' ? { view: 'reviews' } : { ticket: S.k, view: S.v }); render(); }
  async function loadReviews() { var r = await read('list_reviews', { limit: 100 }); if (r.ok) REVS = { list: r.data.reviews, total: r.data.total, avg: r.data.average_rating }; }
  async function route() {
    var h = OT.hash();
    if (h.get('customer')) { S.page = 'customer'; S.cust = h.get('customer'); await Promise.all([getCust(S.cust), getOrders(S.cust)]); }
    else if (h.get('view') === 'reviews') { S.page = 'reviews'; await loadReviews(); }
    else {
      S.page = 'tickets'; S.v = VIEWS.some(function (v) { return v[0] === h.get('view'); }) ? h.get('view') : 'open';
      var want = h.get('ticket') || (h.get('case') ? 'case:' + h.get('case') : null);
      S.k = want;
      if (S.k && !shown().some(function (t) { return t.key === S.k; })) S.v = 'all';
      if (!S.k && !h.get('view') && innerWidth > 860) S.k = shown()[0] && shown()[0].key;
      var cur = T.find(function (x) { return x.key === S.k; }); if (cur) await loadTicket(cur);
    }
    render();
  }
  addEventListener('hashchange', route);

  // Someone new getting in touch, or an answer to us: the list updates by itself.
  var timer;
  world.onChange(function (ch) {
    if (ch.reset) { location.reload(); return; }
    if (ch.entries && !ch.entries.some(function (e) { return !(e.actor && e.actor.session === 'screen'); })) return;
    clearTimeout(timer); timer = setTimeout(function () { refresh(true); }, 400);
  });
  (async function start() {
    try { var c = await world.clock(); if (c && c.now) OT.setNow(c.now); } catch (e) { /* default clock */ }
    await loadTickets();
    await route();
  })();
})();

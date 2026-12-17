// The shared kit for Overthought & Co.'s tools on the Project 01 page.
// Plain words for codes, dates on the world's own clock, avatars, app marks, a toast, and the way one tool
// asks the page to open another ("one thing leads to another"). Each tool is a page of its own; on the
// Project 01 page they sit in frames, and a request to open another tool goes to the page as a message.
(function () {
  var OT = window.OT = window.OT || {};
  // dates come from when.js (loaded first); OT.NOW is the world's clock and is read at call time
  OT.embedded = window.top !== window;
  OT.calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  OT.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  // No codes on screen. Record numbers become plain words; stock codes and tracking references disappear.
  OT.plain = function (t) {
    if (!t) return '';
    var s = String(t)
      .replace(/\s*\(OT-[A-Z0-9-]+\)/g, '').replace(/\bOT-[A-Z0-9-]+\b\s*/g, '')
      .replace(/(?:[Tt]he tracking number is|[Tt]racking(?: number)?:|Reference:)\s+[A-Z]{2}\d{6}GB\.?\s*/g, '')
      .replace(/\b[A-Z]{2}\d{6}GB\b/g, 'its tracking number')
      .replace(/\b(order|Order)\s+(?:number\s+)?(?:ORD|PO)-(\d+)/g, '$1 $2')
      .replace(/\b(?:ORD|PO)-(\d+)/g, 'order $1')
      .replace(/\b[Cc]ase\s+CASE-(\d+)/g, 'case $1').replace(/\bCASE-(\d+)/g, 'case $1')
      .replace(/\bREV-\d+/g, 'the review').replace(/\bINV-(\d+)/g, 'invoice $1')
      .replace(/\b(order|case) \1\b/gi, '$1')
      .replace(/(^|[.!?:]\s+|\n)(order|case|the review|invoice)\b/g, function (m, a, w) { return a + w.charAt(0).toUpperCase() + w.slice(1); });
    return OT.redate(s.replace(/ {2,}/g, ' '));
  };

  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
  var D = function (x) { return OT.at(x); }; // a record's own date
  OT.time = function (x) { x = D(x); return p2(x.getUTCHours()) + ':' + p2(x.getUTCMinutes()); };
  OT.sameDay = function (a, b) { return D(a).toISOString().slice(0, 10) === D(b).toISOString().slice(0, 10); };
  OT.day = function (x) { x = D(x); return x.getUTCDate() + ' ' + MON[x.getUTCMonth()] + (x.getUTCFullYear() !== OT.NOW.getUTCFullYear() ? ' ' + x.getUTCFullYear() : ''); };
  OT.short = function (x) { x = D(x); return OT.sameDay(x, OT.NOW) ? OT.time(x) : OT.day(x); };
  OT.long = function (x) { x = D(x); return DAY[x.getUTCDay()].slice(0, 3) + ' ' + x.getUTCDate() + ' ' + MON[x.getUTCMonth()] + ' ' + x.getUTCFullYear() + ', ' + OT.time(x); };
  OT.dayName = function (x) { x = D(x); var d = Math.round((Date.UTC(OT.NOW.getUTCFullYear(), OT.NOW.getUTCMonth(), OT.NOW.getUTCDate()) - Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate())) / 864e5); return d === 0 ? 'Today' : d === 1 ? 'Yesterday' : DAY[x.getUTCDay()] + ' ' + x.getUTCDate() + ' ' + MON[x.getUTCMonth()] + (x.getUTCFullYear() !== OT.NOW.getUTCFullYear() ? ' ' + x.getUTCFullYear() : ''); };
  OT.ago = function (x) { var m = Math.round((OT.NOW - D(x)) / 6e4); return m < 2 ? 'now' : m < 60 ? m + 'm' : m < 1440 ? Math.round(m / 60) + 'h' : m < 10080 ? Math.round(m / 1440) + 'd' : OT.day(x); };
  // 'Today, 09:43', 'Yesterday', 'Tuesday', '3 Oct': the way mail and chat apps label a moment
  OT.rel = function (x) { var d = OT.dayName(x); return d === 'Today' ? OT.time(x) : d === 'Yesterday' ? 'Yesterday' : (OT.NOW - D(x)) < 6 * 864e5 ? d.split(' ')[0] : OT.day(x); };
  OT.money = function (n) { return '£' + Number(n).toFixed(2).replace(/\.00$/, ''); };

  OT.initials = function (n) {
    var o = String(n || '?').replace(/[^A-Za-z\s-]/g, '').trim().split(/\s+/);
    if (o.length === 2 && /^(Mr|Mrs|Miss|Ms|Dr|Sir|Lady|Captain|Lord|Aunt|Uncle)$/i.test(o[0])) return (o[0][0] + o[1][0]).toUpperCase();
    var w = String(n || '?').replace(/^(Mr|Mrs|Miss|Ms|Dr|Sir|Lady|The|Captain|Lord|Aunt|Uncle|Little|Squire|Duke of)\s+/i, '').replace(/[^A-Za-z\s-]/g, '').trim().split(/\s+/);
    return ((w[0] || '?')[0] + (w.length > 1 ? w[w.length - 1][0] : (w[0] || '')[1] || '')).toUpperCase();
  };
  // A calm, fixed tint per person, so the same person always looks the same across every tool.
  var TINTS = ['#E3E6EB', '#E6E0F5', '#DDEDE6', '#F3E4D8', '#DCE8F3', '#F1E1E7', '#E9E6D8'];
  OT.tint = function (n) { var h = 0; String(n).split('').forEach(function (c) { h = (h * 31 + c.charCodeAt(0)) >>> 0; }); return TINTS[h % TINTS.length]; };
  OT.SPIRAL = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C12.49 2.11 14.02 2.3 14.93 2.65C15.84 3.01 16.73 3.52 17.47 4.12C18.22 4.72 18.9 5.47 19.42 6.25C19.94 7.03 20.35 7.92 20.61 8.8C20.87 9.68 20.98 10.63 20.97 11.53C20.95 12.43 20.78 13.35 20.5 14.18C20.22 15.01 19.79 15.82 19.28 16.52C18.78 17.21 18.14 17.84 17.47 18.33C16.79 18.83 16.01 19.23 15.24 19.49C14.47 19.75 13.63 19.9 12.83 19.91C12.04 19.93 11.21 19.82 10.47 19.6C9.72 19.38 8.99 19.04 8.36 18.62C7.73 18.2 7.16 17.66 6.7 17.08C6.24 16.51 5.86 15.84 5.6 15.18C5.34 14.51 5.19 13.78 5.15 13.09C5.1 12.39 5.18 11.67 5.34 11.02C5.5 10.36 5.78 9.72 6.12 9.16C6.46 8.6 6.91 8.09 7.39 7.67C7.87 7.26 8.43 6.91 9 6.67C9.56 6.42 10.18 6.27 10.77 6.21C11.36 6.15 11.98 6.19 12.54 6.31C13.1 6.43 13.65 6.65 14.13 6.92C14.62 7.19 15.06 7.56 15.42 7.95C15.79 8.34 16.16 9.05 16.31 9.27" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>';
  OT.av = function (name, cls) {
    if (/^Overthought/.test(name)) return '<span class="av co ' + (cls || '') + '">' + OT.SPIRAL + '</span>';
    // A person's picture opens their contact card (people.js), except stand-ins that are not anyone in particular.
    var who = /^(A customer|Customer|Someone|The assistant|You)$/i.test(name) ? '' : ' data-person="' + OT.esc(name) + '"';
    return '<span class="av ' + (cls || '') + '"' + who + ' style="background:' + OT.tint(name) + '">' + OT.esc(OT.initials(name)) + '</span>';
  };

  // Product pictures, matched from an item's name.
  var SLUGS = [['sandwich', 'emergency-sandwich'], ['bubble', 'bubble-wrap'], ['aeroplane', 'paper-aeroplane'], ['ice by post', 'ice-by-post'], ['sock', 'spare-sock'], ['trophy', 'trophy'], ['helmet', 'indoor-helmet'], ['jungle', 'pocket-jungle'], ['boombox', 'boombox-mini'], ['daypack', 'daypack'], ['pen', 'one-good-pen'], ['umbrella', 'other-umbrella'], ['stones', 'skimming-stones'], ['puddle', 'starter-puddle'], ['biscuit', 'biscuit-tin'], ['blip', 'blip']];
  OT.slug = function (name) { var n = String(name).toLowerCase(), s = SLUGS.find(function (x) { return n.indexOf(x[0]) >= 0; }); return s ? s[1] : null; };
  OT.pic = function (name, base) { var s = OT.slug(name); return s ? '<img src="' + (base || '/apps/lib/site/img/') + s + '.jpg" alt="" loading="lazy">' : '<span class="ph"></span>'; };
  OT.itemName = function (n) { return String(n).split(', ')[0]; };
  // A human name for an order: what was in it, and when.
  OT.orderLabel = function (o) { return OT.itemName(o.items[0].name) + (o.items.length > 1 ? ' and ' + (o.items.length - 1) + ' more' : '') + ', ' + OT.day(o.placed_at); };

  // The app marks. One small touch of each app's own colour.
  var CUT = 'var(--cut,#fff)';
  var G = {
    letterbox: '<rect x="3" y="6" width="18" height="13" rx="2.6" fill="currentColor" stroke="none"/><path d="M5.6 8.6 12 13.1l6.4-4.5" stroke="' + CUT + '" stroke-width="1.5"/><circle cx="19.4" cy="6.4" r="3.1" fill="#5FC3EC" stroke="' + CUT + '" stroke-width="1.5"/>',
    frontdesk: '<circle cx="12" cy="6.6" r="1.9" fill="#FF7433" stroke="none"/><path d="M12 8.4v1.4" stroke-width="1.8"/><path d="M4.4 16.8a7.6 7.6 0 0 1 15.2 0Z" fill="currentColor" stroke="none"/><rect x="3" y="17.8" width="18" height="2.4" rx="1.2" fill="currentColor" stroke="none"/>',
    kettle: '<path d="M7.6 11h8.8l2.4 8.6a.8.8 0 0 1-.8 1H6a.8.8 0 0 1-.8-1Z" fill="currentColor" stroke="none"/><path d="M8.8 11.2a3.2 3.2 0 0 1 6.4 0" stroke-width="1.8"/><path d="M17.6 13.6h1.2a1.6 1.6 0 0 1 1.6 1.6v.4a1.6 1.6 0 0 1-1.6 1.6h-.4" stroke-width="1.6"/><path d="M6.4 13.6 3.6 11.4" stroke-width="1.8"/><path d="M16.2 2.4h3.8a1.3 1.3 0 0 1 1.3 1.3v1.9a1.3 1.3 0 0 1-1.3 1.3h-1.4l-1.9 1.5V6.9h-.5a1.3 1.3 0 0 1-1.3-1.3V3.7a1.3 1.3 0 0 1 1.3-1.3Z" fill="#B9A3F0" stroke="none"/>',
    mutter: '<path d="M6 4.5h12a3 3 0 0 1 3 3v6.2a3 3 0 0 1-3 3h-6.6l-4.6 3.6v-3.6H6a3 3 0 0 1-3-3V7.5a3 3 0 0 1 3-3Z" fill="currentColor" stroke="none"/><path d="M6.8 10.6c1.1-1.6 2.1-1.6 3.1 0s2.1 1.6 3.1 0 2.1-1.6 3.1 0" stroke="#3FCFB4" stroke-width="1.6"/>',
    squint: '<rect x="14.6" y="3" width="5.4" height="3" rx="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="13" r="8.4" fill="currentColor" stroke="none"/><circle cx="12" cy="13" r="4.6" fill="#F45BA6" stroke="' + CUT + '" stroke-width="1.5"/><circle cx="13.6" cy="11.4" r="1.1" fill="' + CUT + '" stroke="none"/>',
    till: '<path d="M11.4 3.2h6.6a2.8 2.8 0 0 1 2.8 2.8v6.6a1.4 1.4 0 0 1-.4 1l-8 8a1.8 1.8 0 0 1-2.6 0l-6.4-6.4a1.8 1.8 0 0 1 0-2.6l8-8a1.4 1.4 0 0 1 1-.4Z" fill="currentColor" stroke="none"/><circle cx="16.4" cy="7.6" r="1.9" fill="#57C98A" stroke="' + CUT + '" stroke-width="1.2"/>',
    stockroom: '<rect x="3" y="12.6" width="8.6" height="8" rx="1.4" fill="currentColor" stroke="none"/><rect x="12.4" y="12.6" width="8.6" height="8" rx="1.4" fill="currentColor" stroke="none"/><rect x="7.7" y="3.6" width="8.6" height="8" rx="1.4" fill="currentColor" stroke="none"/><path d="M12 3.6v3.2" stroke="#D9A066" stroke-width="1.8" stroke-linecap="butt"/><path d="M7.3 12.6v2.6M16.7 12.6v2.6" stroke="' + CUT + '" stroke-width="1.4" stroke-linecap="butt"/>',
    tally: '<path d="M5.6 4.5v15M10 4.5v15M14.4 4.5v15M18.8 4.5v15" stroke-width="2.2"/><path d="M3 16.4 21 7.6" stroke="' + CUT + '" stroke-width="4.6"/><path d="M3 16.4 21 7.6" stroke="#E5A800" stroke-width="2.2"/>',
    megaphone: '<path d="M3.6 9.8 13 5.6v12.8l-9.4-4.2Z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><rect x="12.2" y="4" width="3" height="16" rx="1.5" fill="currentColor" stroke="none"/><path d="M6.4 14.6 7.6 19" stroke-width="1.8"/><path d="M18.2 9.4a3.6 3.6 0 0 1 0 5.2M20.4 7.2a6.8 6.8 0 0 1 0 9.6" stroke="#FF5A4E" stroke-width="1.6"/>',
    shop: '<circle cx="12" cy="12" r="8.6" fill="currentColor" stroke="none"/><path d="M3.4 12h17.2M12 3.4c2.6 2.6 3.4 5.6 3.4 8.6s-.8 6-3.4 8.6c-2.6-2.6-3.4-5.6-3.4-8.6s.8-6 3.4-8.6Z" stroke="' + CUT + '" stroke-width="1.4"/><circle cx="17.8" cy="6.2" r="3" fill="#FF7433" stroke="' + CUT + '" stroke-width="1.4"/>',
    filing: '<path d="M7.4 9V4.4a1 1 0 0 1 1-1h2.8l1.2 1.4h3.2a1 1 0 0 1 1 1V9Z" fill="#B9A27A" stroke="none"/><rect x="4.5" y="7.4" width="15" height="13.6" rx="2" fill="currentColor" stroke="none"/><path d="M4.5 14.2h15" stroke="' + CUT + '" stroke-width="1.2"/><path d="M10 10.8h4M10 17.6h4" stroke="' + CUT + '" stroke-width="1.6"/>',
    news: '<rect x="3.5" y="3" width="17" height="18" rx="2.2" fill="currentColor" stroke="none"/><path d="M6.5 6.8h11" stroke="' + CUT + '" stroke-width="2.2" stroke-linecap="butt"/><rect x="6.2" y="10" width="5.4" height="4.6" rx=".8" fill="#E8C66A" stroke="none"/><path d="M14 10.8h3.6M14 13.8h3.6M6.6 17.6h11" stroke="' + CUT + '" stroke-width="1.2"/>'
  };
  OT.glyph = function (k, size) { return '<svg class="glyph" width="' + (size || 24) + '" height="' + (size || 24) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + G[k] + '</svg>'; };

  // Small interface icons.
  var I = {
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', back: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z"/>',
    reply: '<path d="M4.5 6.5h15v9h-8.5L6.5 19v-3.5h-2Z"/>', repost: '<path d="M7 7h10v4M17 17H7v-4M14 4l3 3-3 3M10 20l-3-3 3-3"/>',
    share: '<path d="M12 4v11M7.5 8.5 12 4l4.5 4.5M5 14v5h14v-5"/>', box: '<path d="M4 8.5 12 4l8 4.5v7L12 20l-8-4.5Z"/><path d="M4 8.5 12 13l8-4.5M12 13v7"/>',
    person: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 19.5c1.2-3.4 3.8-5 7-5s5.8 1.6 7 5"/>', mail: '<rect x="3" y="6" width="18" height="13" rx="2.5"/><path d="m4 8 8 5.5L20 8"/>',
    chat: '<path d="M5 5h14v10H10l-4 4v-4H5Z"/>', star: '<path d="m12 4 2.4 5 5.4.7-4 3.7 1 5.4L12 16.2 7.2 18.8l1-5.4-4-3.7 5.4-.7Z"/>', send: '<path d="M4 12 20 4l-4 16-4-6.5Z"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', hash: '<path d="M9 4 7 20M17 4l-2 16M4.5 9h16M3.5 15h16"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    bookmark: '<path d="M6.5 4h11v16l-5.5-4-5.5 4Z"/>', home: '<path d="M4 11 12 4l8 7v9h-5v-6H9v6H4Z"/>', grid: '<rect x="4" y="4" width="7" height="7"/><rect x="13" y="4" width="7" height="7"/><rect x="4" y="13" width="7" height="7"/><rect x="13" y="13" width="7" height="7"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15Z"/><path d="M10 20.5h4"/>', inbox: '<path d="M4 13.5 6.3 6a2 2 0 0 1 1.9-1.4h7.6A2 2 0 0 1 17.7 6l2.3 7.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><path d="M4 13.5h4.5l1.2 2.2h4.6l1.2-2.2H20"/>',
    flag: '<path d="M6 21V4M6 4h11l-2 4 2 4H6"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', tag: '<path d="M11.4 3.2h6.6a2.8 2.8 0 0 1 2.8 2.8v6.6l-9 9-9-9Z"/><circle cx="16.2" cy="7.8" r="1.4"/>',
    doc: '<path d="M6 3h8l4 4v14H6Z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>', pound: '<path d="M16.5 6.8A3.8 3.8 0 0 0 9.5 8.8V19M7 19h10M7 13h7"/>',
    users: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.9-3 3.3-4.6 6-4.6s5.1 1.6 6 4.6"/><path d="M16 5.6a3 3 0 0 1 0 5.8M18 14.6c1.6.6 2.6 2.1 3 4.9"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>',
    edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/>', truck: '<path d="M3 6.5h11v9H3zM14 10h4l3 3v2.5h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>'
  };
  OT.ico = function (k, cls) { return '<svg class="ico ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + I[k] + '</svg>'; };

  // State in the address: #customer=C-2015 and so on, so the page (and links) can open a tool at a record.
  OT.hash = function () { return new URLSearchParams(location.hash.slice(1)); };
  OT.setHash = function (obj) {
    var h = new URLSearchParams(); Object.keys(obj).forEach(function (k) { if (obj[k] != null && obj[k] !== '') h.set(k, obj[k]); });
    history.replaceState(null, '', '#' + h.toString());
  };
  // Ask for another tool. On the Project 01 page the page opens it in its place; alone, we go there.
  OT.open = function (tool, params) {
    var h = new URLSearchParams(params || {}).toString();
    if (OT.embedded) window.parent.postMessage({ ot: 'open', tool: tool, hash: h }, location.origin);
    else location.href = '../' + ({ frontdesk: 'front-desk', news: 'daily-overthinker', filing: 'files' }[tool] || tool) + '/#' + h;
  };

  // New things arrive calmly. Call after drawing a list: rows (items) whose key was not there last time get the .is-new wash.
  // The first call for a list only learns what is already there, so opening an app does not flash everything.
  var seenItems = {};
  OT.arrive = function (list, items, keyOf, scope) {
    var name = list.id || items, known = seenItems[name], now = {};
    if (known && known.__scope !== scope) known = null;   // another box or channel: a fresh list, nothing is "new"
    now.__scope = scope;
    Array.prototype.forEach.call(list.querySelectorAll(items), function (el) {
      var k = keyOf(el); now[k] = 1;
      if (known && !known[k]) el.classList.add('is-new');
    });
    seenItems[name] = now;
  };
  // A number changed (a badge counting down): give it a small nod.
  OT.nod = function (el) { el.classList.remove('ot-nod'); void el.offsetWidth; el.classList.add('ot-nod'); };

  var tt;
  OT.toast = function (text) {
    var t = document.getElementById('ot-toast');
    if (!t) { t = document.createElement('div'); t.id = 'ot-toast'; t.className = 'ot-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = text; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(function () { t.classList.remove('on'); }, 2600);
  };
})();

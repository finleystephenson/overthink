// The back-office apps' shared frame: the side menu, views by address (#v=orders&id=…), search, a drawer,
// and two small charts. Each app calls BO.start({ name, glyph, views: [{ id, label, icon, count, search, render }] }).
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = OT.esc;
  var BO = window.BO = {};
  var S = { v: null, q: '', id: null }, app;
  BO.state = S;

  BO.start = function (a) {
    app = a;
    document.body.innerHTML = '<div class="bo"><nav class="nav" id="nav"></nav><main class="main"><header class="mh"><button class="iconbtn menu" id="menu" aria-label="Menu">' + OT.ico('menu') + '</button><h1 id="title"></h1><label class="srch" id="srchL" hidden>' + OT.ico('search') + '<input id="q" type="search" aria-label="Search"></label><span id="act"></span></header><div class="view" id="view"></div></main></div><div class="scrim" id="scrim"></div><aside class="drawer" id="drawer" aria-hidden="true"></aside>';
    $('#menu').onclick = function () { $('#nav').classList.toggle('on'); };
    $('#scrim').onclick = BO.close;
    $('#q').addEventListener('input', function () { S.q = this.value; draw(true); });
    addEventListener('keydown', function (e) { if (e.key === 'Escape') BO.close(); });
    addEventListener('hashchange', route);
    document.addEventListener('click', function (e) {
      var n = e.target.closest('[data-view]'); if (n) { go(n.dataset.view); return; }
      if (e.target.closest('[data-close]')) BO.close();
    });
    route();
  };
  function view() { return app.views.find(function (v) { return v.id === S.v; }) || app.views[0]; }
  function go(v, id) { S.v = v; S.id = id || null; S.q = ''; $('#q').value = ''; OT.setHash(id ? { v: v, id: id } : { v: v }); $('#nav').classList.remove('on'); BO.close(); draw(); }
  BO.go = go;
  function route() { var h = OT.hash(); S.v = h.get('v') || app.views[0].id; S.id = h.get('id'); draw(); if (S.id && view().open) view().open(S.id); }
  function draw(keep) {
    var v = view();
    $('#nav').innerHTML = '<div class="brand">' + OT.glyph(app.glyph, 28) + app.name + '</div>' + app.views.map(function (x) { return '<button class="nv' + (x === v ? ' on' : '') + '" data-view="' + x.id + '">' + OT.ico(x.icon) + x.label + (x.count ? '<span class="n">' + x.count() + '</span>' : '') + '</button>'; }).join('') + '<div class="foot">Overthought &amp; Co.</div>';
    $('#title').innerHTML = esc(v.title || v.label);
    $('#srchL').hidden = !v.search; $('#q').placeholder = v.search || '';
    $('#act').innerHTML = v.action ? v.action() : '';
    var sc = $('#view').scrollTop;
    $('#view').innerHTML = v.render(S.q.toLowerCase().trim());
    if (keep) $('#view').scrollTop = sc; else $('#view').scrollTop = 0;
    if (v.after) v.after();
    // A new order row (Till) washes in; the first draw of a view, or of a new search, only learns what is already there.
    if (OT.arrive) OT.arrive($('#view'), '[data-order]', function (el) { return el.dataset.order; }, S.v + '|' + S.q);
  }
  BO.redraw = function () { draw(true); };
  BO.open = function (title, sub, html) {
    $('#drawer').innerHTML = '<div class="dh"><h2>' + title + (sub ? '<small>' + sub + '</small>' : '') + '</h2><button class="iconbtn" data-close aria-label="Close">' + OT.ico('x') + '</button></div><div class="db">' + html + '</div>';
    $('#drawer').classList.add('on'); $('#drawer').setAttribute('aria-hidden', 'false'); $('#scrim').classList.add('on');
  };
  BO.close = function () { var d = $('#drawer'); if (!d) return; d.classList.remove('on'); d.setAttribute('aria-hidden', 'true'); $('#scrim').classList.remove('on'); if (S.id) { S.id = null; OT.setHash({ v: S.v }); } };
  BO.pill = function (t, kind) { return '<span class="pill ' + (kind || '') + '">' + esc(t) + '</span>'; };
  BO.cap = function (s) { return String(s || '').replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); }); };
  BO.money0 = function (n) { return (n < 0 ? '−' : '') + '£' + Math.abs(Math.round(n)).toLocaleString('en-GB'); };
  BO.money2 = function (n) { return (n < 0 ? '−' : '') + '£' + Math.abs(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  // A bar chart: rows of [label, value] (and an optional second series drawn behind).
  BO.bars = function (rows, opt) {
    opt = opt || {}; var w = 640, h = 200, n = rows.length, pad = 22, bw = (w - 10) / n;
    var vals = rows.map(function (r) { return r[1]; }).concat(rows.map(function (r) { return r[2] || 0; }));
    var mx = Math.max.apply(null, vals.concat([1])), mn = Math.min.apply(null, vals.concat([0]));
    var y = function (v) { return pad + (mx - v) / (mx - mn || 1) * (h - pad * 2); };
    var out = '<line x1="0" x2="' + w + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    rows.forEach(function (r, i) {
      var x = 5 + i * bw;
      if (r[2] != null) out += '<rect class="b2" x="' + (x + bw * .12).toFixed(1) + '" y="' + Math.min(y(r[2]), y(0)).toFixed(1) + '" width="' + (bw * .76).toFixed(1) + '" height="' + Math.abs(y(r[2]) - y(0)).toFixed(1) + '" rx="2"/>';
      out += '<rect class="b' + (r[1] < 0 ? ' neg' : '') + '" x="' + (x + bw * (r[2] != null ? .3 : .14)).toFixed(1) + '" y="' + Math.min(y(r[1]), y(0)).toFixed(1) + '" width="' + (bw * (r[2] != null ? .4 : .72)).toFixed(1) + '" height="' + Math.max(1, Math.abs(y(r[1]) - y(0))).toFixed(1) + '" rx="2"><title>' + esc(r[0]) + ': ' + esc(opt.fmt ? opt.fmt(r[1]) : r[1]) + '</title></rect>';
      if (opt.every && i % opt.every === 0) out += '<text x="' + x.toFixed(1) + '" y="' + (h - 4) + '">' + esc(r[0]) + '</text>';
    });
    return '<svg class="chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(opt.label || 'Chart') + '">' + out + '</svg>';
  };
  BO.match = function (q, text) { return !q || String(text).toLowerCase().indexOf(q) >= 0; };
})();

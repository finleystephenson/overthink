// When things happened, on the company's own clock.
// The site's tool pages move every date so the world's last day is the visitor's today. Here the apps are live: the
// sandbox has a clock of its own and every record is dated by it, so nothing is moved (SHIFT is 0). An app calls
// OT.setNow(clock.now) once it has the world's time (and again when time moves); the helpers in kit.js read OT.NOW.
(function () {
  var OT = window.OT = window.OT || {};
  var SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var raw = function (x) { return x instanceof Date ? x.getTime() : Date.parse(String(x).length === 10 ? x + 'T12:00:00Z' : x); };
  OT.SHIFT = 0;
  OT.NOW = new Date('2026-11-23T10:00:00Z');
  OT.setNow = function (iso) { var t = Date.parse(iso); if (!isNaN(t)) { OT.NOW = new Date(t); OT.RAW_NOW = new Date(t).toISOString(); } };
  OT.RAW_NOW = OT.NOW.toISOString();
  OT.at = function (x) { return new Date(raw(x)); };
  OT.month = function (m) { return new Date(Date.parse(m + '-15T12:00:00Z')); };
  OT.year = function (x) { return OT.at(x).getUTCFullYear(); };
  OT.redate = function (s) { return s || ''; };
  OT.SHORT_MONTHS = SHORT;
})();

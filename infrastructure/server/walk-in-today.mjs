// A walk-in company opens on the visitor's own today.
//
// The world's records end at one fixed day (Monday 23 November 2026, 10:00): the benchmark and the tests depend on that.
// For a walk-in desk the whole world is moved by whole days ONCE, when the desk is made (before the first day is seeded
// and before "start again" takes its snapshot), so that the world's last day is the day the visitor opened it. After that
// the engine, the AI voices, the newspaper, a connected AI and every app agree on the date with no per-app work, and
// reset returns to the moved world, byte for byte.
//
// What moves:  every "YYYY-MM-DD" and ISO "YYYY-MM-DDTHH:MM:SSZ" string and object key, month labels "YYYY-MM" (by the
// whole months between the two days; a partly-run month keeps its label shift, which is approximate), and dates written in
// words ("22 Nov 2026"). Ids and keys that merely contain a date inside a longer string (random-number keys) are left alone.
// Weekday names in written text turn with the move ("on Friday" in a message sent on a Monday stays two days on from the
// day it was sent): every weekday name goes on by the move's days modulo 7, except where it is part of a name ("Black
// Friday", "Man Friday", "Good Friday"), which would be wrong to turn. A message that names a weekday AND says nothing of
// when it was sent still reads right, because the day it was sent moved by the same amount.
// What does not move, on purpose: seasonal stories are not rewritten. The calendar events
// that were planned for the old season (Black Friday week...) are taken out of the first screen instead of being rewritten
// ("prefer leaving it out"); the events plug-in then plans the real season of the new date as time moves on.
const DAY = 86400000;
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** Today's date (YYYY-MM-DD) in the UK for a time in ms. A page at the other side of midnight is at most a day out: never trusted beyond that. */
export const ukDay = (ms = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));

/** Whole days from one YYYY-MM-DD to another. */
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

const addDays = (ymd, n) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const addMonths = (ym, n) => { const [y, m] = ym.split("-").map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`; };

/**
 * Moves everything in `st` (a world state) by `days` whole days, in place. Returns st.
 * @param {object} st
 * @param {number} days Whole days (positive = later).
 * @param {string} from The world's old last day, YYYY-MM-DD.
 */
export function shiftState(st, days, from = String(st.now).slice(0, 10)) {
  if (!days) return st;
  const to = addDays(from, days);
  const months = (Number(to.slice(0, 4)) * 12 + Number(to.slice(5, 7))) - (Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)));
  const mv = (s) => {
    if (typeof s !== "string" || s.length < 7 || s.length > 40) return s;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return addDays(s, days);
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?Z$/.test(s)) return addDays(s.slice(0, 10), days) + s.slice(10);
    if (/^\d{4}-\d{2}$/.test(s) && +s.slice(5) >= 1 && +s.slice(5) <= 12) return addMonths(s, months);
    return s;
  };
  // dates written in words, "22 Nov 2026" or "6 December 2025"
  const words = (s) => s.replace(/\b(\d{1,2}) (Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?) (\d{4})\b/g, (m, d, mo, y) => {
    const iso = `${y}-${String(SHORT.indexOf(mo.slice(0, 3)) + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    const n = addDays(iso, days);
    return `${Number(n.slice(8))} ${(mo.length > 3 ? FULL : SHORT)[Number(n.slice(5, 7)) - 1]} ${n.slice(0, 4)}`;
  });
  const turn = ((days % 7) + 7) % 7;
  const WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const weekdays = (s) => (turn && /day\b/.test(s) ? s.replace(/(\b(?:Black|Good|Man|Boxing|Super|Bloody|Easter|Cyber|Pancake|Maundy|Palm|Ash|Shrove) )?\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\b/g, (m, pre, d) => (pre ? m : WEEK[(WEEK.indexOf(d) + turn) % 7])) : s);
  const walk = (v) => {
    if (typeof v === "string") { const m = mv(v); return m !== v ? m : weekdays(v.length > 12 && /\d{4}/.test(v) ? words(v) : v); }
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) { const x = v[i]; if (x && typeof x === "object") walk(x); else if (typeof x === "string") v[i] = walk(x); } return v; }
    if (v && typeof v === "object") {
      for (const k of Object.keys(v)) {
        const x = v[k];
        if (x && typeof x === "object") walk(x); else if (typeof x === "string") v[k] = walk(x);
        const nk = mv(k);
        if (nk !== k) { v[nk] = v[k]; delete v[k]; }
      }
      return v;
    }
    return v;
  };
  walk(st);
  return st;
}

/** Takes the planned calendar events and the news about them out of the moved world: their season no longer matches the date. */
export function dropOldSeason(st) {
  const old = new Set((st.world_events || []).filter((e) => e.family === "calendar" || /^cal-/.test(e.template || "")).map((e) => e.id));
  st.world_events = (st.world_events || []).filter((e) => !old.has(e.id));
  st.news = (st.news || []).filter((n) => !(n.event && old.has(n.event)));
  return st;
}

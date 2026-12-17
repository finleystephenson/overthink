// The status strip: three small figures that are always on screen, in the menu bar (or a row under it on a phone).
//   Bank       the money in the books, with how far it has moved since the desk opened   -> opens Tally
//   Customers  how the shop's customers feel about you, in a word                         -> opens Front Desk
//   Team       what your colleagues think of you, in a word                               -> opens Kettle
// The server works the numbers out from the desk's own state (infrastructure/server/walk-in-status.mjs); this file only
// draws them, moves each with a short calm animation when it changes, and, when the server says a working day is due,
// asks for it to be rolled over once nobody is part-way through typing. No points, levels or messages.
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const gbp = (n) => `${n < 0 ? "-" : ""}£${Math.abs(Math.round(n)).toLocaleString("en-GB")}`;
const ITEMS = [["money", "Bank", "tally"], ["customers", "Customers", "front-desk"], ["team", "Team", "kettle"]];

/** True when someone is in the middle of writing something: a text box with words in it, in the page or in any app window. */
export function typingNow(doc = document) {
  const live = (d) => {
    const a = d.activeElement;
    if (!a) return false;
    if (a.tagName === "IFRAME") { try { return live(a.contentDocument); } catch { return false; } }
    const field = a.tagName === "TEXTAREA" || (a.tagName === "INPUT" && /^(text|search|email|url|number|)$/i.test(a.type || "")) || a.isContentEditable;
    return !!field && String(a.value ?? a.textContent ?? "").trim().length > 0;
  };
  return live(doc);
}

/**
 * @param {HTMLElement} root The strip's element.
 * @param {function(string): void} openApp
 * @param {function(): Promise<void>} refresh Looks at the clock again (called after a day rolls over).
 */
export function mountStatus(root, openApp, refresh) {
  root.innerHTML = ITEMS.map(([k, name]) => `<button class="st st-${k}" type="button" data-k="${k}" title="${esc(name)}"><span class="k">${esc(name)}</span><b class="v">·</b><span class="d"></span><span class="bar"><i></i></span></button>`).join("");
  root.addEventListener("click", (e) => { const b = e.target.closest(".st"); if (b) openApp(ITEMS.find((x) => x[0] === b.dataset.k)[2]); });
  const last = {};
  let rolling = false;

  function paint(k, value, word, change) {
    const el = root.querySelector(`.st-${k}`);
    el.querySelector(".v").textContent = k === "money" ? gbp(value) : word;
    el.querySelector(".bar i").style.width = k === "money" ? "0" : `${Math.max(4, value)}%`;
    el.dataset.level = k === "money" ? "" : value >= 55 ? "good" : value >= 40 ? "mid" : "low";
    if (k === "money") { const d = el.querySelector(".d"); d.textContent = change ? `${change > 0 ? "▲" : "▼"} ${gbp(Math.abs(change))}` : ""; d.dataset.dir = change > 0 ? "up" : change < 0 ? "down" : ""; }
    el.setAttribute("aria-label", k === "money" ? `Bank ${gbp(value)}` : `${k === "team" ? "Team" : "Customers"}: ${word}`);
  }
  function nudge(k, dir) { const el = root.querySelector(`.st-${k}`); el.classList.remove("is-up", "is-down"); void el.offsetWidth; el.classList.add(dir > 0 ? "is-up" : "is-down"); }

  /** Draws a new status from the clock's `tick` object. */
  function update(tick) {
    const s = tick?.status;
    if (!s) { root.hidden = true; return; }
    root.hidden = false;
    paint("money", s.money.value, "", s.money.change);
    paint("customers", s.customers.value, s.customers.word);
    paint("team", s.team.value, s.team.word);
    for (const [k, v] of [["money", s.money.value], ["customers", s.customers.value], ["team", s.team.value]]) {
      if (last[k] !== undefined && v !== last[k]) nudge(k, v - last[k]);
      last[k] = v;
    }
    if (tick.due) rollSoon();
  }

  /** A day is due: wait a moment, and until nobody is typing, then ask the server to roll it (it refuses unless it is due). */
  function rollSoon() {
    if (rolling) return;
    rolling = true;
    let tries = 0;
    const go = async () => {
      if (typingNow() && tries++ < 12) return setTimeout(go, 1500);   // the server rolls it by itself after 20 s in any case
      await fetch("/walk-in/play/roll", { method: "POST" }).catch(() => null);
      rolling = false;
      refresh();
    };
    setTimeout(go, 1500);
  }
  return { update };
}

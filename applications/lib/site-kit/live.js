// What the eight back-office apps share when they run on live sandbox data instead of the site's sample files.
// The look comes from ../site/ (kit.js, bo.js, bo.css: copied from the approved tool pages). This file is only the
// glue: the shared client, the world's clock, a debounced refresh when something changes, and small form helpers.
import { getClient } from "../client.js";
import { isScreenRead } from "../client.js";

export const world = getClient();
const OT = window.OT;

// A product picture that is missing becomes a plain tile. (A listener, not an onerror attribute, so the page's
// Content-Security-Policy needs no unsafe-inline for scripts.)
document.addEventListener("error", (e) => {
  const t = e.target;
  if (t && t.tagName === "IMG" && t.hasAttribute("data-ph")) t.replaceWith(Object.assign(document.createElement("span"), { className: "ph" }));
}, true);

/** Reads the sandbox's clock into the site kit, so "Today" and "Yesterday" mean the company's today. Returns ISO now. */
export async function syncClock() {
  const c = await world.clock().catch(() => null);
  if (c?.now) OT.setNow(c.now);
  return OT.RAW_NOW;
}

/**
 * Calls `reload` (then redraws) whenever something other than a screen read changes the world: a person here,
 * an outside AI, or time moving on. One reload at a time; a change that arrives meanwhile asks for one more.
 * @param {function(): Promise<void>} reload reads the world again into the app's state
 * @param {function(): void} redraw draws the current view from that state
 */
export function keepLive(reload, redraw) {
  let busy = false, again = false, timer = null;
  const run = async () => {
    if (busy) { again = true; return; }
    busy = true;
    try { await syncClock(); await reload(); keepPlace(redraw); } catch (e) { console.error(e); }
    busy = false;
    if (again) { again = false; run(); }
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(run, 400); };
  world.onChange((change) => {
    if (change.reset || change.now !== change.previousNow || (change.entries || []).some((e) => !isScreenRead(e))) soon();
  });
  document.addEventListener("ot:day", soon);
  // The desktop says something has just landed (a shop order): read again now instead of at the next two-second look.
  addEventListener("message", (e) => { if (e.origin === location.origin && e.source === parent && e.data?.ot === "changed") soon(); });
  return run;
}

/**
 * Runs a redraw without losing the person's place: what is typed in any box with an id, which box has the cursor (and where),
 * and how far every scrolling area is scrolled. A background refresh must never empty a half-written message or jump the page.
 * (A scrolling area is found by its id, or by its class and position among the others of that class.)
 */
export function keepPlace(redraw) {
  const key = (el) => (el.id ? `#${el.id}` : el.classList.length ? `.${el.classList[0]}:${[...document.getElementsByClassName(el.classList[0])].indexOf(el)}` : null);
  const boxes = [...document.querySelectorAll("input[id], textarea[id], select[id]")].filter((f) => f.type !== "hidden" && f.type !== "submit")
    .map((f) => ({ id: f.id, value: f.value, checked: f.checked, changed: f.value !== f.defaultValue || f.checked !== f.defaultChecked }));
  const at = document.activeElement, focus = at && at.id ? { id: at.id, a: at.selectionStart, b: at.selectionEnd } : null;
  const scrolls = [...document.querySelectorAll("*")].filter((el) => el.scrollTop > 0 && key(el)).map((el) => [key(el), el.scrollTop]);
  redraw();
  for (const b of boxes) {
    const el = document.getElementById(b.id);
    if (!el || !b.changed || el.value === b.value) continue;
    el.value = b.value; el.checked = b.checked;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }
  for (const [k, top] of scrolls) {
    const el = k[0] === "#" ? document.getElementById(k.slice(1)) : (() => { const [c, i] = k.slice(1).split(":"); return document.getElementsByClassName(c)[Number(i)]; })();
    if (el) el.scrollTop = top;
  }
  if (focus) { const el = document.getElementById(focus.id); if (el && el !== document.activeElement) { el.focus({ preventScroll: true }); try { el.setSelectionRange(focus.a, focus.b); } catch { /* not a text box */ } } }
}

/** A form field in the drawer. `attrs` is a string of extra attributes, already safe. */
export function field(label, name, value = "", attrs = "") {
  return `<label class="fld"><span>${OT.esc(label)}</span><input class="in" name="${name}" value="${OT.esc(value)}" ${attrs}></label>`;
}

/**
 * Wires an inline form: on submit, runs `submit(FormData)` with the button disabled; "Not now" empties the slot.
 * @param {Element} slot where the form was drawn
 * @param {function(FormData): Promise<void>} submit
 */
export function wireForm(slot, submit) {
  const f = slot.querySelector("form");
  f.querySelector("input:not([type=radio]):not([type=hidden]), select, textarea")?.focus();
  f.querySelector("[data-cancel]")?.addEventListener("click", () => { slot.innerHTML = ""; });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = f.querySelector("[type=submit]");
    btn.disabled = true;
    try { await submit(new FormData(f)); } finally { if (btn.isConnected) btn.disabled = false; }
  });
}

/** A line of feedback under a button: tone is "ok" or "bad". */
export const said = (text, tone = "") => text ? `<p class="said ${tone}" role="status">${OT.esc(text)}</p>` : "";

/** Runs a tool as the person at the desk and returns the engine's answer ({ ok, data } or { ok:false, error }). */
export const call = (tool, input) => world.call(tool, input);
export const read = (tool, input) => world.call(tool, input, { screen: true });

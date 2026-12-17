// Who made this, and the one thing a visitor should know, kept out of the company's own software:
//   - "Made by Expanza" on the menu bar, a plain link (no About window);
//   - a sticky note on the desktop: nothing is real, AI writes the replies, one cookie. It blocks nothing, and once
//     taken off it stays off for that browser. The cookie is strictly necessary, so the note tells; it does not ask.
// "Connect your AI" (applications/connect/) is built but not offered: the owner decided it would confuse visitors.
const OFF = "overthought.note";

/**
 * @param {Map<string, object>} apps The desktop's app list (unused here; the desktop passes it to every extra).
 * @param {function(string): void} openApp
 * @param {HTMLElement} menuRight The menu bar's right side.
 */
export function registerExtras(apps, openApp, menuRight) {
  const css = document.createElement("link");
  css.rel = "stylesheet"; css.href = "extras.css"; document.head.append(css);
  const made = document.createElement("a");
  made.className = "mb-item made"; made.href = "https://expanza.co.uk"; made.target = "_blank"; made.rel = "noopener";
  made.innerHTML = `<img src="expanza.svg" alt="" width="14" height="14"><span>Made by Expanza</span>`;
  menuRight.prepend(made);
  // Full screen makes it feel like the company's own computer. Not offered where the browser cannot (iPhones).
  if (document.fullscreenEnabled) {
    const full = document.createElement("button"), page = document.documentElement;
    full.type = "button"; full.className = "mb-item full";
    const say = () => { full.textContent = document.fullscreenElement ? "Leave full screen" : "Full screen"; };
    full.addEventListener("click", () => (document.fullscreenElement ? document.exitFullscreen() : page.requestFullscreen({ navigationUI: "hide" })).catch(() => {}));
    document.addEventListener("fullscreenchange", say); say();
    made.after(full);
  }
  let off = false;
  try { off = localStorage.getItem(OFF) === "1"; } catch { /* private browsing: the note simply shows each time */ }
  if (off) return;
  const note = document.createElement("aside");
  note.className = "sticky"; note.setAttribute("aria-label", "A note on the desktop");
  note.innerHTML = `<b>Nothing here is real.</b>
    <p>Say what you like to the people, they’re AI. Just keep private things private.</p>
    <button type="button">Got it</button>`;
  note.querySelector("button").addEventListener("click", () => {
    try { localStorage.setItem(OFF, "1"); } catch { /* as above */ }
    note.classList.add("gone"); setTimeout(() => note.remove(), 260);
  });
  document.body.append(note);
}

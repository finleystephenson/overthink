// Connect your AI: the visitor's own AI, pointed at their own desk. All requests are to this server with the desk's
// cookie; the page never sees the owner token. Everything that is not fixed text is escaped before it is drawn.
const main = document.getElementById("main");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const CLIENTS = [
  ["claude_code", "Claude Code", "Paste this into a terminal:"],
  ["claude_desktop", "Claude Desktop", "Settings, Developer, Edit Config. Add this (needs Node.js), then restart Claude:"],
  ["chatgpt", "ChatGPT", "Plugins, Add custom MCP server. Paste this as the Server URL and choose No authentication:"],
  ["cursor", "Cursor", "Add this to your mcp.json:"],
  ["generic", "Any MCP client", "Use these details:"],
];

let jobs = [], picked = null, shown = null, tab = "claude_code", conn = null, busy = false, error = "";

async function api(method, path, body) {
  const r = await fetch(path, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
  const j = r ? await r.json().catch(() => null) : null;
  if (!r?.ok) throw new Error(j?.error?.message || "Could not reach the company computer.");
  return j.data;
}

const ago = (iso) => {
  const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
  return s < 60 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};

function draw() {
  const live = conn && conn.calls > 0;
  main.innerHTML = `
    <h1>Connect your AI</h1>
    <p class="lede">Point your own AI at this company and watch it work in the apps. It only ever touches your desk.</p>
    <section class="card" aria-labelledby="h-job"><h2 id="h-job">What should it do?</h2>
      <ul class="jobs" role="radiogroup" aria-labelledby="h-job">${jobs.map((j) => `<li><button class="job" role="radio" aria-checked="${picked === j.id}" data-job="${esc(j.id)}"><span class="dot"></span><span><b>${esc(j.name)}</b><small>${esc(j.plain)}</small></span></button></li>`).join("")}</ul>
      <div class="row"><button class="btn pri" id="make" ${picked && !busy ? "" : "disabled"}>${conn ? "Make a new connection" : "Get my connection"}</button>${conn ? `<span class="note">A new one stops the old one.</span>` : ""}</div>
      ${error ? `<p class="err" role="alert">${esc(error)}</p>` : ""}
    </section>
    ${shown ? `<section class="card" aria-labelledby="h-set"><h2 id="h-set">Set up your AI</h2>
      <div class="tabs" role="tablist">${CLIENTS.map(([k, n]) => `<button class="tab" role="tab" aria-selected="${tab === k}" data-tab="${k}">${esc(n)}</button>`).join("")}</div>
      <p class="how">${esc(CLIENTS.find((c) => c[0] === tab)[2])}</p>
      <pre id="code">${esc(shown[tab])}</pre>
      <div class="row"><button class="btn" id="copy">Copy</button><button class="btn" id="copySecret">Copy just the secret</button></div>
      <p class="note">Shown once. Anyone with it can act as this job on your desk, so keep it to yourself. Then tell your AI: "Start the job".</p>
    </section>` : ""}
    <section class="card" aria-labelledby="h-st"><h2 id="h-st">Your AI</h2>
      ${conn ? `<div class="state"><span class="led ${live ? "on" : ""}"></span>${live ? "Connected and working" : "Waiting for your AI to connect"}: ${esc(conn.name)}</div>
        <p class="sum">${esc(conn.summary)}</p>
        ${conn.recent.length ? `<ul class="recent">${conn.recent.map((r) => `<li><span>${esc(r.what)}${r.ok ? "" : " (the rules said no)"}</span><time>${esc(ago(r.at))}</time></li>`).join("")}</ul>` : ""}
        <p class="note">What it does shows up in the apps with a "Your AI" mark, and in tomorrow's paper.</p>
        <div class="row"><button class="btn" id="off">Disconnect</button></div>`
      : `<div class="state"><span class="led"></span>Not connected</div>`}
    </section>`;
}

async function copy(text, btn) {
  try { await navigator.clipboard.writeText(text); btn.textContent = "Copied"; } catch {
    // The clipboard can be blocked: select the text so Ctrl/Cmd+C works.
    const pre = document.getElementById("code"); const r = document.createRange(); r.selectNodeContents(pre);
    getSelection().removeAllRanges(); getSelection().addRange(r); btn.textContent = "Press Ctrl/Cmd+C";
  }
  setTimeout(() => { btn.textContent = btn.id === "copy" ? "Copy" : "Copy just the secret"; }, 1800);
}

main.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.job) { picked = b.dataset.job; draw(); }
  else if (b.dataset.tab) { tab = b.dataset.tab; draw(); }
  else if (b.id === "copy") copy(shown[tab], b);
  else if (b.id === "copySecret") copy(shown.secret, b);
  else if (b.id === "make" && picked && !busy) {
    busy = true; error = ""; draw();
    try { shown = await api("POST", "/walk-in/connect", { job: picked }); await refresh(false); } catch (x) { error = x.message; }
    busy = false; draw();
  } else if (b.id === "off") {
    try { await api("POST", "/walk-in/connect/disconnect"); shown = null; await refresh(false); } catch (x) { error = x.message; }
    draw();
  }
});

async function refresh(redraw = true) {
  const s = await api("GET", "/walk-in/connect");
  jobs = s.jobs; conn = s.connected;
  if (!picked) picked = conn?.job || null;
  if (!conn) shown = null;
  if (redraw) draw();
}

await refresh().catch((x) => { error = x.message; draw(); });
// Follow what the AI does; leave the page alone while the person is in the middle of typing or choosing.
setInterval(() => { if (!document.hidden && !busy) refresh().catch(() => {}); }, 4000);

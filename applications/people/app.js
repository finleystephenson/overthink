// People: who works at Overthought & Co. A visitor can change someone's hours, hire a person, or let someone go. The
// engine (set_staffing) changes the rota and so how fast customers are answered; the desk's colleagues react in Kettle and
// the paper tells it. Pay cannot be changed in this engine, so there is no pay control. Names are escaped.
import { getClient } from "../lib/client.js";
const world = getClient();
const main = document.getElementById("main");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ROLES = [["support_agent", "Customer service"], ["warehouse", "Warehouse"], ["buyer", "Buying"], ["marketing", "Marketing"], ["finance", "Finance"]];
let team = [], said = { text: "", bad: false }, armed = null, armTimer = null;

async function load() {
  const r = await world.call("list_staff", {}, { screen: true });
  team = r.ok ? r.data.team.filter((x) => x.id !== "S-01") : [];
  draw();
}
const initials = (n) => String(n).split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

function draw() {
  main.innerHTML = `<h1>People</h1><p class="sub">${team.length} colleagues</p>
    <p class="said ${said.bad ? "bad" : ""}">${esc(said.text)}</p>
    <ul class="list">${team.map((p) => `<li class="who" data-id="${esc(p.id)}"><span class="av">${esc(initials(p.name))}</span><span><b>${esc(p.name)}</b><small>${esc(p.job)} · ${esc(p.plan_weekly_hours)} hours a week</small></span>
      <span class="acts"><button class="b" data-do="less" type="button">Fewer hours</button><button class="b" data-do="more" type="button">More hours</button><button class="b warn ${armed === p.id ? "armed" : ""}" data-do="go" type="button">${armed === p.id ? "Sure? Let go" : "Let go"}</button></span></li>`).join("")}</ul>
    <form class="hire" id="hire"><h2>Hire someone</h2><select name="role">${ROLES.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("")}</select><input name="name" maxlength="40" placeholder="Name (optional)" autocomplete="off"><input name="hours" type="number" min="4" max="40" value="16" aria-label="Hours a week"><button class="b" type="submit">Hire</button></form>`;
}

async function act(tool, input, ok) {
  const r = await world.call(tool, input);
  said = r.ok ? { text: ok, bad: false } : { text: String(r.error?.message || "That did not work.").slice(0, 200), bad: true };
  armed = null;
  await load();
}

main.addEventListener("click", (e) => {
  const b = e.target.closest("[data-do]");
  if (!b) return;
  const p = team.find((x) => x.id === b.closest(".who").dataset.id);
  if (!p) return;
  if (b.dataset.do === "go") {
    // Letting someone go asks twice, in the page (no pop-up).
    if (armed !== p.id) { armed = p.id; clearTimeout(armTimer); armTimer = setTimeout(() => { armed = null; draw(); }, 4000); return draw(); }
    clearTimeout(armTimer);
    return act("set_staffing", { action: "remove", staff_id: p.id, reason: "Let go in People" }, `${p.name} has left the company.`);
  }
  const h = Math.max(4, Math.min(48, Number(p.plan_weekly_hours) + (b.dataset.do === "more" ? 4 : -4)));
  act("set_staffing", { action: "hours", staff_id: p.id, weekly_hours: h, reason: "Changed in People" }, `${p.name} now works ${h} hours a week.`);
});
main.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = new FormData(e.target), name = String(f.get("name") || "").trim().slice(0, 40);
  act("set_staffing", { action: "add", role: f.get("role"), weekly_hours: Number(f.get("hours")) || 16, ...(name ? { name } : {}), reason: "Hired in People" }, `${name || "A new colleague"} starts.`);
});
load();

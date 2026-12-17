// "Connect your AI" for a walk-in desk: a visitor points their own AI (Claude, ChatGPT, Cursor, any MCP client) at THEIR
// desk and watches it work in the apps. This file is the logic; http.mjs only mounts the routes (a few commented lines).
//
// It adds no new kind of key. It takes one of the existing ready jobs (jobs.mjs startJob) for the desk, which mints a
// role-limited key that the existing /mcp endpoint already accepts. What this file adds is the safety around that:
//   - Only the desk's owner (the HttpOnly cookie, or the owner token itself) can make, see the state of, or end a connection.
//     A role key cannot (it is not the owner), and /mcp still refuses the cookie.
//   - The secret is the job key: never the owner token, never able to reset, read or touch another desk, a manager key only
//     when the visitor picks a job that is run by the manager role. It is returned once, by the request that makes it.
//     Making a new one ends the old one (re-issue); Disconnect, "Start again" and the desk expiring end it at once.
//   - Making a secret is rate limited per desk. Jobs that need the server to call a web address are not offered, and a
//     "url" in the request is ignored, so a connected AI cannot make the server call anything outside.
//   - What the page is told about the AI's work is tool names turned into plain words, never the AI's own text.
import { JOBS, startJob, stopJob, jobsTaken, connectionFor } from "./jobs.mjs";
import { titleOf, annotationsFor } from "./mcp.mjs";

/** The desktop app a tool's work shows up in (for the "Your AI" card and mark). Anything not listed has no app. */
const APP_OF = [[/email|draft/, "letterbox"], [/chat_message|direct_message|read_channel/, "kettle"], [/social|review/, "mutter"],
  [/refund|goodwill|case|return|repair|booking|order/, "front-desk"], [/price|product/, "till"], [/stock|purchase|supplier/, "stockroom"],
  [/campaign|marketing|newsletter/, "megaphone"], [/ledger|books|invoice|payment|cash/, "tally"]];
const appFor = (tool) => APP_OF.find(([re]) => re.test(tool))?.[1] ?? null;

/** The visitor's words for each job the walk-in offers (the ones that need no web address of their own). */
const LABELS = {
  "customer-email": ["Answer customers", "Reads and answers the emails and chats that arrive."],
  "email-marketing": ["Run marketing", "Writes and sends the newsletters and offers."],
  social: ["Run the social accounts", "Posts and replies on Mutter and Squint."],
  stock: ["Keep the shelves stocked", "Watches stock and orders from suppliers."],
  "supplier-mail": ["Deal with suppliers", "Answers supplier mail and chases deliveries."],
  pricing: ["Set prices", "Decides prices and which products to keep."],
  money: ["Keep the books", "Watches cash and chases what is owed."],
  prospects: ["Find new business customers", "Writes to local businesses that might buy in bulk."],
  manager: ["Run the whole business", "Acts as the manager: prices, stock, marketing, the team."],
};
export const OFFERED = JOBS.filter((j) => LABELS[j.id] && !j.needs_url).map((j) => ({ id: j.id, name: LABELS[j.id][0], plain: LABELS[j.id][1], role: j.role }));

const fail = (code, message, status) => { throw Object.assign(new Error(message), { code, status }); };
const when = (iso) => iso || null;

/**
 * @param {object} o
 * @param {object} o.store The SandboxStore.
 * @param {object} o.walkIn From createWalkIn; its restart() is wrapped so "Start again" ends the connection.
 * @param {number=} o.issuesPerWindow Secrets one desk may make per window (default 6 per 10 minutes).
 */
export function createConnect({ store, walkIn, issuesPerWindow = 6, windowMs = 600000, clock = () => Date.now() }) {
  const active = (sb) => Object.values(sb.jobs || {}).find((t) => t.connect && !t.stopped_at) || null;

  /** Ends the desk's connection: the key stops working at once. */
  function disconnect(sb) {
    const t = active(sb);
    if (t) stopJob(store, sb, t.job);
    return !!t;
  }

  // "Start again" returns the desk to its first day: the connection ends too (the world it worked in is gone).
  const restart = walkIn.restart;
  walkIn.restart = (sb) => { restart(sb); disconnect(sb); };

  /** Setup text for each common client. Only the claude_code forms are checked against the client's own docs (see the progress note). */
  function setups(base, token) {
    const c = connectionFor(base, token);
    const url = `${base}/mcp`;
    return {
      secret: token, url, url_with_key: c.mcp_url,
      claude_code: c.claude_code,
      claude_code_json: JSON.stringify(c.mcp_json, null, 2),
      claude_desktop: JSON.stringify(c.claude_desktop, null, 2),
      chatgpt: c.mcp_url,
      cursor: JSON.stringify({ mcpServers: { overthought: { url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2),
      generic: `Server address: ${url}\nHeader: Authorization: Bearer ${token}\n\nIf your client only takes an address: ${c.mcp_url}`,
    };
  }

  /**
   * The store as a connected AI's MCP server sees it. In a walk-in desk, what the AI does has the same consequences as
   * what the visitor does (customers answer, the books move, tomorrow's paper carries it), so each tool result is passed
   * to walkIn.afterTool, exactly as the web API route does. Any other sandbox gets the store itself.
   */
  function storeFor(sb) {
    if (!sb.walkIn) return store;
    return new Proxy(store, { get(t, k) {
      if (k === "call") return (...a) => { const r = t.call(...a); walkIn.afterTool(a[0], { tool: a[3], input: a[4], result: r, by: "ai" }); return r; };
      const v = t[k];
      return typeof v === "function" ? v.bind(t) : v;
    } });
  }

  /** What the connection has done lately, in words from tool names only (never the AI's own text). */
  function recent(sb, t) {
    const ids = new Set(t.token_ids);
    return sb.trace.filter((e) => e.kind === "tool" && ids.has(e.actor?.token) && e.actor?.session !== "screen" && !/^(get_started|whats_waiting)$/.test(e.tool))
      .slice(-8).reverse().map((e) => ({ at: e.at, what: titleOf(e.tool), ok: e.ok === true, app: appFor(e.tool), change: !annotationsFor(e.tool).readOnlyHint }));
  }

  function status(sb) {
    const t = active(sb);
    const out = { jobs: OFFERED, connected: null };
    if (!t) return out;
    const j = jobsTaken(sb).find((x) => x.id === t.job);
    out.connected = { job: t.job, name: LABELS[t.job]?.[0] ?? t.job, since: when(t.started_at), calls: j.calls, last_action_at: j.last_action_at, summary: j.summary, recent: recent(sb, t) };
    return out;
  }

  /**
   * @param {{auth: function(object): {sandbox: object, principal: object}, readJson: function(object): Promise<object>,
   *   baseOf: function(object): string, closeMcp: function(string): void}} h helpers from http.mjs
   */
  function routes({ auth, readJson, baseOf, closeMcp }) {
    // Only the owner of a walk-in desk. A role key (what a connected AI holds) gets a plain "not found".
    const mine = (req) => {
      const a = auth(req);
      if (!a.sandbox.walkIn || !a.principal.owner) fail("not_found", "Nothing to connect here.");
      return a;
    };
    return [
      ["GET", /^\/walk-in\/connect$/, (req) => [200, { ok: true, data: status(mine(req).sandbox) }]],
      ["POST", /^\/walk-in\/connect$/, async (req) => {
        const { sandbox } = mine(req);
        const b = await readJson(req);
        const job = OFFERED.find((j) => j.id === b.job);
        if (!job) fail("invalid_input", `"job" must be one of: ${OFFERED.map((j) => j.id).join(", ")}.`);
        const now = clock();
        const c = (sandbox.connect ||= { issued: [] });
        c.issued = c.issued.filter((t) => now - t < windowMs);
        if (c.issued.length >= issuesPerWindow) fail("rate_limited", "That is a lot of new secrets. Wait a few minutes, or keep using the one you have.", 429);
        c.issued.push(now);
        // Re-issue: the old secret stops working before the new one exists. `url` and `can_move_time` from the request are
        // never passed on (no web address for the server to call; moving time stays with roles that always may).
        if (disconnect(sandbox)) closeMcp(sandbox.id);
        const { token } = startJob(store, sandbox, job.id, { can_move_time: false });
        sandbox.jobs[job.id].connect = true;
        store.save(sandbox);
        return [201, { ok: true, data: { ...setups(baseOf(req), token), job: job.id, name: job.name, note: "Shown once. Making a new one stops this one." } }];
      }],
      ["POST", /^\/walk-in\/connect\/disconnect$/, (req) => {
        const { sandbox } = mine(req);
        const was = disconnect(sandbox);
        closeMcp(sandbox.id);
        return [200, { ok: true, data: { disconnected: was } }];
      }],
    ];
  }

  return { routes, status, disconnect, storeFor };
}

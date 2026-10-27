// Minimal PostgREST look-alike (tables: trees, custom_refs) to exercise the Supabase adapter without a real project.
import http from "node:http";
const events = []; const trees = new Map(); const refs = new Map(); const persons = new Map(); let rels = []; const consents = []; const accounts = new Map(); const stories = new Map(); const aiCalls = []; const feedback = []; const notices = new Map(); const sugg = []; const sessions = new Map(); const codes = new Map();
const srv = http.createServer(async (req, res) => {
  const u = new URL(req.url, "http://x");
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
  const send = (code, data) => { res.writeHead(code, { "content-type": "application/json" }); res.end(data === undefined ? "" : JSON.stringify(data)); };
  if (u.pathname === "/__dump") return send(200, { persons: [...persons.values()], rels, consents, trees: trees.size, accounts: [...accounts.values()], sessions: sessions.size });
  if (req.headers.apikey !== "test-key" || req.headers.authorization !== "Bearer test-key") return send(401, { message: "bad key" });
  const eq = (k) => u.searchParams.get(k)?.replace(/^eq\./, "");
  if (u.pathname === "/rest/v1/trees") {
    if (req.method === "POST") { if (trees.has(body.id)) return send(409, {}); trees.set(body.id, body); return send(201); }
    if (req.method === "GET" && u.searchParams.get("members")?.startsWith("cs.")) {
      const want = JSON.parse(u.searchParams.get("members").slice(3))[0];
      return send(200, [...trees.values()].filter((t) => t.members.some((m) => Object.entries(want).every(([k, v]) => m[k] === v))));
    }
    if (req.method === "GET" && !u.searchParams.get("id")) return send(200, [...trees.values()]);
    if (req.method === "GET") { const r = trees.get(eq("id")); return send(200, r ? [r] : []); }
    if (req.method === "PATCH") { const r = trees.get(eq("id")); if (!r || (eq("rev") !== undefined && String(r.rev) !== eq("rev"))) return send(200, []); const n = { ...r, ...body }; trees.set(r.id, n); return send(200, [n]); }
  }
  if (u.pathname === "/rest/v1/trees" && req.method === "DELETE") { const r = trees.get(eq("id")); if (!r) return send(200, []); trees.delete(r.id); for (const [k, v] of persons) if (v.tree_id === r.id) persons.delete(k); rels = rels.filter((x) => x.tree_id !== r.id); return send(200, [r]); }
  if (u.pathname === "/rest/v1/persons" && req.method === "GET" && u.searchParams.get("is_me")) {
    const like = (v, pat) => !!pat && new RegExp("^" + pat.replace(/^ilike\./, "").replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$", "i").test(v ?? "");
    return send(200, [...persons.values()].filter((p) => p.is_me && like(p.gotra, u.searchParams.get("gotra")) && like(p.mool, u.searchParams.get("mool"))).map((p) => ({ tree_id: p.tree_id })));
  }
  if (u.pathname === "/rest/v1/persons") {
    if (!trees.has(body?.[0]?.tree_id ?? eq("tree_id"))) return send(409, { message: "fk" });
    if (req.method === "POST") { for (const r of body) persons.set(r.tree_id + "/" + r.person_id, r); return send(201); }
    if (req.method === "DELETE") { const keep = (u.searchParams.get("person_id") ?? "").replace(/^not\.in\.\(|\)$/g, "").split(",").filter(Boolean).map((x) => x.replace(/"/g, "")); for (const [k, v] of persons) if (v.tree_id === eq("tree_id") && !keep.includes(v.person_id)) persons.delete(k); return send(204); }
  }
  if (u.pathname === "/rest/v1/relations") {
    if (req.method === "POST") { rels.push(...body); return send(201); }
    if (req.method === "DELETE") { rels = rels.filter((x) => x.tree_id !== eq("tree_id")); return send(204); }
  }
  if (u.pathname === "/rest/v1/accounts") {
    if (req.method === "POST") { if (accounts.has(body.id) || [...accounts.values()].some((a) => a.email === body.email)) return send(409, {}); accounts.set(body.id, body); return send(201); }
    if (req.method === "GET" && u.searchParams.has("profile->reminders->>birthdays")) return send(200, [...accounts.values()].filter((a) => String(a.profile?.reminders?.birthdays) === eq("profile->reminders->>birthdays")));
    if (req.method === "GET") return send(200, [...accounts.values()].filter((a) => (eq("id") ? a.id === eq("id") : a.email === eq("email"))));
    if (req.method === "PATCH") { const a = accounts.get(eq("id")); if (!a) return send(200, []); const n = { ...a, ...body }; accounts.set(a.id, n); return send(200, [n]); }
    if (req.method === "DELETE") { accounts.delete(eq("id")); return send(204); }
  }
  if (u.pathname === "/rest/v1/login_codes") {
    if (req.method === "POST") { codes.set(body.email, body); return send(201); }
    if (req.method === "GET") { const r = codes.get(eq("email")); return send(200, r ? [r] : []); }
    if (req.method === "PATCH") { const r = codes.get(eq("email")); if (r) codes.set(r.email, { ...r, ...body }); return send(204); }
    if (req.method === "DELETE") { codes.delete(eq("email")); return send(204); }
  }
  if (u.pathname === "/rest/v1/sessions") {
    if (req.method === "POST") { sessions.set(body.token_hash, body); return send(201); }
    if (req.method === "GET") { const r = sessions.get(eq("token_hash")); return send(200, r ? [r] : []); }
    if (req.method === "DELETE") { if (eq("token_hash")) sessions.delete(eq("token_hash")); else for (const [k, v] of sessions) if (v.account_id === eq("account_id")) sessions.delete(k); return send(204); }
  }
  if (u.pathname === "/rest/v1/stories") {
    if (req.method === "POST") { stories.set(body.id, { created_at: new Date().toISOString(), ...body }); return send(201); }
    const mine = () => [...stories.values()].filter((x) => x.tree_id === eq("tree_id") && (!eq("person_id") || x.person_id === eq("person_id")) && (!eq("id") || x.id === eq("id")));
    if (req.method === "GET") return send(200, mine().sort((a, b) => a.created_at.localeCompare(b.created_at)));
    if (req.method === "PATCH") { const r = mine(); for (const x of r) Object.assign(x, body); return send(200, r); }
    if (req.method === "DELETE") { const r = mine(); for (const x of r) stories.delete(x.id); return send(200, r); }
  }
  if (u.pathname === "/rest/v1/ai_calls") {
    if (req.method === "POST") { for (const r of body) aiCalls.push({ id: aiCalls.length + 1, ...r }); return send(201); }
    const since = (u.searchParams.get("at") ?? "").replace(/^gte\./, ""); const off = +(u.searchParams.get("offset") ?? 0); const lim = Math.min(+(u.searchParams.get("limit") ?? 1000), 1000);
    return send(200, aiCalls.filter((e) => !since || e.at >= since).slice(off, off + lim));
  }
  if (u.pathname === "/rest/v1/chat_feedback") {
    if (req.method === "POST") { feedback.push({ id: feedback.length + 1, at: new Date().toISOString(), ...body }); return send(201); }
    if (req.method === "DELETE") { const id = +(u.searchParams.get("id") ?? "").replace(/^eq\./, ""); const i = feedback.findIndex((x) => x.id === id); if (i >= 0) feedback.splice(i, 1); return send(204); }
    return send(200, [...feedback].reverse());
  }
  if (u.pathname === "/rest/v1/person_notices") {
    const key = (r) => r.tree_id + "|" + r.person_id;
    if (req.method === "POST") { notices.set(key(body), { ...(notices.get(key(body)) ?? {}), ...body }); return send(201); }
    const strip = (v) => v?.replace(/^eq\./, "");
    let rows = [...notices.values()];
    if (eq("tree_id")) rows = rows.filter((r) => r.tree_id === eq("tree_id"));
    if (eq("person_id")) rows = rows.filter((r) => r.person_id === eq("person_id"));
    if (eq("secret_hash")) rows = rows.filter((r) => r.secret_hash === eq("secret_hash"));
    if (u.searchParams.get("sent_at")) { const b = u.searchParams.get("sent_at").replace(/^lt\./, ""); rows = rows.filter((r) => r.sent_at && r.sent_at < b && !r.responded_at && !r.reminded_at); }
    void strip;
    if (req.method === "PATCH") { for (const r of rows) Object.assign(r, body); return send(204); }
    return send(200, rows);
  }
  if (u.pathname === "/rest/v1/suggestions") {
    if (req.method === "POST") { sugg.push(body); return send(201); }
    if (req.method === "DELETE") { for (let i = sugg.length - 1; i >= 0; i--) if (sugg[i].tree_id === eq("tree_id") && sugg[i].person_id === eq("person_id")) sugg.splice(i, 1); return send(204); }
    return send(200, sugg.filter((x) => x.tree_id === eq("tree_id")));
  }
  if (u.pathname === "/rest/v1/consents" && req.method === "POST") { consents.push(body); return send(201); }
  if (u.pathname === "/rest/v1/custom_refs") {
    if (req.method === "POST") { const merge = /merge-duplicates/.test(req.headers.prefer ?? ""); for (const r of body) { const k = r.kind + ":" + r.key; if (merge || !refs.has(k)) refs.set(k, { status: "new", ...r }); } return send(201); }
    if (req.method === "GET") return send(200, [...refs.values()].filter((r) => !/status=neq\.rejected/.test(u.search) || r.status !== "rejected"));
  }
  if (u.pathname === "/rest/v1/events") {
    if (req.method === "POST") { events.push({ id: events.length + 1, name: body.name, at: new Date().toISOString() }); return send(201); }
    const since = (u.searchParams.get("at") ?? "").replace(/^gte\./, ""); const off = +(u.searchParams.get("offset") ?? 0); const lim = Math.min(+(u.searchParams.get("limit") ?? 1000), 1000);
    return send(200, events.filter((e) => !since || e.at >= since).slice(off, off + lim).map((e) => ({ name: e.name })));
  }
  send(404, { message: "nope" });
});
srv.listen(3999, () => console.log("mock postgrest on 3999"));

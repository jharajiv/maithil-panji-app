/** The Supabase adapter's newest calls against the fake PostgREST: node scripts/_mockpg.mjs &  then  SUPABASE_URL=http://localhost:3999 SUPABASE_SERVICE_ROLE_KEY=test-key npx tsx scripts/_supabase_store.test.ts */
import assert from "node:assert/strict";
import { applyOps, emptyFamily } from "../src/lib/family";
import { getStore, newAccountId, newTreeId, treeMeta } from "../src/lib/store";

(async () => {
  const s = getStore()!; assert.equal(s.kind, "supabase");
  const acc = { id: newAccountId(), email: `x${Date.now()}@example.com`, name: "X", created_at: new Date().toISOString() };
  await s.createAccount(acc);
  const u = await s.updateAccount(acc.id, { name: "Y", profile: { pravar: "P", current_city: "Delhi" } });
  assert.equal(u?.name, "Y"); assert.equal((await s.getAccount(acc.id))?.profile?.pravar, "P");
  assert.equal(await s.updateAccount("missing", { name: "Z" }), null);
  // birthday reminders: only accounts that switched them on are listed
  assert.ok(!(await s.listReminderAccounts()).some((a) => a.id === acc.id));
  await s.updateAccount(acc.id, { profile: { pravar: "P", reminders: { birthdays: true, lead: "day" }, _sent: ["k"] } });
  const on = (await s.listReminderAccounts()).find((a) => a.id === acc.id);
  assert.equal(on?.profile?.reminders?.lead, "day"); assert.deepEqual(on?.profile?._sent, ["k"]);
  await s.updateAccount(acc.id, { profile: { pravar: "P", reminders: { birthdays: false, lead: "day" } } });
  assert.ok(!(await s.listReminderAccounts()).some((a) => a.id === acc.id));

  const fam = applyOps(emptyFamily(), [{ op: "add_person", name_roman: "Rohan Jha", gender: "male", gotra: { roman: "Shandilya" }, mool: { roman: "Sarisab" } }]).family;
  const id = newTreeId();
  await s.createTree({ id, family: fam, rev: 1, members: [], updated_at: new Date().toISOString(), ...treeMeta(fam) });
  await s.syncPeople(id, fam);
  assert.deepEqual(await s.findTreesBySameStock({ roman: "shandilya" }, { roman: "Sarisab" }), [id]);
  assert.deepEqual(await s.findTreesBySameStock({ roman: "Shandilya" }, { roman: "Pandaul" }), []);
  assert.ok((await s.listAllTrees()).some((t) => t.id === id));
  // usage counts: more than one page (the database hands out at most 1000 rows at a time)
  for (let i = 0; i < 1005; i++) await s.addEvent("tree_started");
  await s.addEvent("tree_saved");
  const counts = await s.countEvents(new Date(Date.now() - 86_400_000).toISOString());
  assert.equal(counts.tree_started, 1005); assert.equal(counts.tree_saved, 1);
  assert.deepEqual(await s.countEvents(new Date(Date.now() + 86_400_000).toISOString()), {});
  // the AI token log: written in one batch, read back by date, more than one page
  const row = { model: "claude-sonnet-4-5", kind: "interview", input: 100, cache_write: 0, cache_read: 900, output: 50 };
  await s.addAiCalls(Array.from({ length: 12 }, () => row));
  for (let i = 0; i < 99; i++) await s.addAiCalls(Array.from({ length: 12 }, () => ({ ...row, model: "claude-haiku-4-5" })));
  const calls = await s.listAiCalls(new Date(Date.now() - 86_400_000).toISOString());
  assert.equal(calls.length, 12 + 99 * 12); assert.equal(calls.filter((c) => c.model === "claude-sonnet-4-5").length, 12);
  assert.equal(calls[0]!.cache_read, 900); assert.ok(!Number.isNaN(Date.parse(calls[0]!.at)));
  assert.deepEqual(await s.listAiCalls(new Date(Date.now() + 86_400_000).toISOString()), []);
  // chat feedback: stored, newest first, deletable
  await s.addFeedback({ lang: "en", goal: "father", user_text: "first", bot_text: "A?", note: undefined });
  await s.addFeedback({ lang: "hi", goal: undefined, user_text: "second", bot_text: "B?", note: "n" });
  const fb = await s.listFeedback(40);
  assert.deepEqual(fb.map((f) => f.user_text), ["second", "first"]); assert.equal(fb[0]!.note, "n"); assert.ok(fb[0]!.id > fb[1]!.id && !Number.isNaN(Date.parse(fb[0]!.at)));
  await s.deleteFeedback(fb[0]!.id);
  assert.deepEqual((await s.listFeedback(40)).map((f) => f.user_text), ["first"]);
  // notices to living relatives: stored without any personal detail, replaced when the creator makes a new link, found by the link's hash
  const n0 = { id: "n1", tree_id: "t-notice", person_id: "p4", secret_hash: "h1", by_name: "Rohan", created_at: new Date().toISOString(), sent_at: new Date(Date.now() - 9 * 86_400_000).toISOString() };
  await s.putNotice(n0);
  assert.equal((await s.getNotice("t-notice", "p4"))?.secret_hash, "h1"); assert.equal((await s.getNoticeByHash("t-notice", "h1"))?.person_id, "p4");
  assert.equal(await s.getNoticeByHash("t-notice", "nope"), null);
  assert.equal((await s.listDueNotices(new Date(Date.now() - 7 * 86_400_000).toISOString())).length, 1, "told 9 days ago, no answer, not reminded");
  await s.patchNotice("t-notice", "p4", { reminded_at: new Date().toISOString() });
  assert.equal((await s.listDueNotices(new Date(Date.now() - 7 * 86_400_000).toISOString())).length, 0, "reminded once only");
  await s.putNotice({ ...n0, secret_hash: "h2", sent_at: undefined, reminded_at: undefined });
  assert.equal(await s.getNoticeByHash("t-notice", "h1"), null, "the old link stops working"); assert.equal((await s.listNotices("t-notice")).length, 1);
  await s.patchNotice("t-notice", "p4", { response: "removed", responded_at: new Date().toISOString() });
  assert.equal((await s.getNotice("t-notice", "p4"))?.response, "removed");
  await s.deleteSuggestionsFor("t-notice", "p4");
  // the database check names the tables the mock does not have (and none that it has)
  const missing = (await s.missingTables()).map((m) => m.table);
  assert.ok(missing.includes("newsletter"), `missing: ${missing}`);
  for (const have of ["trees", "ai_calls", "chat_feedback", "custom_refs", "events", "person_notices"]) assert.ok(!missing.includes(have), `${have} is there`);
  console.log("supabase adapter OK");
})().catch((e) => { console.error(e); process.exit(1); });

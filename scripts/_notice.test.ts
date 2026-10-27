/** Notices to living relatives: removal everywhere, the creator's email, and the one reminder (in-process, file store, no network) */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
process.env.STORE = "file"; process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "notice-"));

(async () => {
  const { getStore } = await import("../src/lib/store");
  const { applyOps, emptyFamily } = await import("../src/lib/family");
  const { removeRelative, runNoticeReminders } = await import("../src/lib/notice-server");
  const store = getStore()!;
  const day = 86_400_000;
  const mk = (extra: Record<string, unknown> = {}) => applyOps(emptyFamily(), [
    { op: "add_person", ref: "me", name_roman: "Rohan Jha", gender: "male", birth: "1980" },
    { op: "add_person", ref: "u", name_roman: "Ramesh Jha", gender: "male", status: "living", birth: "1955", place: "Darbhanga", whatsapp: "+919800000001", ...extra, relation: { type: "child_of", to: "me" } },
    { op: "add_person", ref: "w", name_roman: "Sunita Jha", gender: "female", status: "living", relation: { type: "spouse_of", to: "me" } },
  ]).family;
  const member = (id: string, email: string) => ({ id: "m1", name: "Rohan Jha", role: "owner" as const, email, created_at: new Date().toISOString() });

  // tree A (the person is linked to tree B), tree B holds the link back
  const famA = mk(); const u = famA.persons.find((p) => p.name_roman === "Ramesh Jha")!;
  u.links = [{ tree: "B", person: "p1", at: "2026-01-01" }];
  await store.createTree({ id: "A", family: famA, rev: 1, members: [member("m1", "rohan@example.com")], updated_at: new Date().toISOString() });
  const famB = mk(); famB.persons.find((p) => p.name_roman === "Ramesh Jha")!.links = [{ tree: "A", person: u.id, at: "2026-01-01" }, { tree: "C", person: "p2", at: "2026-01-02" }];
  await store.createTree({ id: "B", family: famB, rev: 1, members: [member("m1", "b@example.com")], updated_at: new Date().toISOString() });
  await store.addStory({ id: "s1", tree_id: "A", person_id: u.id, by_member: "m1", by_name: "Rohan", text: "He taught maths", status: "shown", flags: [], created_at: new Date().toISOString() } as never);
  await store.addSuggestion({ id: "g1", tree_id: "A", person_id: u.id, field: "place", value: "Patna", from_name: "A cousin", created_at: new Date().toISOString(), status: "new" });
  await store.putNotice({ id: "n1", tree_id: "A", person_id: u.id, secret_hash: "h", created_at: new Date().toISOString(), sent_at: new Date(Date.now() - 8 * day).toISOString() });

  // the reminder: sent once, to the creator, with the number waiting; not again
  const mails: { to: string; subject: string; text: string }[] = [];
  const send = async (m: { to: string; subject: string; text: string }) => { mails.push(m); return true; };
  let r = await runNoticeReminders(store, new Date(), send as never);
  assert.deepEqual([r.emails, r.notices], [1, 1]); assert.equal(mails[0]!.to, "rohan@example.com"); assert.match(mails[0]!.subject, /One relative has not seen your message yet/);
  assert.match(mails[0]!.text, /no reply is needed/); assert.match(mails[0]!.text, /only reminder/); assert.ok(!mails[0]!.text.includes("Ramesh"), "no name in the email");
  r = await runNoticeReminders(store, new Date(), send as never); assert.equal(r.emails, 0, "one reminder only"); assert.equal(mails.length, 1);
  // a notice younger than a week, or already answered, is left alone
  await store.putNotice({ id: "n2", tree_id: "A", person_id: famA.persons.find((p) => p.name_roman === "Sunita Jha")!.id, secret_hash: "h2", created_at: new Date().toISOString(), sent_at: new Date(Date.now() - 2 * day).toISOString() });
  assert.equal((await runNoticeReminders(store, new Date(), send as never)).emails, 0);
  await store.putNotice({ id: "n3", tree_id: "A", person_id: "p77", secret_hash: "h3", created_at: new Date().toISOString(), sent_at: new Date(Date.now() - 9 * day).toISOString(), response: "confirmed", responded_at: new Date().toISOString() });
  assert.equal((await runNoticeReminders(store, new Date(), send as never)).emails, 0);

  // removal
  const out = await removeRelative(store, "A", u.id, send as never);
  assert.deepEqual(out, { ok: true, number: 1 });
  const a = (await store.getTree("A"))!; const card = a.family.persons.find((p) => p.id === u.id)!;
  assert.equal(card.name_roman, "Private person 1"); assert.ok(card.private && !card.whatsapp && !card.place && !card.links);
  assert.equal(a.rev, 2, "the tree changed once");
  assert.equal(a.family.rels.length, famA.rels.length, "structure kept");
  assert.equal((await store.listStories("A", { person: u.id })).length, 0, "the stories about the person are gone");
  assert.equal((await store.listSuggestions("A")).length, 0, "and the suggested corrections");
  const b = (await store.getTree("B"))!; assert.deepEqual(b.family.persons.find((p) => p.name_roman === "Ramesh Jha")!.links, [{ tree: "C", person: "p2", at: "2026-01-02" }], "the other tree forgets only the link to this person");
  assert.match(JSON.stringify(a.members[0]!.activity), /Private person 1/); assert.ok(!JSON.stringify(a.members).includes("Ramesh"), "the creator's note does not name the person");
  const mail = mails[mails.length - 1]!; assert.equal(mail.to, "rohan@example.com"); assert.match(mail.subject, /asked to be shown as Private/); assert.match(mail.text, /Private person 1/); assert.ok(!mail.text.includes("Ramesh"));
  // doing it twice is harmless
  assert.deepEqual(await removeRelative(store, "A", u.id, send as never), { ok: true }); assert.equal((await store.getTree("A"))!.rev, 2);
  assert.deepEqual(await removeRelative(store, "A", "p999", send as never), { ok: false });
  // a removed person is not reminded
  await store.putNotice({ id: "n1", tree_id: "A", person_id: u.id, secret_hash: "h", created_at: new Date().toISOString(), sent_at: new Date(Date.now() - 20 * day).toISOString() });
  const before = mails.length; assert.equal((await runNoticeReminders(store, new Date(), send as never)).emails, 0); assert.equal(mails.length, before);
  console.log("notice ok");
})().catch((e) => { console.error(e); process.exit(1); });

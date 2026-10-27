/** The server side of "Tell your relative": removing a person's details everywhere, telling the creator, and the one reminder. */
import { mutateTree, noteTo } from "./connect-server";
import { logEvent } from "./events";
import { sendMail, type Mail } from "./mail";
import { makePrivate, isPrivate } from "./private";
import { removedMail, reminderMail, REMIND_AFTER_DAYS, tellable } from "./notice";
import type { Member, Store, TreeRow } from "./store";

const ownerOf = (row: TreeRow): Member | undefined => row.members.find((m) => m.role === "owner");
async function ownerEmail(store: Store, row: TreeRow): Promise<string | undefined> {
  const o = ownerOf(row);
  if (!o) return undefined;
  return o.email ?? (o.account_id ? (await store.getAccount(o.account_id))?.email : undefined);
}

/**
 * The relative asked to be removed. The card becomes "Private person N" (see private.ts); stories, photos and suggested corrections about
 * the person go; links to the person from other trees go; the creator is told (in the app and by email) without the person's name.
 */
export async function removeRelative(store: Store, treeId: string, personId: string, send: (m: Mail) => Promise<boolean> = sendMail): Promise<{ ok: boolean; number?: number }> {
  let number = 0, links: NonNullable<TreeRow["family"]["persons"][number]["links"]> = [], already = false;
  const saved = await mutateTree(store, treeId, (row) => {
    const p = row.family.persons.find((x) => x.id === personId);
    if (!p) return null;
    if (isPrivate(p)) { already = true; return null; }
    const r = makePrivate(row.family, personId);
    if (!r.ok) return null;
    number = r.number; links = r.links;
    return { family: r.family, members: noteTo(row.members, `A relative you told asked to be shown as “Private person ${r.number}”. Their card stays in the tree with nothing on it.`, "PAAG") };
  });
  if (already) return { ok: true };
  if (!saved || !number) return { ok: false };
  for (const s of await store.listStories(treeId, { person: personId }).catch(() => [])) await store.deleteStory(treeId, s.id).catch(() => {});
  await store.deleteSuggestionsFor(treeId, personId).catch(() => {});
  // the same person linked from another family's tree: that tree forgets the link
  for (const l of links) {
    await mutateTree(store, l.tree, (row) => {
      let hit = false;
      const persons = row.family.persons.map((x) => { const keep = (x.links ?? []).filter((k) => !(k.tree === treeId && k.person === personId)); if (keep.length === (x.links ?? []).length) return x; hit = true; const { links: _l, ...rest } = x; void _l; return keep.length ? { ...rest, links: keep } : rest; });
      return hit ? { family: { ...row.family, persons } } : null;
    }).catch(() => null);
  }
  const to = await ownerEmail(store, saved);
  if (to) await send(removedMail(to, ownerOf(saved)?.name ?? "", number)).catch(() => false);
  return { ok: true, number };
}

export interface ReminderResult { notices: number; trees: number; emails: number; failed: number }

/** the daily job: a notice that is a week old, with no answer, makes one reminder to the creator (one email per tree, however many relatives wait) */
export async function runNoticeReminders(store: Store, now = new Date(), send: (m: Mail) => Promise<boolean> = sendMail): Promise<ReminderResult> {
  const res: ReminderResult = { notices: 0, trees: 0, emails: 0, failed: 0 };
  const due = await store.listDueNotices(new Date(now.getTime() - REMIND_AFTER_DAYS * 86_400_000).toISOString());
  const byTree = new Map<string, typeof due>();
  for (const n of due) byTree.set(n.tree_id, [...(byTree.get(n.tree_id) ?? []), n]);
  for (const [treeId, list] of byTree) {
    res.trees++;
    try {
      const row = await store.getTree(treeId);
      const live = row ? list.filter((n) => { const p = row.family.persons.find((x) => x.id === n.person_id); return !!p && tellable(p); }) : [];
      // notices of people who are gone or private need no reminder: close them quietly
      for (const n of list) if (!live.includes(n)) await store.patchNotice(treeId, n.person_id, { reminded_at: now.toISOString() });
      if (!row || !live.length) continue;
      const to = await ownerEmail(store, row);
      const ok = !!to && (await send(reminderMail(to, ownerOf(row)?.name ?? "", live.length)));
      if (ok) {
        res.emails++; res.notices += live.length;
        for (const n of live) { await store.patchNotice(treeId, n.person_id, { reminded_at: now.toISOString() }); logEvent("notice_reminded"); }
      } else res.failed++;
    } catch (e) { res.failed++; console.error("notice reminder failed for one tree", (e as Error).message); }
  }
  return res;
}

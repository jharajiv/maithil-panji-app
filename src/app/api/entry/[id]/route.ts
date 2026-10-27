import { NextResponse } from "next/server";
import { inviteHash } from "@/lib/auth";
import { mutateTree } from "@/lib/connect-server";
import { logEvent } from "@/lib/events";
import { applyEdit, cleanEdit, entryView } from "@/lib/notice";
import { removeRelative } from "@/lib/notice-server";
import { isPrivate } from "@/lib/private";
import { clientIp, limited } from "@/lib/ratelimit";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
type Ctx = { params: Promise<{ id: string }> };
const gone = () => NextResponse.json({ error: "This link is not valid any more. If you would like to see or change what is recorded about you, please ask the person who sent it to send a new one." }, { status: 404 });

/** The page a living relative opens from the personal link: what is recorded about them, and what they chose so far. No sign-in: the secret in the link is the proof. */
async function find(req: Request, id: string, secret: unknown) {
  const store = getStore();
  if (!store) return null;
  if (typeof secret !== "string" || secret.length < 10 || secret.length > 80) return null;
  const notice = await store.getNoticeByHash(id, inviteHash(secret));
  const row = notice && (await store.getTree(id));
  const person = row?.family.persons.find((p) => p.id === notice?.person_id);
  return notice && row && person ? { store, notice, row, person } : null;
}

export async function GET(req: Request, { params }: Ctx) {
  if (limited("entry-get", clientIp(req), 60, 60 * 60_000)) return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
  const { id } = await params;
  const f = await find(req, id, new URL(req.url).searchParams.get("n"));
  if (!f) return gone();
  const by = f.notice.by_name ?? f.row.members.find((m) => m.role === "owner")?.name ?? "";
  const byFemale = f.row.family.persons.find((p) => p.is_me)?.gender === "female"; // only so the Hindi verbs agree (रहा / रही)
  if (!f.notice.opened_at) { await f.store.patchNotice(id, f.notice.person_id, { opened_at: new Date().toISOString() }); logEvent("notice_opened"); }
  if (isPrivate(f.person)) return NextResponse.json({ by, by_female: byFemale, removed: true, number: f.person.name_roman });
  return NextResponse.json({ by, by_female: byFemale, person: entryView(f.person), response: f.notice.response ?? null, responded_at: f.notice.responded_at ?? null, people: f.row.family.persons.filter((p) => !p.placeholder).length });
}

/** POST { n, action: "confirm" | "update" | "remove", edit? } */
export async function POST(req: Request, { params }: Ctx) {
  if (limited("entry-post", clientIp(req), 30, 60 * 60_000)) return NextResponse.json({ error: "Too many requests. Please try again later." }, { status: 429 });
  const { id } = await params;
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request" }, { status: 400 }); }
  const f = await find(req, id, body.n);
  if (!f) return gone();
  const { store, notice, person } = f;
  const now = new Date().toISOString();
  if (isPrivate(person)) return NextResponse.json({ removed: true });

  if (body.action === "confirm") {
    await store.patchNotice(id, notice.person_id, { response: "confirmed", responded_at: now });
    logEvent("notice_confirmed");
    return NextResponse.json({ ok: true, response: "confirmed" });
  }
  if (body.action === "update") {
    const edit = cleanEdit(body.edit);
    if ("error" in edit) return NextResponse.json({ error: edit.error }, { status: 400 });
    const saved = await mutateTree(store, id, (row) => { const r = applyEdit(row.family, notice.person_id, edit); return r.changed ? { family: r.family } : null; });
    if (!saved) return NextResponse.json({ error: "Please try again." }, { status: 409 });
    await store.patchNotice(id, notice.person_id, { response: "updated", responded_at: now });
    logEvent("notice_updated");
    const p = saved.family.persons.find((x) => x.id === notice.person_id);
    return NextResponse.json({ ok: true, response: "updated", person: p ? entryView(p) : undefined });
  }
  if (body.action === "remove") {
    const r = await removeRelative(store, id, notice.person_id);
    if (!r.ok) return NextResponse.json({ error: "Please try again." }, { status: 409 });
    await store.patchNotice(id, notice.person_id, { response: "removed", responded_at: now });
    logEvent("notice_removed");
    return NextResponse.json({ ok: true, removed: true });
  }
  return NextResponse.json({ error: "Bad request" }, { status: 400 });
}

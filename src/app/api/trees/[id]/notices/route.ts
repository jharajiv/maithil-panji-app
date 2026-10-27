import { NextResponse } from "next/server";
import { load } from "@/lib/connect-server";
import { newInviteSecret, inviteHash } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { stateOf, tellable } from "@/lib/notice";
import { randomBytes } from "node:crypto";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/**
 * GET [?k=]  → for the owner and helpers: for each living relative in the tree, has a personal link been sent, and what did the relative answer.
 *              { items: [{ person_id, state: none|told|confirmed|updated|removed, sent_at, responded_at }] }
 * POST { person_id, k? } → makes (or renews) that relative's personal link. The link is returned once and only its hash is stored; making a new one
 *              cancels the old one. The person making it sends it from their own WhatsApp; making it counts as "told".
 */
export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const l = await load(req, id, new URL(req.url).searchParams.get("k"), "notice-list", 300);
  if (l instanceof NextResponse) return l;
  const { store, row } = l;
  const notices = new Map((await store.listNotices(id)).map((n) => [n.person_id, n]));
  const items = row.family.persons.filter((p) => tellable(p) || p.private || notices.has(p.id)).map((p) => {
    const n = notices.get(p.id);
    return { person_id: p.id, state: p.private ? "removed" : stateOf(n), sent_at: n?.sent_at, responded_at: n?.responded_at };
  });
  return NextResponse.json({ items });
}

export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* no body */ }
  const l = await load(req, id, typeof body.k === "string" ? body.k : null, "notice-make", 120);
  if (l instanceof NextResponse) return l;
  const { store, row, me } = l;
  const p = row.family.persons.find((x) => x.id === body.person_id);
  if (!p || !tellable(p)) return NextResponse.json({ error: "This person cannot be told: only a named, living relative can." }, { status: 400 });
  const secret = newInviteSecret();
  const now = new Date().toISOString();
  const old = await store.getNotice(id, p.id);
  await store.putNotice({ id: old?.id ?? randomBytes(9).toString("base64url"), tree_id: id, person_id: p.id, secret_hash: inviteHash(secret), by_name: me.name.slice(0, 60), created_at: old?.created_at ?? now, sent_at: now });
  logEvent("notice_sent");
  return NextResponse.json({ path: `/entry/${id}?n=${secret}`, by: me.name });
}

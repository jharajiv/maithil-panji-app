import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";
import { accessFor, currentAccount } from "@/lib/auth";
import { clientIp, limited } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

const access = async (req: Request, row: Parameters<typeof accessFor>[0], token: string | null | undefined) =>
  accessFor(row, await currentAccount(req), token)?.member ?? null;

/**
 * POST /api/trees/[id]/restore
 *
 * Owner-only: moves a soft-deleted tree back out of the 30-day recovery
 * window, making it visible in the normal dashboard list again.
 */
export async function POST(req: Request, { params }: Ctx) {
  const store = getStore();
  if (!store) return NextResponse.json({ error: "Sharing is not set up yet." }, { status: 503 });
  if (limited("tree-restore", clientIp(req), 30, 60 * 60_000)) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const { id } = await params;
  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* no body */ }

  const row = await store.getTree(id);
  const me = row && (await access(req, row, typeof body.k === "string" ? body.k : null));
  if (!row || !me) return NextResponse.json({ error: "This tree was not found." }, { status: 404 });
  if (me.role !== "owner") return NextResponse.json({ error: "Only the owner can restore the tree." }, { status: 403 });
  if (!row.deleted_at) return NextResponse.json({ restored: true, already: true });

  const ok = await store.restoreTree(id);
  if (!ok) return NextResponse.json({ error: "Could not restore the tree." }, { status: 500 });
  return NextResponse.json({ restored: true });
}

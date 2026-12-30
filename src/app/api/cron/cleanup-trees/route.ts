import { NextResponse } from "next/server";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const RECOVERY_DAYS = 30;

/**
 * GET /api/cron/cleanup-trees
 *
 * Called by Vercel Cron daily. Hard-deletes any soft-deleted trees whose
 * recovery window has expired (deleted more than RECOVERY_DAYS ago).
 *
 * Protected by CRON_SECRET: Vercel sends an Authorization: Bearer <CRON_SECRET>
 * header automatically with scheduled requests when the env var is set.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization") || "";
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const store = getStore();
  if (!store) return NextResponse.json({ error: "Store not configured." }, { status: 503 });

  const cutoff = new Date(Date.now() - RECOVERY_DAYS * 24 * 3_600_000).toISOString();
  const purged = await store.purgeDeletedTrees(cutoff);

  return NextResponse.json({ ok: true, purged, cutoff, recovery_days: RECOVERY_DAYS });
}

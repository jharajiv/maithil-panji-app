import { NextResponse } from "next/server";
import { authEnabled, currentAccount } from "@/lib/auth";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** How many days a soft-deleted tree stays recoverable. After this, the daily cron hard-deletes it. */
const RECOVERY_DAYS = 30;

/**
 * GET /api/me/trees/deleted
 *
 * Signed-in person only: the trees they own that are currently in the 30-day
 * recovery window. Used by the dashboard to show a "Recently deleted" section
 * with Restore buttons.
 */
export async function GET(req: Request) {
  const store = getStore();
  if (!store || !authEnabled()) {
    return NextResponse.json({ error: "Sign-in is not switched on yet." }, { status: 503 });
  }
  const account = await currentAccount(req);
  if (!account) return NextResponse.json({ error: "Please sign in." }, { status: 401 });

  const rows = await store.listDeletedTreesFor(account.id);
  const trees = rows
    // only trees the signed-in person actually owns (not shared ones they were invited to)
    .filter((t) => {
      const me = t.members.find((m) => m.account_id === account.id && m.status !== "invited");
      return me?.role === "owner";
    })
    .map((t) => {
      const deletedAt = t.deleted_at ?? new Date().toISOString();
      const deletedMs = new Date(deletedAt).getTime();
      const purgeMs = deletedMs + RECOVERY_DAYS * 24 * 3_600_000;
      const daysLeft = Math.max(0, Math.ceil((purgeMs - Date.now()) / (24 * 3_600_000)));
      return {
        id: t.id,
        title: t.title ?? "Family tree",
        people: t.people_count ?? 0,
        updated_at: t.updated_at,
        deleted_at: deletedAt,
        days_left: daysLeft,
      };
    });

  return NextResponse.json({ trees, recovery_days: RECOVERY_DAYS });
}

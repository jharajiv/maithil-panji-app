import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { isStaging } from "@/lib/env";
import { mailConfigured } from "@/lib/mail";
import { runNoticeReminders } from "@/lib/notice-server";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

/** Vercel Cron calls this once a day (vercel.json) with "Authorization: Bearer <CRON_SECRET>". One reminder to the creator for relatives who have not answered after a week. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  const got = req.headers.get("authorization") ?? "";
  const want = `Bearer ${secret}`;
  if (got.length !== want.length || !timingSafeEqual(Buffer.from(got), Buffer.from(want))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const store = getStore();
  if (!store || !mailConfigured()) return NextResponse.json({ error: "Database or email is not set up" }, { status: 503 });
  const r = await runNoticeReminders(store);
  console.log("relative notice reminders:", JSON.stringify(r), isStaging() ? "(staging: mail only to the allowed list)" : "");
  return NextResponse.json(r, { headers: { "cache-control": "no-store" } });
}

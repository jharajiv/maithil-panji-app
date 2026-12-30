import { NextResponse } from "next/server";
import { currentAccount, isAdmin } from "@/lib/auth";
import { envName, isStaging } from "@/lib/env";
import { googleEnabled, originOf } from "@/lib/google";
import { mailConfigured } from "@/lib/mail";
import { newsletterEnabled } from "@/lib/newsletter";
import { communityUrl } from "@/lib/community";
import { getStore } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const set = (k: string) => !!process.env[k]?.trim();

/** Admin only. Which settings are in place — never their values (only public ones: the address and the sender's domain). */
export async function GET(req: Request) {
  const a = await currentAccount(req);
  if (!isAdmin(a)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const site = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/$/, "") ?? "";
  const from = process.env.EMAIL_FROM?.trim() ?? "";
  const fromDomain = /@([^>\s]+)>?\s*$/.exec(from)?.[1] ?? "";
  const store = getStore();
  const checks = [
    { id: "site", label: "Public address", ok: /^https:\/\//.test(site), detail: site || "NEXT_PUBLIC_SITE_URL is not set (set it to https://paag.org.in)" },
    { id: "contact", label: "Contact email on the Privacy page", ok: set("NEXT_PUBLIC_CONTACT_EMAIL"), detail: set("NEXT_PUBLIC_CONTACT_EMAIL") ? "set" : "NEXT_PUBLIC_CONTACT_EMAIL is not set" },
    { id: "store", label: "Database (saved trees, accounts)", ok: store?.kind === "supabase", detail: store ? (store.kind === "supabase" ? "Supabase" : "local file (development only)") : "SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY are not set" },
    { id: "secret", label: "Signing secret (AUTH_SECRET)", ok: set("AUTH_SECRET"), detail: set("AUTH_SECRET") ? "set" : "AUTH_SECRET is not set (a long random text; needed for safe newsletter links)" },
    { id: "mail", label: "Email sending (Resend)", ok: mailConfigured(), detail: mailConfigured() ? `sender domain: ${fromDomain || "?"}` : "RESEND_API_KEY and EMAIL_FROM are not both set" },
    { id: "google", label: "Sign in with Google", ok: googleEnabled(), detail: googleEnabled() ? "on" : "GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are not set", extra: `Authorised redirect URI to register with Google: ${originOf(req)}/api/auth/google/callback` },
    { id: "newsletter", label: "Newsletter", ok: newsletterEnabled(), detail: newsletterEnabled() ? "on" : "needs the database, email sending and the signing secret" },
    { id: "remind", label: "Birthday reminders (daily job)", ok: set("CRON_SECRET") && mailConfigured() && store?.kind === "supabase", detail: set("CRON_SECRET") ? (mailConfigured() ? "on: runs every morning, about 8 am India time" : "needs email sending") : "CRON_SECRET is not set (a long random text; the daily job does not run without it)" },
    { id: "admin", label: "Admin emails", ok: set("ADMIN_EMAILS"), detail: set("ADMIN_EMAILS") ? "set" : "ADMIN_EMAILS is not set" },
    { id: "places", label: "Village suggestions (Google Places)", ok: set("GOOGLE_PLACES_API_KEY"), detail: set("GOOGLE_PLACES_API_KEY") ? "on" : "off: the free OpenStreetMap service is used" },
    { id: "ai", label: "AI interviewer", ok: set("ANTHROPIC_API_KEY"), detail: set("ANTHROPIC_API_KEY") ? `on: ${process.env.ANTHROPIC_MODEL || "claude-sonnet-5-6"} for the interview, ${process.env.ANTHROPIC_MODEL_LIGHT || "claude-sonnet-5-6"} for reading names. Open /api/chat?test=1 to check both models answer.` : "off: Simple mode is used" },
    { id: "aialert", label: "AI use alert (daily email)", ok: set("ADMIN_EMAILS") && mailConfigured(), detail: set("ADMIN_EMAILS") && mailConfigured() ? `emails the admins at 70% and 100% of ${Number(process.env.AI_DAILY_ALERT) || 300} AI answers a day (change with AI_DAILY_ALERT)` : "needs ADMIN_EMAILS and email sending" },
    { id: "donate", label: "Voluntary contribution (UPI / card link)", ok: set("NEXT_PUBLIC_DONATE_UPI_ID") || set("NEXT_PUBLIC_DONATE_CARD_URL"), detail: set("NEXT_PUBLIC_DONATE_UPI_ID") || set("NEXT_PUBLIC_DONATE_CARD_URL") ? "on" : "off: nothing is asked" },
    { id: "wa", label: "WhatsApp community button", ok: !!communityUrl(), detail: communityUrl() ? "on" : set("NEXT_PUBLIC_WA_COMMUNITY_URL") ? "set, but not a WhatsApp invite link (it must start with https://chat.whatsapp.com/)" : "off" },
  ];
  // a missed SQL section fails quietly: say which one
  if (store?.kind === "supabase") {
    let missing: { table: string; section: number; what: string }[] = [];
    try { missing = await store.missingTables(); } catch { /* could not check */ }
    const sections = [...new Set(missing.map((m) => m.section))].sort((a, b) => a - b);
    checks.push({ id: "schema", label: "Database tables", ok: missing.length === 0, detail: missing.length ? `missing: ${missing.map((m) => `${m.table} (${m.what})`).join(", ")}. In Supabase → SQL editor run section${sections.length > 1 ? "s" : ""} ${sections.join(", ")} of supabase/schema.sql, then refresh.` : "every table and column the app needs is there" });
  }
  if (isStaging()) checks.unshift({ id: "env", label: "This is the STAGING copy", ok: true, detail: `Search engines are told to stay away. Email goes only to: ${process.env.STAGING_MAIL_ALLOW?.trim() || "nobody (STAGING_MAIL_ALLOW is empty)"}`, extra: undefined });
  return NextResponse.json({ env: envName(), checks }, { headers: { "cache-control": "no-store" } });
}

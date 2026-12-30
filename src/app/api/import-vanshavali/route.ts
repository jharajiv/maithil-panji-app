/**
 * POST /api/import-vanshavali
 *
 * Takes a free-form vanshavali text (Hindi, Hinglish or English), parses it with
 * the AI into persons + relationships, applies the result to an optional base
 * family, and returns the new family plus a human-readable preview.
 *
 * Body: { text: string, family?: DFamily }
 * Returns: { ok: true, family, parsed: { persons, relationships, summary, warnings }, applied }
 * Or:     { ok: false, error: string }
 */
import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { sanitizeFamily } from "@/lib/sanitize";
import { clientIp, limited } from "@/lib/ratelimit";
import { importVanshavali } from "@/lib/import-vanshavali";
import { emptyFamily } from "@/lib/family";

export const runtime = "nodejs";
export const maxDuration = 120;      // vanshavalis are long: more time than the chat

const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-6";

/** 200,000 characters is enough for a very large vanshavali. */
const MAX_TEXT = 200_000;

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ ok: false, error: "Import is only available when the AI is switched on." }, { status: 503 });
  }
  if (limited("import", clientIp(req), 10, 60 * 60_000)) {
    return NextResponse.json({ ok: false, error: "Too many imports in the last hour. Please wait a bit." }, { status: 429 });
  }

  let body: Record<string, unknown>;
  try { body = await req.json(); }
  catch { return NextResponse.json({ ok: false, error: "Bad request" }, { status: 400 }); }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return NextResponse.json({ ok: false, error: "Please paste or upload the vanshavali text." }, { status: 400 });
  if (text.length > MAX_TEXT) return NextResponse.json({ ok: false, error: `The text is longer than ${MAX_TEXT.toLocaleString()} characters. Please split it into parts and import one at a time.` }, { status: 413 });

  const base = body.family ? sanitizeFamily(body.family) ?? emptyFamily() : emptyFamily();

  try {
    const client = new Anthropic({ timeout: 100_000, maxRetries: 1 });
    const used = { calls: 0, rows: [] as never[] };
    const result = await importVanshavali({ client, model: MODEL, used }, text, base);
    return NextResponse.json({
      ok: true,
      family: result.family,
      parsed: result.parsed,
      applied: result.applied,
      refToId: result.refToId,
    });
  } catch (e) {
    console.error("vanshavali import failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({
      ok: false,
      error: e instanceof Error ? e.message : "Import failed. Please try again with a shorter passage.",
    }, { status: 500 });
  }
}

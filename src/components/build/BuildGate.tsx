"use client";

/**
 * Gate shown on /build. If the user already has a saved tree session in this
 * browser, they go straight into the existing build experience. Otherwise they
 * see a choice screen:
 *   - "Upload an existing vanshavali" — opens an inline importer, parses with
 *     Claude, writes the resulting family into the session, then loads BuildApp.
 *   - "Build from scratch with chat" — writes an empty session and loads BuildApp.
 *
 * This keeps BuildApp untouched: the gate decides what to render first, not
 * BuildApp itself.
 */
import { useEffect, useState } from "react";
import { BuildApp } from "./BuildApp";
import type { DFamily } from "@/lib/family";
import type { ParsedVanshavali } from "@/lib/import-vanshavali";

const SESSION_KEY = "maithil-panji.session.v1";

type ApiOk = { ok: true; family: DFamily; parsed: ParsedVanshavali; applied: number; refToId?: Record<string, string> };
type ApiErr = { ok: false; error: string };
type ApiResp = ApiOk | ApiErr;

type Screen = "loading" | "choose" | "import" | "build";

export function BuildGate() {
  const [screen, setScreen] = useState<Screen>("loading");

  // on mount, decide: if there's a saved session, go straight to BuildApp
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { family?: { persons?: unknown[] } };
        // treat an empty persons list as "no real session yet"
        if (parsed?.family?.persons && Array.isArray(parsed.family.persons) && parsed.family.persons.length > 0) {
          setScreen("build");
          return;
        }
      }
    } catch { /* corrupt or private mode — fall through to choose */ }
    setScreen("choose");
  }, []);

  if (screen === "loading") {
    return <main className="mx-auto max-w-2xl p-6 text-sm text-muted-foreground">Loading…</main>;
  }
  if (screen === "build") return <BuildApp />;
  if (screen === "import") return <ImportFlow onDone={() => setScreen("build")} onCancel={() => setScreen("choose")} />;
  return <ChooseScreen onImport={() => setScreen("import")} onFresh={() => setScreen("build")} />;
}

/* ───────────────────────── the choice screen ───────────────────────── */

function ChooseScreen({ onImport, onFresh }: { onImport: () => void; onFresh: () => void }) {
  return (
    <main className="mx-auto max-w-3xl p-6 space-y-8">
      <header className="space-y-2 text-center">
        <h1 className="text-3xl font-semibold">Build your family tree</h1>
        <p className="text-muted-foreground">
          Start with an existing vanshavali you already have, or build it step by step with the guided chat.
        </p>
      </header>

      <div className="grid gap-5 md:grid-cols-2">
        <button
          type="button"
          onClick={onImport}
          className="group text-left rounded-2xl border p-6 hover:border-primary hover:shadow-md transition"
        >
          <div className="text-xl font-semibold mb-2">Upload an existing vanshavali</div>
          <p className="text-sm text-muted-foreground mb-4">
            Paste or upload your family&apos;s vanshavali in Hindi, Hinglish or English.
            The AI reads it and builds a draft tree that you can then refine.
          </p>
          <div className="text-sm font-medium text-primary group-hover:underline">Start with upload →</div>
        </button>

        <button
          type="button"
          onClick={onFresh}
          className="group text-left rounded-2xl border p-6 hover:border-primary hover:shadow-md transition"
        >
          <div className="text-xl font-semibold mb-2">Build from scratch with chat</div>
          <p className="text-sm text-muted-foreground mb-4">
            Answer a few guided questions. The chat walks you through your family,
            one person at a time. Good when you don&apos;t have anything written down.
          </p>
          <div className="text-sm font-medium text-primary group-hover:underline">Start the chat →</div>
        </button>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        You can switch to the chat at any time, or come back to upload later.
      </p>
    </main>
  );
}

/* ───────────────────────── the import flow ───────────────────────── */

function ImportFlow({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ApiOk | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selfRef, setSelfRef] = useState<string>("");

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500_000) {
      setError("That file is larger than 500 KB. Please upload a plain text file (.txt) with just the vanshavali.");
      return;
    }
    const buf = await file.text();
    setText(buf.slice(0, 200_000));
    setError(null);
  };

  const onParse = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/import-vanshavali", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data: ApiResp = await res.json();
      if (!data.ok) throw new Error(data.error);
      setResult(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const onAcceptAndContinue = () => {
    if (!result) return;
    try {
      // apply the user's "Who are you?" choice — mark that person as is_me, clear others
      let family = result.family;
      const selfId = selfRef && result.refToId ? result.refToId[selfRef] : undefined;
      if (selfId) {
        family = {
          ...family,
          persons: family.persons.map((p) => (p.id === selfId ? { ...p, is_me: true } : { ...p, is_me: undefined })),
        };
      }
      // Write a minimal Session so BuildApp picks up the imported family.
      // BuildApp fills in messages / goalId / etc. from the family on its next render.
      const session = { family, messages: [], repeats: 0, template: "classic" };
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      onDone();
    } catch {
      setError("Could not save to this browser. Please try again from a non-private window.");
    }
  };

  return (
    <main className="mx-auto max-w-3xl p-6 space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">Upload an existing vanshavali</h1>
        <p className="text-sm text-muted-foreground">
          Paste or upload your vanshavali below. The AI will read Hindi (Devanagari), Hinglish
          and English, pull out every person it can find, and show you the result before anything is saved.
        </p>
      </header>

      {!result && (
        <section className="space-y-3">
          <label className="block text-sm font-medium">Upload a text file (optional)</label>
          <input
            type="file"
            accept=".txt,text/plain"
            onChange={onFile}
            className="block text-sm"
          />

          <label className="block text-sm font-medium pt-4">Or paste the vanshavali here</label>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value.slice(0, 200_000))}
            rows={14}
            placeholder="e.g. राम झा के पुत्र श्याम झा, श्याम झा के पुत्र हरि झा एवं मोहन झा …"
            className="w-full rounded-lg border bg-background p-3 text-[15px] text-foreground"
          />
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{text.length.toLocaleString()} / 200,000 characters</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="rounded-md border px-4 py-2 text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onParse}
                disabled={busy || !text.trim()}
                className="rounded-md bg-primary px-4 py-2 text-primary-foreground font-medium disabled:opacity-50"
              >
                {busy ? "Reading…" : "Parse vanshavali"}
              </button>
            </div>
          </div>
        </section>
      )}

      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          {error}
        </div>
      )}

      {result && (
        <section className="space-y-4 rounded-lg border p-4">
          <h2 className="text-lg font-semibold">What the AI found</h2>
          <p className="text-sm">{result.parsed.summary}</p>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div><strong>{result.parsed.persons.length}</strong> persons</div>
            <div><strong>{result.parsed.relationships.length}</strong> relationships</div>
          </div>

          {result.parsed.warnings && result.parsed.warnings.length > 0 && (
            <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <div className="font-medium mb-1">Noted:</div>
              <ul className="list-disc pl-5 space-y-1">
                {result.parsed.warnings.map((w, i) => <li key={i}>{w}</li>)}
              </ul>
            </div>
          )}

          <div className="rounded-lg border bg-secondary/30 p-3">
            <label htmlFor="self-ref-anon" className="block text-sm font-medium">Who are you in this family?</label>
            <p className="mt-1 text-xs text-muted-foreground">Pick yourself from the people above so the tree knows where you sit. If you are not in the vanshavali, choose the last option and you can add yourself with the chat afterwards.</p>
            <select
              id="self-ref-anon"
              value={selfRef}
              onChange={(e) => setSelfRef(e.target.value)}
              className="mt-2 w-full rounded-md border bg-background p-2 text-sm"
            >
              <option value="">I am not in this tree — I will add myself later</option>
              {result.parsed.persons.map((p) => (
                <option key={p.ref} value={p.ref}>
                  {p.name_dev ? `${p.name_dev} (${p.name_roman})` : p.name_roman}
                  {p.generation ? ` · पीढ़ी ${p.generation}` : ""}
                  {p.birth ? ` · b. ${p.birth}` : ""}
                </option>
              ))}
            </select>
          </div>

          <details className="text-sm">
            <summary className="cursor-pointer font-medium">See all persons</summary>
            <ul className="mt-2 max-h-96 overflow-y-auto border-t pt-2 space-y-1 pl-4 list-disc">
              {result.parsed.persons.map((p) => (
                <li key={p.ref}>
                  {p.name_dev ? `${p.name_dev} (${p.name_roman})` : p.name_roman}
                  {p.gender ? ` — ${p.gender}` : ""}
                  {p.place ? ` — ${p.place}` : ""}
                  {p.birth ? ` — b. ${p.birth}` : ""}
                </li>
              ))}
            </ul>
          </details>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={() => { setResult(null); setText(""); }}
              className="rounded-md border px-4 py-2 text-sm"
            >
              Start over
            </button>
            <button
              type="button"
              onClick={onAcceptAndContinue}
              className="rounded-md bg-primary px-4 py-2 text-primary-foreground font-medium"
            >
              Looks good — continue to the tree
            </button>
          </div>
        </section>
      )}
    </main>
  );
}

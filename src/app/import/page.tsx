"use client";

/**
 * /import — paste or upload an existing vanshavali and let the AI parse it into
 * a family tree. The user reviews the result, then clicks "Add to my tree" to save.
 *
 * This is deliberately a standalone page for v1. It can later be integrated as
 * a mode inside ChatPane.
 */
import { useState } from "react";
import type { DFamily } from "@/lib/family";
import type { ParsedVanshavali } from "@/lib/import-vanshavali";

type ApiOk = { ok: true; family: DFamily; parsed: ParsedVanshavali; applied: number };
type ApiErr = { ok: false; error: string };
type ApiResp = ApiOk | ApiErr;

export default function ImportVanshavaliPage() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ApiOk | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500_000) {
      setError("That file is larger than 500 KB. Please upload a plain text file (.txt) with just the vanshavali text.");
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
    setSaved(false);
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

  const onSaveLocal = () => {
    if (!result) return;
    try {
      // The app keeps the working family in localStorage under this key in the
      // tree-build flow. Writing here hands the imported family straight to that flow.
      localStorage.setItem("panji.family", JSON.stringify(result.family));
      setSaved(true);
    } catch {
      setError("Could not save to this browser. Please try again from a non-private window.");
    }
  };

  return (
    <main className="mx-auto max-w-3xl p-6 space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">Import an existing vanshavali</h1>
        <p className="text-sm text-muted-foreground">
          Paste or upload a vanshavali you already have, in Hindi, Hinglish or English. The AI
          reads it and builds a draft family tree for you. You can then refine the tree in the
          normal chat.
        </p>
      </header>

      <section className="space-y-3">
        <label className="block text-sm font-medium">1. Upload a text file (optional)</label>
        <input
          type="file"
          accept=".txt,text/plain"
          onChange={onFile}
          className="block text-sm"
        />

        <label className="block text-sm font-medium pt-4">2. Or paste the vanshavali here</label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 200_000))}
          rows={14}
          placeholder="e.g. राम झा के पुत्र श्याम झा, श्याम झा के पुत्र हरि झा एवं मोहन झा …"
          className="w-full rounded-lg border bg-background p-3 text-[15px] text-foreground"
        />
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{text.length.toLocaleString()} / 200,000 characters</span>
          <button
            type="button"
            onClick={onParse}
            disabled={busy || !text.trim()}
            className="rounded-md bg-primary px-4 py-2 text-primary-foreground font-medium disabled:opacity-50"
          >
            {busy ? "Reading…" : "Parse vanshavali"}
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          {error}
        </div>
      )}

      {result && (
        <section className="space-y-4 rounded-lg border p-4">
          <h2 className="text-lg font-semibold">What I found</h2>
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

          {!saved ? (
            <button
              type="button"
              onClick={onSaveLocal}
              className="rounded-md bg-primary px-4 py-2 text-primary-foreground font-medium"
            >
              Add to my tree
            </button>
          ) : (
            <div className="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-900">
              Saved to this browser. Open the tree-build page to continue.
            </div>
          )}
        </section>
      )}
    </main>
  );
}

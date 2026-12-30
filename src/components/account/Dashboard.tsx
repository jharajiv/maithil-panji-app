"use client";
import { clearRef, storedRef } from "@/lib/invite";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CalendarHeart, Globe2, Loader2, LogOut, MessageSquare, Network, Plus, RotateCcw, Trash2, Trees, Upload } from "lucide-react";
import { PaagLogo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { familyFor } from "@/lib/new-tree";
import { CommunityButton } from "@/components/landing/CommunityButton";
import { useAccount } from "./useAccount";
import type { DFamily } from "@/lib/family";
import type { ParsedVanshavali } from "@/lib/import-vanshavali";

interface TreeItem { id: string; title: string; people: number; updated_at: string; owner: string; members?: number; invitedAs?: string }
interface DeletedItem { id: string; title: string; people: number; updated_at: string; deleted_at: string; days_left: number }
interface Lists { mine: TreeItem[]; shared: TreeItem[] }
const DRAFT_KEY = "maithil-panji.session.v1";

/** a family tree somebody started on this device before signing in */
function localDraft(): { family: unknown; people: number } | null {
  try {
    const s = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    const n = s?.family?.persons?.length ?? 0;
    return n > 1 ? { family: s.family, people: n } : null;
  } catch { return null; }
}
const ago = (iso: string) => {
  const d = Math.max(0, Date.now() - new Date(iso).getTime()) / 60_000;
  return d < 2 ? "just now" : d < 60 ? `${Math.round(d)} min ago` : d < 1440 ? `${Math.round(d / 60)} h ago` : `${Math.round(d / 1440)} days ago`;
};

export function Dashboard() {
  const router = useRouter();
  const auth = useAccount();
  const [lists, setLists] = useState<Lists | null>(null);
  const [draft, setDraft] = useState<{ family: unknown; people: number } | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [complete, setComplete] = useState<number | null>(null);
  const [remOn, setRemOn] = useState<boolean | null>(null);
  const [bday, setBday] = useState<{ living: number; withDate: number } | null>(null);
  /** the tree the user is about to delete; shown in a confirmation card */
  const [confirmDelete, setConfirmDelete] = useState<TreeItem | null>(null);
  /** the id of the tree currently being deleted, so the row shows a spinner */
  const [deleting, setDeleting] = useState<string>("");
  /** trees in the 30-day recovery window, and the id currently being restored */
  const [deletedList, setDeletedList] = useState<DeletedItem[]>([]);
  const [restoring, setRestoring] = useState<string>("");
  /** opens the "upload vanshavali or build from chat" chooser before actually creating a tree */
  const [choiceKey, setChoiceKey] = useState<string | null>(null);
  const [importStep, setImportStep] = useState<"idle" | "paste" | "preview">("idle");
  const [importText, setImportText] = useState("");
  const [importBusy, setImportBusy] = useState(false);
  const [importResult, setImportResult] = useState<{ family: DFamily; parsed: ParsedVanshavali } | null>(null);
  const [importErr, setImportErr] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/me/trees", { cache: "no-store" });
      if (res.status === 401) { router.replace("/login?next=/app"); return; }
      if (res.ok) {
        setLists(await res.json());
      } else {
        // the backend returned an error (likely: a database migration is not applied).
        // render an empty dashboard rather than hanging on "Loading..." forever, and show the message.
        setLists({ mine: [], shared: [] });
        const body = await res.text().catch(() => "");
        setErr(`Could not load your trees (${res.status}). ${body.slice(0, 200)}`.trim());
      }
    } catch (e) {
      setLists({ mine: [], shared: [] });
      setErr(e instanceof Error ? e.message : "Could not load your trees. Please refresh.");
    }
    // also pick up anything in the recovery window; fail silently so a fresh database without the migration still works
    fetch("/api/me/trees/deleted", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j && Array.isArray(j.trees)) setDeletedList(j.trees); })
      .catch(() => {});
  }, [router]);

  useEffect(() => {
    if (auth.loading) return;
    if (!auth.enabled) { router.replace("/build"); return; }
    if (!auth.account) { router.replace("/login?next=/app"); return; }
    load().catch(() => setErr("Could not load your trees. Please refresh."));
    fetch("/api/me/profile", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) { setComplete(j.complete); setRemOn(j.profile?.reminders?.birthdays === true); } }).catch(() => {});
    fetch("/api/me/reminders", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && j.living > 0) setBday({ living: j.living, withDate: j.withDate }); }).catch(() => {});
    setDraft(localDraft());
  }, [auth.loading, auth.enabled, auth.account, load, router]);

  // arriving from "Save my tree": move the tree built on this device into the account straight away
  const [autoDone, setAutoDone] = useState(false);
  useEffect(() => {
    if (autoDone || !lists || !draft || busy) return;
    if (new URLSearchParams(window.location.search).get("import") !== "1") return;
    setAutoDone(true);
    void create(draft.family, "import");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lists, draft, busy, autoDone]);

  const create = async (family: unknown, key: string) => {
    setBusy(key); setErr("");
    try {
      const res = await fetch("/api/trees", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ family, ownerName: auth.account?.name, ref: storedRef() }) });
      if (res.ok) clearRef();
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Could not create the tree.");
      if (key === "import") { try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ } }
      router.push(`/app/tree/${j.id}`);
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not create the tree."); setBusy(""); }
  };
  if (!auth.account || !lists) return <div className="grid h-dvh place-items-center text-muted-foreground">Loading…</div>;
  const first = auth.account.name.split(" ")[0];

  const doDelete = async (t: TreeItem) => {
    setDeleting(t.id); setErr("");
    try {
      const res = await fetch(`/api/trees/${t.id}`, { method: "DELETE", headers: { "content-type": "application/json" }, body: "{}" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.deleted) throw new Error(j.error ?? "Could not delete the tree.");
      // optimistic: drop it from the active list and re-fetch (the server will also now include it in the recovery list)
      setLists((prev) => prev ? { ...prev, mine: prev.mine.filter((x) => x.id !== t.id) } : prev);
      setConfirmDelete(null);
      void load();
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not delete the tree."); }
    finally { setDeleting(""); }
  };

  /** reset the choice modal and its import flow */
  const resetChoice = () => { setChoiceKey(null); setImportStep("idle"); setImportText(""); setImportResult(null); setImportErr(""); setImportBusy(false); };

  const onImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 500_000) { setImportErr("That file is larger than 500 KB. Please upload a plain text (.txt) file with just the vanshavali."); return; }
    const buf = await file.text();
    setImportText(buf.slice(0, 200_000));
    setImportErr("");
  };

  const onParseVanshavali = async () => {
    setImportBusy(true); setImportErr("");
    try {
      const res = await fetch("/api/import-vanshavali", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: importText }) });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Could not parse the vanshavali.");
      setImportResult({ family: data.family, parsed: data.parsed });
      setImportStep("preview");
    } catch (e) { setImportErr(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setImportBusy(false); }
  };

  const onConfirmImport = async () => {
    if (!importResult || !choiceKey) return;
    const family = importResult.family;
    const key = choiceKey;
    resetChoice();
    await create(family, key);
  };

  const doRestore = async (t: DeletedItem) => {
    setRestoring(t.id); setErr("");
    try {
      const res = await fetch(`/api/trees/${t.id}/restore`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.restored) throw new Error(j.error ?? "Could not restore the tree.");
      // optimistic: drop from deleted list; load() will refresh both lists
      setDeletedList((prev) => prev.filter((x) => x.id !== t.id));
      void load();
    } catch (e) { setErr(e instanceof Error ? e.message : "Could not restore the tree."); }
    finally { setRestoring(""); }
  };

  const Row = ({ t, cta, canDelete }: { t: TreeItem; cta: React.ReactNode; canDelete?: boolean }) => (
    <li className="flex items-center gap-3 rounded-2xl border bg-card p-4">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-primary"><Trees className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <div className="truncate font-display text-lg font-semibold leading-tight">{t.title}</div>
        <div className="truncate text-sm text-muted-foreground">{t.people} {t.people === 1 ? "person" : "people"} · updated {ago(t.updated_at)}{t.owner && t.members === undefined ? ` · by ${t.owner}` : ""}{t.members && t.members > 1 ? ` · ${t.members - 1} helper${t.members > 2 ? "s" : ""}` : ""}</div>
      </div>
      {cta}
      {canDelete && (
        <Button
          size="icon"
          variant="ghost"
          aria-label={`Delete ${t.title}`}
          disabled={deleting === t.id}
          onClick={() => setConfirmDelete(t)}
          className="text-muted-foreground hover:text-terracotta"
        >
          {deleting === t.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
        </Button>
      )}
    </li>
  );
  const open = (id: string) => <Button asChild><Link href={`/app/tree/${id}`}>Open <ArrowRight /></Link></Button>;

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-5 py-3">
          <Link href="/" aria-label="PAAG Foundation home" className="flex items-center"><PaagLogo height={32} /></Link>
          <span className="flex-1" />
          {auth.account.admin && <Link href="/admin" className="text-sm font-medium text-terracotta underline-offset-4 hover:underline">Admin</Link>}
          <Link href="/app/profile" className="truncate text-sm font-medium text-indigo underline-offset-4 hover:underline">{auth.account.name}</Link>
          <Button size="sm" variant="outline" onClick={async () => { await auth.logout(); router.replace("/"); }}><LogOut /> Sign out</Button>
        </div>
      </header>
      <main className="mx-auto max-w-3xl space-y-8 px-5 py-8">
        <h1 className="font-display text-3xl font-bold text-indigo">Namaste, {first}</h1>
        <Link href="/app/connections" className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-secondary/50">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-primary"><Network className="size-5" /></span>
          <span className="min-w-0 flex-1"><span className="block font-semibold">My connections</span><span className="block text-sm text-muted-foreground">See how your family is connected to other families, and through whom.</span></span>
          <ArrowRight className="size-4 text-muted-foreground" />
        </Link>
        {lists.mine.length > 0 && lists.mine[0]!.people > 1 && (
          <Link href={`/app/tree/${lists.mine[0]!.id}?map=1`} className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-secondary/50">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-primary"><Globe2 className="size-5" /></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold">Where we are today <span lang="hi" className="font-medium text-muted-foreground">· हम आज कहाँ हैं</span></span><span className="block text-sm text-muted-foreground">See on a map where your family members live, and share the picture.</span></span>
            <ArrowRight className="size-4 text-muted-foreground" />
          </Link>
        )}
        {remOn === false && (
          <Link href="/app/profile#reminders" className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-secondary/50">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-terracotta"><CalendarHeart className="size-5" /></span>
            <span className="min-w-0 flex-1"><span className="block font-semibold">Birthday reminders <span lang="hi" className="font-medium text-muted-foreground">· जन्मदिन की याद</span></span><span className="block text-sm text-muted-foreground">Get an email before a relative’s birthday, so you never miss one.</span></span>
            <ArrowRight className="size-4 text-muted-foreground" />
          </Link>
        )}
        {remOn && bday && bday.withDate < bday.living && (
          <Link href="/app/profile#reminders" className="flex items-center gap-3 rounded-2xl border bg-card p-4 hover:bg-secondary/50">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary text-sm font-semibold text-terracotta">{bday.withDate}/{bday.living}</span>
            <span className="min-w-0 flex-1"><span className="block font-semibold">{bday.withDate} of {bday.living} living relatives have a birthday</span><span className="block text-sm text-muted-foreground">Add the rest so none of their birthdays is missed. <span lang="hi">बाकी लोगों का जन्मदिन जोड़िए।</span></span></span>
            <ArrowRight className="size-4 text-muted-foreground" />
          </Link>
        )}
        {err && <p role="alert" className="rounded-xl bg-terracotta/10 p-3 text-sm text-terracotta">{err}</p>}
        {complete !== null && complete < 100 && (
          <Link href="/app/profile" className="flex items-center gap-3 rounded-2xl border bg-secondary/50 p-4 hover:bg-secondary">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-card text-sm font-semibold text-primary">{complete}%</span>
            <span className="min-w-0 flex-1"><span className="block font-semibold">Complete your profile</span><span className="block text-sm text-muted-foreground">Add your pravar, native village and city so other families can recognise yours.</span></span>
            <ArrowRight className="size-4 text-muted-foreground" />
          </Link>
        )}

        <section aria-label="My trees" className="space-y-3">
          <h2 className="text-lg font-semibold">My family trees</h2>
          {lists.mine.length > 0 ? <ul className="space-y-3">{lists.mine.map((t) => <Row key={t.id} t={t} cta={open(t.id)} canDelete />)}</ul> : (
            <div className="rounded-2xl border border-dashed bg-card p-6 text-center">
              <p className="text-muted-foreground">{lists.shared.length > 0 ? "You are helping with a family tree shared with you (below). If you belong to that family, add your branch there — you do not need a new tree. To record a different family, you can create one of your own." : "You have not started a family tree yet. Our assistant asks one simple question at a time."}</p>
              <Button size="lg" className="mt-4 h-12" disabled={!!busy} onClick={() => setChoiceKey("new")}>{busy === "new" ? <Loader2 className="animate-spin" /> : <Plus />} {lists.shared.length > 0 ? "Create a different family tree for me" : "Start my family tree"}</Button>
            </div>
          )}
          {lists.mine.length > 0 && <Button variant="outline" disabled={!!busy} onClick={() => setChoiceKey("new")}>{busy === "new" ? <Loader2 className="animate-spin" /> : <Plus />} Start another tree</Button>}
        </section>

        <CommunityButton card source="dashboard" />

        {draft && (
          <section aria-label="Tree on this device" className="rounded-2xl border bg-secondary/50 p-5">
            <h2 className="font-semibold">You have a tree on this device</h2>
            <p className="mt-1 text-sm text-muted-foreground">It has {draft.people} people and is only saved in this browser. Save it to your account to open it anywhere and invite relatives.</p>
            <Button className="mt-3" disabled={!!busy} onClick={() => create(draft.family, "import")}>{busy === "import" ? <Loader2 className="animate-spin" /> : <Plus />} Save it to my account</Button>
          </section>
        )}

        {lists.shared.length > 0 && (
          <section aria-label="Shared with me" className="space-y-3">
            <h2 className="text-lg font-semibold">Shared with me</h2>
            <ul className="space-y-3">{lists.shared.map((t) => <Row key={t.id} t={t} cta={open(t.id)} />)}</ul>
          </section>
        )}

        {deletedList.length > 0 && (
          <section aria-label="Recently deleted" className="space-y-3">
            <h2 className="text-lg font-semibold">Recently deleted</h2>
            <p className="text-sm text-muted-foreground">Trees here are permanently removed after 30 days. You can restore any of them until then.</p>
            <ul className="space-y-3">
              {deletedList.map((t) => (
                <li key={t.id} className="flex items-center gap-3 rounded-2xl border border-dashed bg-card/50 p-4">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary/40 text-muted-foreground"><Trees className="size-5" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-display text-lg font-semibold leading-tight text-muted-foreground">{t.title}</div>
                    <div className="truncate text-sm text-muted-foreground">
                      {t.people} {t.people === 1 ? "person" : "people"} · deleted {ago(t.deleted_at)}
                      {" · "}
                      <span className={t.days_left <= 7 ? "text-terracotta font-medium" : ""}>
                        {t.days_left} {t.days_left === 1 ? "day" : "days"} left
                      </span>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    disabled={restoring === t.id}
                    onClick={() => { void doRestore(t); }}
                  >
                    {restoring === t.id ? <Loader2 className="size-4 animate-spin" /> : <RotateCcw className="size-4" />}
                    Restore
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {choiceKey && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="choice-title"
            className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
            onClick={(e) => { if (e.target === e.currentTarget && !busy && !importBusy) resetChoice(); }}
          >
            <div className="w-full max-w-2xl rounded-2xl bg-card p-6 shadow-xl max-h-[90vh] overflow-y-auto">
              {importStep === "idle" && (
                <>
                  <h3 id="choice-title" className="font-display text-xl font-semibold">How would you like to start?</h3>
                  <p className="mt-1 text-sm text-muted-foreground">You can import an existing vanshavali or build your tree with the guided chat.</p>
                  <div className="mt-5 grid gap-3 md:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setImportStep("paste")}
                      className="group text-left rounded-xl border p-5 hover:border-primary hover:shadow-md transition"
                    >
                      <Upload className="mb-3 size-6 text-primary" />
                      <div className="font-semibold mb-1">Upload existing vanshavali</div>
                      <p className="text-sm text-muted-foreground">Paste or upload a vanshavali in Hindi, Hinglish or English. The AI builds a draft tree you can then refine.</p>
                    </button>
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={async () => { const key = choiceKey; resetChoice(); await create(familyFor(auth.account!.name), key); }}
                      className="group text-left rounded-xl border p-5 hover:border-primary hover:shadow-md transition disabled:opacity-50"
                    >
                      <MessageSquare className="mb-3 size-6 text-primary" />
                      <div className="font-semibold mb-1">Build from scratch with chat</div>
                      <p className="text-sm text-muted-foreground">Answer a few guided questions. The chat walks you through your family, one person at a time.</p>
                    </button>
                  </div>
                  <div className="mt-5 flex justify-end">
                    <Button variant="outline" onClick={resetChoice}>Cancel</Button>
                  </div>
                </>
              )}

              {importStep === "paste" && (
                <>
                  <h3 id="choice-title" className="font-display text-xl font-semibold">Upload an existing vanshavali</h3>
                  <p className="mt-1 text-sm text-muted-foreground">Paste the vanshavali below, or upload a plain text (.txt) file.</p>

                  <label className="mt-4 block text-sm font-medium">Upload a text file (optional)</label>
                  <input type="file" accept=".txt,text/plain" onChange={onImportFile} className="mt-1 block text-sm" />

                  <label className="mt-4 block text-sm font-medium">Or paste the vanshavali here</label>
                  <textarea
                    value={importText}
                    onChange={(e) => setImportText(e.target.value.slice(0, 200_000))}
                    rows={10}
                    placeholder="e.g. राम झा के पुत्र श्याम झा, श्याम झा के पुत्र हरि झा एवं मोहन झा …"
                    className="mt-1 w-full rounded-lg border bg-background p-3 text-[15px] text-foreground"
                  />
                  <div className="mt-1 text-xs text-muted-foreground">{importText.length.toLocaleString()} / 200,000 characters</div>

                  {importErr && <div className="mt-3 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900">{importErr}</div>}

                  <div className="mt-5 flex justify-between">
                    <Button variant="outline" disabled={importBusy} onClick={() => setImportStep("idle")}>Back</Button>
                    <Button disabled={importBusy || !importText.trim()} onClick={() => { void onParseVanshavali(); }}>
                      {importBusy ? <Loader2 className="animate-spin" /> : null} {importBusy ? "Reading…" : "Parse vanshavali"}
                    </Button>
                  </div>
                </>
              )}

              {importStep === "preview" && importResult && (
                <>
                  <h3 id="choice-title" className="font-display text-xl font-semibold">What the AI found</h3>
                  <p className="mt-1 text-sm">{importResult.parsed.summary}</p>
                  <div className="mt-3 grid grid-cols-2 gap-4 text-sm">
                    <div><strong>{importResult.parsed.persons.length}</strong> persons</div>
                    <div><strong>{importResult.parsed.relationships.length}</strong> relationships</div>
                  </div>

                  {importResult.parsed.warnings && importResult.parsed.warnings.length > 0 && (
                    <div className="mt-3 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                      <div className="font-medium mb-1">Noted:</div>
                      <ul className="list-disc pl-5 space-y-1">
                        {importResult.parsed.warnings.map((w, i) => <li key={i}>{w}</li>)}
                      </ul>
                    </div>
                  )}

                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-medium">See all persons</summary>
                    <ul className="mt-2 max-h-72 overflow-y-auto border-t pt-2 space-y-1 pl-4 list-disc">
                      {importResult.parsed.persons.map((p) => (
                        <li key={p.ref}>
                          {p.name_dev ? `${p.name_dev} (${p.name_roman})` : p.name_roman}
                          {p.gender ? ` — ${p.gender}` : ""}
                          {p.place ? ` — ${p.place}` : ""}
                          {p.birth ? ` — b. ${p.birth}` : ""}
                        </li>
                      ))}
                    </ul>
                  </details>

                  {importErr && <div className="mt-3 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900">{importErr}</div>}

                  <div className="mt-5 flex justify-between">
                    <Button variant="outline" disabled={!!busy} onClick={() => { setImportResult(null); setImportStep("paste"); }}>Start over</Button>
                    <Button disabled={!!busy} onClick={() => { void onConfirmImport(); }}>
                      {busy ? <Loader2 className="animate-spin" /> : null} Looks good — create my tree
                    </Button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {confirmDelete && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-tree-title"
            className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4"
            onClick={(e) => { if (e.target === e.currentTarget && !deleting) setConfirmDelete(null); }}
          >
            <div className="w-full max-w-md rounded-2xl bg-card p-6 shadow-xl">
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-terracotta/10 text-terracotta"><Trash2 className="size-5" /></span>
                <div className="min-w-0 flex-1">
                  <h3 id="delete-tree-title" className="font-display text-lg font-semibold">Delete this family tree?</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">{confirmDelete.title}</span>
                    {" "}with {confirmDelete.people} {confirmDelete.people === 1 ? "person" : "people"}
                    {confirmDelete.members && confirmDelete.members > 1 ? ` and ${confirmDelete.members - 1} helper${confirmDelete.members > 2 ? "s" : ""}` : ""}
                    {" "}will be moved to <span className="font-medium text-foreground">Recently deleted</span>.
                    You can restore it for 30 days; after that it is permanently removed.
                  </p>
                  {confirmDelete.members && confirmDelete.members > 1 && (
                    <p className="mt-2 text-xs text-terracotta">Your helpers will lose access while it is deleted, and get it back if you restore.</p>
                  )}
                </div>
              </div>
              <div className="mt-5 flex justify-end gap-2">
                <Button variant="outline" disabled={!!deleting} onClick={() => setConfirmDelete(null)}>Cancel</Button>
                <Button
                  className="bg-terracotta text-white hover:bg-terracotta/90"
                  disabled={!!deleting}
                  onClick={() => { void doDelete(confirmDelete); }}
                >
                  {deleting === confirmDelete.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                  Yes, delete
                </Button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

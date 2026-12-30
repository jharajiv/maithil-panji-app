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
import type { ImportedPerson, ParsedVanshavali } from "@/lib/import-vanshavali";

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
  const [importResult, setImportResult] = useState<{ family: DFamily; parsed: ParsedVanshavali; refToId: Record<string, string> } | null>(null);
  /** which imported person the user identified as themselves (ref from the AI parse). "" means "I'll add myself later". */
  const [selfRef, setSelfRef] = useState<string>("");
  /** ref of the person currently being inline-edited in the preview; null when none. */
  const [editingRef, setEditingRef] = useState<string | null>(null);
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
  const resetChoice = () => { setChoiceKey(null); setImportStep("idle"); setImportText(""); setImportResult(null); setImportErr(""); setImportBusy(false); setSelfRef(""); };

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
      setImportResult({ family: data.family, parsed: data.parsed, refToId: data.refToId ?? {} });
      // pre-select the signed-in user when their name appears in the imported list — reasonable default
      const myName = (auth.account?.name ?? "").trim().toLowerCase();
      const match = myName ? data.parsed.persons.find((p: { name_roman: string }) => p.name_roman.trim().toLowerCase() === myName) : undefined;
      setSelfRef(match?.ref ?? "");
      setImportStep("preview");
    } catch (e) { setImportErr(e instanceof Error ? e.message : "Something went wrong."); }
    finally { setImportBusy(false); }
  };

  /**
   * Edit a person inside the preview — updates both the parsed data (what the user sees in the list)
   * and the already-built family (what gets saved as the tree). Called from the inline edit form.
   */
  const updateImportedPerson = (ref: string, changes: Partial<ImportedPerson>) => {
    setImportResult((prev) => {
      if (!prev) return prev;
      const parsed = {
        ...prev.parsed,
        persons: prev.parsed.persons.map((p) => (p.ref === ref ? { ...p, ...changes } : p)),
      };
      const id = prev.refToId[ref];
      const family = id ? {
        ...prev.family,
        persons: prev.family.persons.map((p) => {
          if (p.id !== id) return p;
          const next = { ...p };
          if (changes.name_roman !== undefined) next.name_roman = changes.name_roman || p.name_roman;
          if (changes.name_dev !== undefined) next.name_dev = changes.name_dev?.trim() || undefined;
          if (changes.honorific !== undefined) next.honorific = changes.honorific?.trim() || undefined;
          if (changes.gender !== undefined) next.gender = changes.gender || undefined;
          if (changes.birth !== undefined) next.birth = changes.birth?.trim() || undefined;
          if (changes.death !== undefined) { next.death = changes.death?.trim() || undefined; if (next.death) next.status = "deceased"; }
          if (changes.place !== undefined) next.place = changes.place?.trim() || undefined;
          if (changes.education !== undefined) next.education = changes.education?.trim() || undefined;
          if (changes.profession !== undefined) next.profession = changes.profession?.trim() || undefined;
          if (changes.married_to !== undefined) next.married_to = changes.married_to?.trim() || undefined;
          if (changes.gotra !== undefined) next.gotra = changes.gotra?.trim() ? { roman: changes.gotra.trim(), ...(changes.gotra_dev?.trim() ? { dev: changes.gotra_dev.trim() } : {}), custom: true } : undefined;
          if (changes.mool !== undefined) next.mool = changes.mool?.trim() ? { roman: changes.mool.trim(), ...(changes.mool_dev?.trim() ? { dev: changes.mool_dev.trim() } : {}), custom: true } : undefined;
          return next;
        }),
      } : prev.family;
      return { ...prev, parsed, family };
    });
  };

  const onConfirmImport = async () => {
    if (!importResult || !choiceKey) return;
    // mark the person the user picked as "me", in case they are one of the imported people.
    // selfRef is "" when they explicitly chose "I'll add myself later" — in that case no is_me is set.
    let family = importResult.family;
    if (selfRef) {
      const selfId = importResult.refToId[selfRef];
      if (selfId) {
        family = {
          ...family,
          persons: family.persons.map((p) => (p.id === selfId ? { ...p, is_me: true } : { ...p, is_me: undefined })),
        };
      }
    }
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
                      <div className="font-medium mb-1">A few things to review:</div>
                      <ul className="list-disc pl-5 space-y-1">
                        {importResult.parsed.warnings.map((w, i) => <li key={i}>{w}</li>)}
                      </ul>
                      <p className="mt-2 text-xs italic">You can confirm or correct these in the chat once the tree is created — the chat will walk you through them.</p>
                    </div>
                  )}

                  <div className="mt-4 rounded-lg border bg-secondary/30 p-3">
                    <label htmlFor="self-ref" className="block text-sm font-medium">Who are you in this family?</label>
                    <p className="mt-1 text-xs text-muted-foreground">Pick yourself from the people above, so the tree knows where you sit. If you are not in the vanshavali, choose the last option and you can add yourself with the chat afterwards.</p>
                    <select
                      id="self-ref"
                      value={selfRef}
                      onChange={(e) => setSelfRef(e.target.value)}
                      className="mt-2 w-full rounded-md border bg-background p-2 text-sm"
                    >
                      <option value="">I am not in this tree — I will add myself later</option>
                      {importResult.parsed.persons.map((p) => (
                        <option key={p.ref} value={p.ref}>
                          {p.name_dev ? `${p.name_dev} (${p.name_roman})` : p.name_roman}
                          {p.generation ? ` · पीढ़ी ${p.generation}` : ""}
                          {p.birth ? ` · b. ${p.birth}` : ""}
                        </option>
                      ))}
                    </select>
                  </div>

                  <details className="mt-3 text-sm">
                    <summary className="cursor-pointer font-medium">Fix a few things here (optional — anything can also be fixed in the chat)</summary>
                    <p className="mt-1 text-xs text-muted-foreground">Tap any person to correct anything the AI misread. Or skip this and the chat will walk you through the notes once your tree is created.</p>
                    <ul className="mt-2 max-h-96 overflow-y-auto rounded-md border bg-background">
                      {importResult.parsed.persons.map((p) => (
                        <PersonEditRow
                          key={p.ref}
                          person={p}
                          editing={editingRef === p.ref}
                          onOpen={() => setEditingRef(p.ref)}
                          onCancel={() => setEditingRef(null)}
                          onSave={(changes) => { updateImportedPerson(p.ref, changes); setEditingRef(null); }}
                        />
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

/* ───────────────────────── vanshavali-preview person row ───────────────────────── */

/**
 * One row in the "Review and fix" list. Shows a compact summary; tap to expand into an inline
 * form for correcting what the AI misread. Save writes back to the parsed result and family.
 */
function PersonEditRow({
  person,
  editing,
  onOpen,
  onCancel,
  onSave,
}: {
  person: ImportedPerson;
  editing: boolean;
  onOpen: () => void;
  onCancel: () => void;
  onSave: (changes: Partial<ImportedPerson>) => void;
}) {
  // local draft while editing — not committed until the user clicks Save
  const [draft, setDraft] = useState<ImportedPerson>(person);
  useEffect(() => { if (editing) setDraft(person); }, [editing, person]);

  const label = person.name_dev ? `${person.name_dev} (${person.name_roman})` : person.name_roman;
  const summary = [person.gender, person.place, person.profession, person.gotra, person.birth ? `b. ${person.birth}` : null].filter(Boolean).join(" · ");

  if (!editing) {
    return (
      <li className="border-b last:border-b-0 flex items-center justify-between gap-2 px-3 py-2 hover:bg-secondary/40 cursor-pointer" onClick={onOpen}>
        <div className="min-w-0 flex-1">
          <div className="truncate font-medium">{person.honorific ? `${person.honorific} ` : ""}{label}</div>
          {summary && <div className="truncate text-xs text-muted-foreground">{summary}</div>}
        </div>
        <span className="shrink-0 text-xs text-primary">Edit</span>
      </li>
    );
  }

  const setDraftField = <K extends keyof ImportedPerson>(k: K, v: ImportedPerson[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const field = (labelText: string, key: keyof ImportedPerson, placeholder?: string) => (
    <label className="block">
      <span className="block text-xs font-medium text-muted-foreground">{labelText}</span>
      <input
        type="text"
        value={(draft[key] as string | undefined) ?? ""}
        onChange={(e) => setDraftField(key, e.target.value as ImportedPerson[typeof key])}
        placeholder={placeholder}
        className="mt-0.5 w-full rounded border bg-background px-2 py-1 text-sm"
      />
    </label>
  );

  // compute the diff so onSave only passes what changed
  const onSaveClick = () => {
    const changes: Partial<ImportedPerson> = {};
    const keys: (keyof ImportedPerson)[] = ["name_roman", "name_dev", "honorific", "gender", "birth", "death", "place", "gotra", "gotra_dev", "mool", "mool_dev", "education", "profession", "married_to"];
    for (const k of keys) {
      if (draft[k] !== person[k]) (changes as Record<string, unknown>)[k] = draft[k];
    }
    onSave(changes);
  };

  return (
    <li className="border-b last:border-b-0 bg-secondary/30 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="font-medium">Editing: {label}</div>
        <div className="flex gap-2">
          <button type="button" onClick={onCancel} className="rounded border px-3 py-1 text-xs">Cancel</button>
          <button type="button" onClick={onSaveClick} className="rounded bg-primary px-3 py-1 text-xs text-primary-foreground font-medium">Save</button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-2">
        {field("Name (Roman)", "name_roman")}
        {field("Name (Devanagari)", "name_dev")}
        {field("Honorific", "honorific", "Shri / श्री / Pandit")}
        <label className="block">
          <span className="block text-xs font-medium text-muted-foreground">Gender</span>
          <select
            value={draft.gender ?? ""}
            onChange={(e) => setDraftField("gender", (e.target.value || undefined) as ImportedPerson["gender"])}
            className="mt-0.5 w-full rounded border bg-background px-2 py-1 text-sm"
          >
            <option value="">(unknown)</option>
            <option value="male">Male</option>
            <option value="female">Female</option>
          </select>
        </label>
        {field("Place / Current village", "place")}
        {field("Profession", "profession", "Advocate, Engineer, …")}
        {field("Education", "education", "B.Sc., LL.B., BTC")}
        {field("Birth year", "birth")}
        {field("Death year", "death")}
        {field("Married to (for daughter married out)", "married_to")}
        {field("Gotra (Roman)", "gotra", "Shandilya")}
        {field("Gotra (Devanagari)", "gotra_dev", "शांडिल्य")}
        {field("Mool (Roman)", "mool", "Sodarpur")}
        {field("Mool (Devanagari)", "mool_dev", "सोदरपुर")}
      </div>
    </li>
  );
}

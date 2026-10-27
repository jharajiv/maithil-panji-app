"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Loader2, PencilLine, ShieldCheck, Trash2 } from "lucide-react";
import { PaagMark } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";

interface View { name_roman: string; name_dev?: string; nickname?: string; birth?: string; place?: string; gotra?: string; mool?: string; notes?: string; phone_hint?: string; hasPhoto: boolean }
type Data = { by: string; by_female?: boolean; person: View; response: "confirmed" | "updated" | null; people: number } | { by: string; by_female?: boolean; removed: true; number: string };
type Lang = "en" | "hi";

const T = {
  hello: { en: (n: string, by: string) => `Namaste ${n}! ${by ? `It’s ${by}. ` : ""}I’m building our family tree and I’ve written your name in it, so I wanted to let you know.`, hi: (n: string, by: string, f?: boolean) => `नमस्ते ${n} जी! मैं${by ? ` ${by}` : ""}। मैं हमारी वंशावली बना ${f ? "रही" : "रहा"} हूँ और उसमें मैंने आपका नाम लिखा है, इसलिए आपको बता ${f ? "रही" : "रहा"} हूँ।` },
  intro: { en: "Here is exactly what I’ve written about you. Nothing else is shown to anyone on this page.", hi: "मैंने आपके बारे में जो लिखा है, वह नीचे ठीक वैसा ही दिख रहा है। इस लिंक पर और कुछ किसी को नहीं दिखता।" },
  name: { en: "Name", hi: "नाम" }, dev: { en: "Name in Devanagari", hi: "देवनागरी में नाम" }, nick: { en: "Home name (nickname)", hi: "घर का नाम" },
  born: { en: "Born", hi: "जन्म" }, place: { en: "Village / city", hi: "गाँव / शहर" }, gotra: { en: "Gotra", hi: "गोत्र" }, mool: { en: "Mool", hi: "मूल" }, notes: { en: "Note", hi: "टिप्पणी" },
  photo: { en: "A photo of you is attached.", hi: "आपकी एक फ़ोटो जुड़ी है।" },
  phone: { en: (h: string) => `Your WhatsApp number (${h}) was saved only so the message could be sent to you.`, hi: (h: string) => `आपका WhatsApp नंबर (${h}) सिर्फ़ इसलिए सहेजा गया कि आपको संदेश भेजा जा सके।` },
  calm: { en: () => "If it all looks fine, there’s nothing for you to do. This is only so you know. If something isn’t right, correct it here or remove your details. You can come back any time.", hi: () => "सब ठीक लगे तो आपको कुछ करने की ज़रूरत नहीं है। यह सिर्फ़ आपकी जानकारी के लिए है। कुछ ठीक न लगे तो यहीं से सुधार दीजिए या अपनी जानकारी हटा दीजिए। जब चाहें इस लिंक पर आ सकते हैं।" },
  ok: { en: "This is correct", hi: "यह सही है" }, fix: { en: "Correct something", hi: "कुछ सुधारना है" }, remove: { en: "Remove my details", hi: "मेरी जानकारी हटाइए" },
  save: { en: "Save my changes", hi: "बदलाव सहेजिए" }, cancel: { en: "Cancel", hi: "रहने दीजिए" },
  birthHelp: { en: "A year (1958) or a full date (1958-03-14)", hi: "साल (1958) या पूरी तारीख (1958-03-14)" },
  thanksOk: { en: "Thank you. We have noted that it is correct.", hi: "धन्यवाद। हमने दर्ज कर लिया कि यह सही है।" },
  thanksFix: { en: "Thank you. Your corrections are saved.", hi: "धन्यवाद। आपके सुधार सहेज लिए गए हैं।" },
  rmTitle: { en: "Remove your details?", hi: "अपनी जानकारी हटवानी है?" },
  rmBody: { en: "Your name and everything else about you will be removed: nickname, dates, place, gotra, mool, photo, notes, your number and any memories added about you. A blank card called “Private person” stays in the tree in your place, so that your family’s lines stay correct. This cannot be undone. If you change your mind later, ask your relative to add you again.", hi: "आपका नाम और आपके बारे में सब कुछ हटा दिया जाएगा: घर का नाम, तारीख़ें, जगह, गोत्र, मूल, फ़ोटो, टिप्पणी, आपका नंबर और आपके बारे में जोड़ी गई यादें। आपकी जगह वंशावली में “निजी व्यक्ति” नाम का एक ख़ाली कार्ड रहेगा, ताकि परिवार की कड़ियाँ सही बनी रहें। यह वापस नहीं हो सकता। बाद में मन बदले तो अपने रिश्तेदार से दोबारा जुड़वा लीजिए।" },
  rmYes: { en: "Yes, remove my details", hi: "हाँ, मेरी जानकारी हटा दीजिए" },
  removed: { en: "Done. Your details have been removed.", hi: "हो गया। आपकी जानकारी हटा दी गई है।" },
  removedBody: { en: (n: string) => `The tree now shows a blank card, “${n}”, in your place. Nothing else about you is kept. Your relative has been told that you asked for this.`, hi: (n: string) => `वंशावली में आपकी जगह अब “${n}” नाम का ख़ाली कार्ड है। आपके बारे में और कुछ नहीं रखा गया है। आपके रिश्तेदार को बता दिया गया है कि आपने यह कहा।` },
  join: { en: "Add your own branch", hi: "अपनी शाखा जोड़िए" },
  joinBody: { en: "Many families find that everyone remembers a different part. If you would like, add your own side (your wife’s or husband’s family, your children) in a few minutes. It is free.", hi: "अक्सर हर किसी को परिवार का अलग हिस्सा याद होता है। चाहें तो अपनी तरफ़ का हिस्सा (पत्नी या पति का परिवार, बच्चे) कुछ मिनट में जोड़ दीजिए। यह निःशुल्क है।" },
  joinBtn: { en: "Add my family", hi: "अपना परिवार जोड़िए" },
  who: { en: (by: string) => `Who holds this: the site PAAG Foundation, and ${by}, who made this tree. We do not sell or share it. How we protect it:`, hi: (by: string) => `यह जानकारी किसके पास है: साइट PAAG Foundation, और ${by}, जिन्होंने यह वंशावली बनाई। हम इसे बेचते या किसी को देते नहीं। हम इसे कैसे सुरक्षित रखते हैं:` },
  privacy: { en: "Privacy page", hi: "निजता (Privacy)" },
  question: { en: "A question or a complaint:", hi: "कोई सवाल या शिकायत:" },
  invalid: { en: "This link is not valid any more. If you would like to see or change what is recorded about you, please ask the person who sent it to send you a new one.", hi: "यह लिंक अब चालू नहीं है। अपने बारे में लिखा देखना या बदलना हो तो जिन्होंने भेजा था उनसे नया लिंक भेजने को कहिए।" },
  err: { en: "Something went wrong. Please try again.", hi: "कुछ गड़बड़ हुई। कृपया फिर कोशिश कीजिए।" },
  loading: { en: "Loading…", hi: "खुल रहा है…" },
} as const;

/** What a living relative sees when they open the personal link their relative sent: no sign-in, in their own language, in large type. */
export function EntryClient({ treeId, secret, contact }: { treeId: string; secret: string; contact: string }) {
  const [lang, setLang] = useState<Lang>("hi");
  const [data, setData] = useState<Data | null | undefined>();
  const [mode, setMode] = useState<"view" | "edit" | "remove">("view");
  const [note, setNote] = useState<"" | "ok" | "fix">("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});
  const tx = <K extends keyof typeof T>(k: K) => T[k][lang] as never as string;

  useEffect(() => { try { setLang(navigator.language?.toLowerCase().startsWith("en") ? "en" : "hi"); } catch { /* keep Hindi */ } }, []);
  useEffect(() => {
    fetch(`/api/entry/${encodeURIComponent(treeId)}?n=${encodeURIComponent(secret)}`, { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((j) => setData(j)).catch(() => setData(null));
  }, [treeId, secret]);

  const post = async (body: Record<string, unknown>) => {
    setBusy(true); setErr("");
    try {
      const res = await fetch(`/api/entry/${encodeURIComponent(treeId)}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ n: secret, ...body }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) { setErr(j.error ?? tx("err")); return null; }
      return j as { person?: View; removed?: boolean };
    } catch { setErr(tx("err")); return null; } finally { setBusy(false); }
  };
  const startEdit = (p: View) => { setForm({ name_roman: p.name_roman, name_dev: p.name_dev ?? "", nickname: p.nickname ?? "", birth: p.birth ?? "", place: p.place ?? "", gotra: p.gotra ?? "", mool: p.mool ?? "" }); setErr(""); setMode("edit"); };

  const shell = (children: React.ReactNode) => (
    <main className="mx-auto min-h-dvh max-w-xl px-4 pb-16 pt-5" lang={lang === "hi" ? "hi" : "en"}>
      <header className="mb-5 flex items-center justify-between">
        <div className="flex items-center gap-2"><PaagMark className="size-9" /><span className="text-sm font-semibold tracking-wide text-terracotta">PAAG FOUNDATION</span></div>
        <div role="radiogroup" aria-label="Language" className="flex h-10 overflow-hidden rounded-full border text-sm font-medium">
          {([["en", "EN"], ["hi", "हि"]] as const).map(([v, s]) => <button key={v} type="button" role="radio" aria-checked={lang === v} onClick={() => setLang(v)} className={`min-w-12 px-3 ${lang === v ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground"}`}>{s}</button>)}
        </div>
      </header>
      {children}
    </main>
  );

  if (data === undefined) return shell(<p className="grid place-items-center py-20 text-muted-foreground"><Loader2 className="size-6 animate-spin" /><span className="sr-only">{tx("loading")}</span></p>);
  if (!data) return shell(<p className="rounded-2xl border bg-card p-5 text-[17px] leading-relaxed">{tx("invalid")}</p>);

  const footer = (by: string) => (
    <div className="mt-8 space-y-2 border-t pt-4 text-sm leading-relaxed text-muted-foreground">
      <p className="flex gap-2"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-green-700" /><span>{(T.who[lang] as (b: string) => string)(by)} <Link href="/privacy" className="font-medium underline">{tx("privacy")}</Link></span></p>
      {contact && <p>{tx("question")} <a className="underline" href={`mailto:${contact}`}>{contact}</a></p>}
    </div>
  );
  const join = (
    <section className="mt-6 rounded-2xl border border-primary/25 bg-primary/5 p-4">
      <h2 className="font-display text-lg font-semibold">{tx("join")}</h2>
      <p className="mt-1 text-[16px] leading-relaxed text-muted-foreground">{tx("joinBody")}</p>
      <Button asChild className="mt-3 h-12 w-full text-[16px]"><Link href="/build">{tx("joinBtn")}</Link></Button>
    </section>
  );

  if ("removed" in data) return shell(<>
    <section className="rounded-2xl border bg-card p-5">
      <h1 className="flex items-center gap-2 font-display text-2xl font-semibold"><Check className="size-6 text-green-700" /> {tx("removed")}</h1>
      <p className="mt-2 text-[17px] leading-relaxed">{(T.removedBody[lang] as (n: string) => string)(lang === "hi" ? data.number.replace("Private person", "निजी व्यक्ति") : data.number)}</p>
    </section>
    {join}{footer(data.by)}
  </>);

  const p = data.person;
  const first = p.name_roman.split(" ")[0] ?? "";
  const rows: [string, string | undefined][] = [[tx("name"), p.name_roman], [tx("dev"), p.name_dev], [tx("nick"), p.nickname], [tx("born"), p.birth], [tx("place"), p.place], [tx("gotra"), p.gotra], [tx("mool"), p.mool], [tx("notes"), p.notes]];
  const input = "mt-1 h-12 w-full rounded-lg border bg-background px-3 text-[17px]";
  const done = note === "ok" ? tx("thanksOk") : note === "fix" ? tx("thanksFix") : "";

  return shell(<>
    <h1 className="font-display text-2xl font-semibold leading-snug">{(T.hello[lang] as (n: string, b: string, f?: boolean) => string)(first, data.by.split(" ")[0] ?? "", data.by_female)}</h1>
    <p className="mt-2 text-[17px] leading-relaxed text-muted-foreground">{tx("intro")}</p>

    {mode === "edit" ? (
      <form className="mt-4 space-y-3 rounded-2xl border bg-card p-4" onSubmit={async (e) => { e.preventDefault(); const j = await post({ action: "update", edit: form }); if (j) { if (j.person) setData({ ...data, person: j.person, response: "updated" }); setNote("fix"); setMode("view"); } }}>
        {([["name_roman", "name"], ["name_dev", "dev"], ["nickname", "nick"], ["birth", "born"], ["place", "place"], ["gotra", "gotra"], ["mool", "mool"]] as const).map(([k, l]) => (
          <label key={k} className="block text-[15px] font-medium">{tx(l)}
            <input value={form[k] ?? ""} onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))} inputMode={k === "birth" ? "numeric" : undefined} lang={k === "name_dev" ? "hi" : undefined} className={input} />
            {k === "birth" && <span className="text-xs font-normal text-muted-foreground">{tx("birthHelp")}</span>}
          </label>
        ))}
        {err && <p role="alert" className="text-sm text-terracotta">{err}</p>}
        <div className="flex gap-2"><Button type="submit" disabled={busy} className="h-12 flex-1 text-[16px]">{busy ? <Loader2 className="animate-spin" /> : null} {tx("save")}</Button><Button type="button" variant="outline" className="h-12 text-[16px]" onClick={() => setMode("view")}>{tx("cancel")}</Button></div>
      </form>
    ) : (
      <section className="mt-4 rounded-2xl border bg-card p-4">
        <dl className="divide-y">{rows.filter(([, v]) => v).map(([k, v]) => <div key={k} className="grid grid-cols-[8.5rem_1fr] gap-2 py-2 text-[17px]"><dt className="text-muted-foreground">{k}</dt><dd className="break-words font-medium">{v}</dd></div>)}</dl>
        {(p.hasPhoto || p.phone_hint) && <div className="mt-2 space-y-1 border-t pt-2 text-sm text-muted-foreground">{p.hasPhoto && <p>{tx("photo")}</p>}{p.phone_hint && <p>{(T.phone[lang] as (h: string) => string)(p.phone_hint)}</p>}</div>}
      </section>
    )}

    {mode === "view" && (
      <>
        <p className="mt-4 rounded-xl bg-secondary/60 px-4 py-3 text-[15px] leading-relaxed">{(T.calm[lang] as () => string)()}</p>
        {done && <p role="status" className="mt-3 flex items-center gap-2 rounded-xl bg-green-50 px-4 py-3 text-[16px] font-medium text-green-900"><Check className="size-5" /> {done}</p>}
        {err && <p role="alert" className="mt-3 text-sm text-terracotta">{err}</p>}
        <div className="mt-4 space-y-2.5">
          <Button disabled={busy} variant="outline" className="h-14 w-full text-[17px]" onClick={async () => { if (await post({ action: "confirm" })) { setNote("ok"); setData({ ...data, response: "confirmed" }); } }}>{busy ? <Loader2 className="animate-spin" /> : <Check />} {tx("ok")}</Button>
          <Button variant="outline" className="h-14 w-full text-[17px]" onClick={() => startEdit(p)}><PencilLine /> {tx("fix")}</Button>
          <Button variant="outline" className="h-12 w-full text-[16px] text-terracotta" onClick={() => { setErr(""); setMode("remove"); }}><Trash2 /> {tx("remove")}</Button>
        </div>
      </>
    )}

    {mode === "remove" && (
      <section role="alertdialog" aria-label={tx("rmTitle")} className="mt-4 space-y-3 rounded-2xl border border-terracotta/40 bg-card p-4">
        <h2 className="font-display text-lg font-semibold">{tx("rmTitle")}</h2>
        <p className="text-[16px] leading-relaxed">{tx("rmBody")}</p>
        {err && <p role="alert" className="text-sm text-terracotta">{err}</p>}
        <div className="flex flex-col gap-2">
          <Button disabled={busy} variant="destructive" className="h-12 text-[16px]" onClick={async () => { const j = await post({ action: "remove" }); if (j?.removed) { const r = await fetch(`/api/entry/${encodeURIComponent(treeId)}?n=${encodeURIComponent(secret)}`, { cache: "no-store" }); setData(r.ok ? await r.json() : { by: data.by, removed: true, number: "Private person" }); } }}>{busy ? <Loader2 className="animate-spin" /> : <Trash2 />} {tx("rmYes")}</Button>
          <Button variant="outline" className="h-12 text-[16px]" onClick={() => setMode("view")}>{tx("cancel")}</Button>
        </div>
      </section>
    )}
    {mode !== "remove" && join}
    {footer(data.by)}
  </>);
}

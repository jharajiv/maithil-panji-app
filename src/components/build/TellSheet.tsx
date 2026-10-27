"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Check, Copy, Loader2, MessageCircle } from "lucide-react";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { noticeMessage, type NoticeFrom, type NoticeState } from "@/lib/notice";
import { track } from "@/lib/track";
import type { Lang } from "@/lib/hi";
import type { NoticesState } from "./useNotices";

const T = {
  title: { en: "Tell your relatives", hi: "अपने रिश्तेदारों को बताइए" },
  intro: {
    en: "These living relatives are in your tree. A short WhatsApp message from you, with a private link, lets each of them see what you wrote, correct it, or have it removed. It is kind, and it often brings them in to add their own branch.",
    hi: "आपकी वंशावली में ये जीवित रिश्तेदार हैं। आपके नाम से एक छोटा WhatsApp संदेश, एक निजी लिंक के साथ, हर किसी को दिखाता है कि आपने क्या लिखा है। वे चाहें तो सुधार सकते हैं या हटवा सकते हैं। यह अच्छा तरीका है, और अक्सर वे अपनी शाखा जोड़ने भी आ जाते हैं।",
  },
  silence: {
    en: "The message tells them no reply is needed if all is fine, and that they can correct or remove it themselves.",
    hi: "संदेश में लिखा रहता है कि अगर सब ठीक है तो जवाब देने की ज़रूरत नहीं; कुछ ग़लत हो तो वे खुद सुधार या हटा सकते हैं।",
  },
  save: { en: "Save your tree online first: the personal links are made on our server, so they work on any phone.", hi: "पहले अपनी वंशावली ऑनलाइन सहेजिए: निजी लिंक हमारे सर्वर पर बनते हैं, इसलिए हर फ़ोन पर चलते हैं।" },
  saveBtn: { en: "Save online", hi: "ऑनलाइन सहेजिए" },
  none: { en: "No living relatives to tell yet.", hi: "अभी बताने के लिए कोई जीवित रिश्तेदार नहीं है।" },
  tell: { en: "Tell", hi: "बताइए" }, again: { en: "Send again", hi: "फिर भेजिए" },
  msg: { en: "Your message (you can change it)", hi: "आपका संदेश (आप बदल सकते हैं)" },
  wa: { en: "Send on WhatsApp", hi: "WhatsApp पर भेजिए" }, copy: { en: "Copy message", hi: "संदेश कॉपी कीजिए" }, copied: { en: "Copied", hi: "कॉपी हो गया" },
  lang: { en: "Message language", hi: "संदेश की भाषा" },
  renew: { en: "Sending again makes a new link, and the earlier link stops working.", hi: "फिर भेजने पर नया लिंक बनता है और पहले वाला लिंक बंद हो जाता है।" },
  fail: { en: "Could not make the link.", hi: "लिंक नहीं बन सका।" },
} as const;
const STATE: Record<NoticeState, { en: string; hi: string; tone: string }> = {
  none: { en: "Not told yet", hi: "अभी बताया नहीं", tone: "bg-amber-100 text-amber-900" },
  told: { en: "Told, no reply yet", hi: "बताया, अभी जवाब नहीं", tone: "bg-secondary text-foreground" },
  confirmed: { en: "Said it is correct", hi: "कहा: सब सही है", tone: "bg-green-100 text-green-900" },
  updated: { en: "Corrected their details", hi: "अपनी जानकारी सुधारी", tone: "bg-green-100 text-green-900" },
  removed: { en: "Asked to be Private", hi: "निजी रखने को कहा", tone: "bg-secondary text-foreground" },
};
const ago = (iso: string | undefined, lang: Lang) => {
  if (!iso) return "";
  const d = Math.floor(Math.max(0, Date.now() - new Date(iso).getTime()) / 86_400_000);
  return lang === "hi" ? (d < 1 ? "आज" : `${d} दिन पहले`) : d < 1 ? "today" : d === 1 ? "yesterday" : `${d} days ago`;
};
interface Draft { link: string; text: string; lang: Lang }

/** The creator's list of living relatives: tell each one in your own words, from your own WhatsApp, with a private link to their entry. */
export function TellSheet({ open, onClose, lang, notices, saveHref, from }: { open: boolean; onClose: () => void; lang: Lang; notices: NoticesState; saveHref: string; from?: NoticeFrom }) {
  const t = (k: keyof typeof T) => T[k][lang];
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [draft, setDraft] = useState<Record<string, Draft>>({});
  const [copied, setCopied] = useState<string | null>(null);
  const reload = notices.reload;
  useEffect(() => { if (open) void reload(); }, [open, reload]);

  const start = async (id: string) => {
    setBusy(id); setErr("");
    const r = await notices.make(id);
    setBusy(null);
    const p = notices.people.find((x) => x.person.id === id)?.person;
    if ("error" in r || !p) { setErr("error" in r ? r.error : t("fail")); return; }
    const link = `${location.origin}${r.path}`;
    setDraft((d) => ({ ...d, [id]: { link, lang, text: noticeMessage(p, link, lang, from) } }));
  };
  const switchLang = (id: string, l: Lang) => {
    const p = notices.people.find((x) => x.person.id === id)?.person; const d = draft[id];
    if (p && d) setDraft((x) => ({ ...x, [id]: { ...d, lang: l, text: noticeMessage(p, d.link, l, from) } }));
  };
  const copy = async (id: string, text: string) => { try { await navigator.clipboard.writeText(text); setCopied(id); setTimeout(() => setCopied((c) => (c === id ? null : c)), 2000); } catch { /* ignore */ } };

  return (
    <Sheet open={open} onClose={onClose} title={t("title")}>
      <div className="space-y-3" lang={lang === "hi" ? "hi" : undefined}>
        <h2 className="font-display text-xl font-semibold">{t("title")}</h2>
        <p className="text-[15px] leading-relaxed text-muted-foreground">{t("intro")}</p>
        <p className="rounded-lg bg-secondary/60 px-3 py-2 text-sm">{t("silence")}</p>
        {!notices.saved && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm">
            <p>{t("save")}</p>
            <Button asChild size="sm" className="mt-2"><Link href={saveHref} onClick={() => track("save_card_clicked")}>{t("saveBtn")}</Link></Button>
          </div>
        )}
        {err && <p role="alert" className="text-sm text-terracotta">{err}</p>}
        {notices.people.length === 0 ? <p className="text-sm text-muted-foreground">{t("none")}</p> : (
          <ul className="divide-y">
            {notices.people.map(({ person, item, state }) => {
              const d = draft[person.id];
              const s = STATE[state];
              return (
                <li key={person.id} className="space-y-2 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[16px] font-medium">{person.name_roman}</div>
                      <span className={`mt-0.5 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${s.tone}`}>{s[lang]}{state === "told" ? ` · ${ago(item?.sent_at, lang)}` : state === "none" ? "" : item?.responded_at ? ` · ${ago(item.responded_at, lang)}` : ""}</span>
                    </div>
                    {state !== "removed" && !d && <Button size="sm" variant={state === "none" ? "default" : "outline"} disabled={!notices.saved || busy === person.id} onClick={() => start(person.id)} className="h-11 shrink-0">{busy === person.id ? <Loader2 className="animate-spin" /> : <MessageCircle />} {state === "none" ? `${t("tell")} ${person.name_roman.split(" ")[0]}` : t("again")}</Button>}
                  </div>
                  {d && (
                    <div className="space-y-2 rounded-xl border bg-background p-3">
                      <div role="radiogroup" aria-label={t("lang")} className="flex h-9 w-fit overflow-hidden rounded-full border text-sm font-medium">
                        {([["en", "English"], ["hi", "हिन्दी"]] as const).map(([v, label]) => <button key={v} type="button" role="radio" aria-checked={d.lang === v} onClick={() => switchLang(person.id, v)} className={`px-3 ${d.lang === v ? "bg-primary text-primary-foreground" : "bg-card text-muted-foreground"}`}>{label}</button>)}
                      </div>
                      <label className="block text-xs font-medium text-muted-foreground">{t("msg")}
                        <textarea value={d.text} onChange={(e) => setDraft((x) => ({ ...x, [person.id]: { ...d, text: e.target.value } }))} rows={7} className="mt-1 w-full rounded-lg border bg-card p-2.5 text-[15px] leading-relaxed text-foreground" lang={d.lang === "hi" ? "hi" : "en"} />
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <a onClick={() => track("invite_shared")} target="_blank" rel="noopener noreferrer" href={`https://wa.me/${person.whatsapp ? person.whatsapp.replace("+", "") : ""}?text=${encodeURIComponent(d.text)}`} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#25D366] px-4 text-[15px] font-medium text-white"><MessageCircle className="size-5" /> {t("wa")}</a>
                        <Button variant="outline" className="h-11" onClick={() => copy(person.id, d.text)}>{copied === person.id ? <Check /> : <Copy />} {copied === person.id ? t("copied") : t("copy")}</Button>
                      </div>
                      {state !== "none" && <p className="text-xs text-muted-foreground">{t("renew")}</p>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </Sheet>
  );
}

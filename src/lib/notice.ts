/**
 * "Tell your relative". Whoever adds a living relative to a tree can send that relative a personal link from their own WhatsApp.
 * The relative sees exactly what is recorded about them and can confirm it, correct it or ask to be shown as "Private" (see private.ts).
 * The message comes from the person who made the tree, in their name, because that is who the relative trusts.
 * The message is an awareness note: no reply is needed if all is well; the link keeps working so the relative can correct or remove it at any
 * time. No answer is shown as "told, no reply yet" — it is never counted as "confirmed".
 */
import { applyOps, type DFamily, type DPerson } from "./family";
import { isLiving } from "./living";
import { isPrivate } from "./private";
import { resolveRef } from "./bulk";
import { type Mail } from "./mail";

export const REMIND_AFTER_DAYS = 7;

/** living, named, not the person making the tree, not already private */
export const tellable = (p: DPerson): boolean => !p.placeholder && !isPrivate(p) && !p.is_me && !!p.name_roman?.trim() && isLiving(p);

export type NoticeState = "none" | "told" | "confirmed" | "updated" | "removed";
export const stateOf = (n?: { sent_at?: string; response?: string } | null): NoticeState => (!n ? "none" : n.response === "removed" ? "removed" : n.response === "updated" ? "updated" : n.response === "confirmed" ? "confirmed" : n.sent_at ? "told" : "none");

/* ───────── the WhatsApp message (from the creator, in their voice) ───────── */

const firstName = (p: DPerson) => (p.name_roman.trim().split(/\s+/)[0] ?? "");
/** who is writing: the person who made the tree (first name; and whether to use feminine Hindi verbs) */
export interface NoticeFrom { name: string; female?: boolean }
/** the creator of a tree, from the card marked “me” */
export const noticeFrom = (f: DFamily): NoticeFrom | undefined => { const m = f.persons.find((p) => p.is_me); return m?.name_roman?.trim() ? { name: m.name_roman.trim().split(/\s+/)[0]!, female: m.gender === "female" } : undefined; };
export function noticeMessage(p: DPerson, link: string, lang: "en" | "hi", from?: NoticeFrom): string {
  const first = firstName(p);
  const who = from?.name.trim();
  if (lang === "hi") {
    const f = from?.female;
    return `नमस्ते ${first} जी! मैं${who ? ` ${who}` : ""}। मैं हमारी वंशावली बना ${f ? "रही" : "रहा"} हूँ और उसमें मैंने आपका नाम भी लिखा है, इसलिए आपको बता ${f ? "रही" : "रहा"} हूँ, ताकि आपको पता रहे। मैंने आपके बारे में क्या लिखा है, वह इस लिंक पर देख सकते हैं:\n${link}\nअगर सब ठीक है और कोई दिक़्क़त नहीं है, तो जवाब देने की ज़रूरत नहीं है। कुछ ग़लत लगे तो वहीं से सुधार दीजिए, या अपनी जानकारी हटा दीजिए। जब चाहें बदल सकते हैं।`;
  }
  return `Namaste ${first}!${who ? ` It’s ${who}.` : ""} I’m putting together our family tree on PAAG Foundation, a free site for Maithil families, and I’ve written your name in it, so I wanted you to know. You can see what I’ve written about you here:\n${link}\nIf all is well, you don’t need to reply. This is just so you’re aware. If anything is wrong, you can correct it or remove your details from the same link, any time.`;
}

/* ───────── what the relative sees ───────── */

export interface EntryView {
  name_roman: string; name_dev?: string; nickname?: string; birth?: string; place?: string; gotra?: string; mool?: string; notes?: string;
  /** the saved WhatsApp number, hidden except the last digits */ phone_hint?: string;
  hasPhoto: boolean;
}
export function entryView(p: DPerson): EntryView {
  return {
    name_roman: p.name_roman, name_dev: p.name_dev, nickname: p.nickname, birth: p.birth, place: p.place, gotra: p.gotra?.roman, mool: p.mool?.roman, notes: p.notes,
    phone_hint: p.whatsapp ? `•••• ${p.whatsapp.slice(-3)}` : undefined, hasPhoto: !!p.photo,
  };
}

/** what the relative may change themselves */
export interface EntryEdit { name_roman?: string; name_dev?: string; nickname?: string; birth?: string; place?: string; gotra?: string; mool?: string }
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : undefined);
export function cleanEdit(raw: unknown): EntryEdit | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Nothing to change." };
  const o = raw as Record<string, unknown>;
  const out: EntryEdit = {};
  const name = text(o.name_roman, 80);
  if (name !== undefined) { if (!name) return { error: "Your name cannot be empty. To remove your details, use “Remove my details”." }; out.name_roman = name; }
  for (const [k, max] of [["name_dev", 80], ["nickname", 40], ["place", 120], ["gotra", 80], ["mool", 80]] as const) { const v = text(o[k], max); if (v !== undefined) out[k] = v; }
  const birth = text(o.birth, 10);
  if (birth !== undefined) { if (birth && !/^\d{4}(-\d{2}-\d{2})?$/.test(birth)) return { error: "Please write the birth date as a year (1958) or 1958-03-14." }; out.birth = birth; }
  return Object.keys(out).length ? out : { error: "Nothing to change." };
}

/** apply the relative's own corrections to their card (and to nobody else) */
export function applyEdit(f: DFamily, id: string, e: EntryEdit): { family: DFamily; changed: boolean } {
  const p = f.persons.find((x) => x.id === id);
  if (!p || isPrivate(p)) return { family: f, changed: false };
  const set: Record<string, unknown> = {};
  for (const k of ["name_roman", "name_dev", "nickname", "birth", "place"] as const) if (e[k] !== undefined) set[k] = e[k];
  if (e.gotra !== undefined) set.gotra = e.gotra ? resolveRef("gotra", e.gotra) : null;
  if (e.mool !== undefined) set.mool = e.mool ? resolveRef("mool", e.mool, (set.gotra as { id?: string } | null | undefined)?.id ?? p.gotra?.id) : null;
  const { family } = applyOps(f, [{ op: "update_person", id, set: set as never }]);
  return { family, changed: JSON.stringify(family) !== JSON.stringify(f) };
}

/* ───────── emails to the creator ───────── */

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "https://paag.org.in").replace(/\/$/, "");

export function removedMail(to: string, ownerName: string, number: number): Mail {
  const link = `${site()}/app`;
  const first = ownerName.split(" ")[0] || "there";
  return {
    to, subject: "A relative asked to be shown as Private in your family tree",
    text: `Namaste ${first},\n\nA relative you told about your family tree asked for their details to be removed. Their card stays in the tree so your family structure is still right, but it now reads “Private person ${number}” and holds nothing else. Nothing is wrong: it is simply their choice, and it is final, so their details cannot be put back.\n\nYour tree: ${link}\n\nPAAG Foundation`,
    html: `<p>Namaste ${esc(first)},</p><p>A relative you told about your family tree asked for their details to be removed. Their card stays in the tree so your family structure is still right, but it now reads <strong>“Private person ${number}”</strong> and holds nothing else. Nothing is wrong: it is simply their choice, and it is final, so their details cannot be put back.</p><p><a href="${link}">Open your tree</a></p><p>PAAG Foundation</p>`,
  };
}

export function reminderMail(to: string, ownerName: string, waiting: number): Mail {
  const link = `${site()}/app`;
  const first = ownerName.split(" ")[0] || "there";
  const many = waiting === 1 ? "one relative has" : `${waiting} relatives have`;
  return {
    to, subject: waiting === 1 ? "One relative has not seen your message yet" : `${waiting} relatives have not seen your message yet`,
    text: `Namaste ${first},\n\nA week ago you told your family about the tree you are building, and ${many} not answered. They do not have to: the message said no reply is needed if all is well. If you would like to be sure they saw it, a short nudge on WhatsApp helps. Open your tree and tap “Tell your relatives” to see who is waiting.\n\n${link}\n\nThis is the only reminder we send about it.\n\nPAAG Foundation`,
    html: `<p>Namaste ${esc(first)},</p><p>A week ago you told your family about the tree you are building, and ${many} not answered. They do not have to: the message said no reply is needed if all is well. If you would like to be sure they saw it, a short nudge on WhatsApp helps. Open your tree and tap <strong>“Tell your relatives”</strong> to see who is waiting.</p><p><a href="${link}">Open your tree</a></p><p style="color:#666;font-size:13px">This is the only reminder we send about it.</p><p>PAAG Foundation</p>`,
  };
}

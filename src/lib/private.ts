/**
 * The Private card. When a living relative asks to be removed, the family structure must stay right (who is whose father, brother, wife),
 * so the card is not deleted: it is emptied. What is left is the position in the tree, the gender (the tree needs it to tell a father from a
 * mother) and the name "Private person 1". Everything else about the person goes: name, nickname, Devanagari name, dates, place, gotra, mool,
 * photo, notes, WhatsApp number, links to other trees; and the person's name is wiped from the short notes other people carry
 * ("husband: …"). Only the server does this (a browser can never switch the flag on or off).
 */
import type { DFamily, DPerson } from "./family";

export const isPrivate = (p: Pick<DPerson, "private">) => p.private === true;

const labelEn = (n: number) => `Private person ${n}`;
const labelHi = (n: number) => `निजी व्यक्ति ${n}`;

/** the next free number: Private person 1, 2, 3 … (numbers are never reused, even after a card is deleted) */
export function nextPrivateNumber(f: DFamily): number {
  let max = 0;
  for (const p of f.persons) { const m = /^Private person (\d+)$/.exec(p.name_roman); if (m) max = Math.max(max, Number(m[1])); }
  return max + 1;
}

/** the emptied card (same id and flags, so the structure and any open questions about the position stay as they were) */
export function blankCard(p: DPerson, n: number): DPerson {
  return { id: p.id, name_roman: labelEn(n), name_dev: labelHi(n), gender: p.gender, status: "living", placeholder: true, private: true, flags: { ...p.flags } };
}

/** every way the person's name appears in someone else's free text */
const namesOf = (p: DPerson) => [p.name_roman, p.name_dev, p.nickname].map((x) => x?.trim() ?? "").filter((x) => x.length >= 3);
function redact(text: string | undefined, names: string[], by: string): string | undefined {
  if (!text) return text;
  let out = text;
  for (const n of names) out = out.replace(new RegExp(n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), by);
  return out;
}

/** make one person a Private card: returns the new family, and what the person's old links pointed to (so the other trees can be cleaned) */
export function makePrivate(f: DFamily, id: string): { family: DFamily; ok: boolean; number: number; links: NonNullable<DPerson["links"]> } {
  const who = f.persons.find((p) => p.id === id);
  if (!who || who.private || who.is_me) return { family: f, ok: false, number: 0, links: [] };
  const next = structuredClone(f);
  const number = nextPrivateNumber(next);
  const names = namesOf(who);
  next.persons = next.persons.map((p) => {
    if (p.id === id) return blankCard(p, number);
    // the same name written inside another person's notes
    if (names.length && (p.notes || p.married_to)) return { ...p, notes: redact(p.notes, names, labelEn(number)), married_to: redact(p.married_to, names, labelEn(number)) };
    return p;
  });
  return { family: next, ok: true, number, links: who.links ?? [] };
}

/**
 * A browser may not make someone private, undo it, or put details back on a private card: every card that is private in the stored
 * tree stays exactly as stored (the browser may still delete the card), and a "private" flag that the stored tree does not have is dropped.
 */
export function keepPrivate(next: DFamily, stored: DFamily): void {
  const was = new Map(stored.persons.filter((p) => p.private).map((p) => [p.id, p]));
  next.persons = next.persons.map((p) => {
    const keep = was.get(p.id);
    if (keep) return { ...keep, flags: { ...keep.flags, ...p.flags }, ...(p.is_me ? { is_me: true } : {}) };
    if (p.private) { const { private: _x, ...rest } = p; void _x; return rest; }
    return p;
  });
}

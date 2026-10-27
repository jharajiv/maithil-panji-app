/** The Private card and the notice helpers (pure logic) */
import assert from "node:assert/strict";
import { applyOps, emptyFamily, fillStock, toFamilyData, type DFamily } from "../src/lib/family";
import { keepPrivate, makePrivate, nextPrivateNumber } from "../src/lib/private";
import { applyEdit, cleanEdit, entryView, noticeMessage, stateOf, tellable } from "../src/lib/notice";
import { sanitizeFamily } from "../src/lib/sanitize";

const fam = applyOps(emptyFamily(), [
  { op: "add_person", ref: "gf", name_roman: "Shivnath Jha", gender: "male", birth: "1920", death: "1995", gotra: { roman: "Shandilya" }, mool: { roman: "Sarisab" } },
  { op: "add_person", ref: "dad", name_roman: "Mohan Jha", gender: "male", birth: "1950", status: "living", relation: { type: "child_of", to: "gf" } },
  { op: "add_person", ref: "me", name_roman: "Rohan Jha", gender: "male", birth: "1980", relation: { type: "child_of", to: "dad" } },
  { op: "add_person", ref: "unc", name_roman: "Ramesh Jha", name_dev: "रमेश झा", nickname: "Munna", gender: "male", birth: "1955-03-14", status: "living", place: "Darbhanga", notes: "Teaches maths", whatsapp: "+919800000001", photo: "data:image/png;base64,AAAA", relation: { type: "child_of", to: "gf" } },
  { op: "add_person", ref: "sis", name_roman: "Sita Jha", gender: "female", birth: "1983", relation: { type: "child_of", to: "dad" } },
]).family;
const id = (name: string) => fam.persons.find((p) => p.name_roman === name)!.id;
const withMarried: DFamily = { ...fam, persons: fam.persons.map((p) => (p.name_roman === "Sita Jha" ? { ...p, married_to: "Ramesh Jha, Darbhanga", notes: "Sita met MUNNA often" } : p.name_roman === "Ramesh Jha" ? { ...p, links: [{ tree: "other", person: "p9", at: "2026-01-01" }] } : p)) };
const unc = id("Ramesh Jha");

// who can be told
assert.equal(tellable(withMarried.persons.find((p) => p.id === unc)!), true);
assert.equal(tellable(withMarried.persons.find((p) => p.name_roman === "Shivnath Jha")!), false, "deceased");
assert.equal(tellable(withMarried.persons.find((p) => p.is_me)!), false, "the person making the tree");
assert.equal(stateOf(undefined), "none"); assert.equal(stateOf({ sent_at: "x" }), "told"); assert.equal(stateOf({ sent_at: "x", response: "confirmed" }), "confirmed");

// the message comes from the creator and carries the "no answer = fine" line, in both languages
const msgEn = noticeMessage(withMarried.persons.find((p) => p.id === unc)!, "https://paag.org.in/entry/t?n=abc", "en", { name: "Rohan" });
assert.match(msgEn, /^Namaste Ramesh!/); assert.match(msgEn, /It’s Rohan\./); assert.match(msgEn, /I’m putting together our family tree/); assert.match(msgEn, /I’ve written your name in it/); assert.match(msgEn, /you don’t need to reply/); assert.ok(!/take it that/.test(msgEn)); assert.match(msgEn, /entry\/t\?n=abc/); assert.ok(!/PAAG Foundation will/.test(msgEn));
const msgHi = noticeMessage(withMarried.persons.find((p) => p.id === unc)!, "https://x/y", "hi", { name: "Rohan" });
assert.match(msgHi, /नमस्ते Ramesh जी/); assert.match(msgHi, /मैं Rohan। मैं हमारी वंशावली बना रहा हूँ और उसमें मैंने आपका नाम भी लिखा है, इसलिए आपको बता रहा हूँ/); assert.match(msgHi, /जवाब देने की ज़रूरत नहीं है/); assert.ok(!/पन्ने|पन्ना|मान लूँगा/.test(msgHi));
assert.match(noticeMessage(withMarried.persons.find((p) => p.id === unc)!, "https://x/y", "hi", { name: "Sita", female: true }), /बना रही हूँ और उसमें मैंने आपका नाम भी लिखा है, इसलिए आपको बता रही हूँ/);

// what the relative sees: their own details, the number only as its last digits
const v = entryView(withMarried.persons.find((p) => p.id === unc)!);
assert.equal(v.nickname, "Munna"); assert.equal(v.phone_hint, "•••• 001"); assert.equal(v.hasPhoto, true); assert.ok(!JSON.stringify(v).includes("919800000001"));

// the relative's own corrections
assert.ok("error" in cleanEdit({ name_roman: "  " })); assert.ok("error" in cleanEdit({ birth: "14/03/1955" })); assert.ok("error" in cleanEdit({})); assert.ok("error" in cleanEdit(null));
const e = cleanEdit({ nickname: "Munna bhaiya <b>", place: "Madhubani", birth: "1955", gotra: "Kashyap" }); assert.ok(!("error" in e));
const ed = applyEdit(withMarried, unc, e as never);
assert.equal(ed.changed, true); const after = ed.family.persons.find((p) => p.id === unc)!;
assert.equal(after.nickname, "Munna bhaiya b"); assert.equal(after.place, "Madhubani"); assert.equal(after.birth, "1955"); assert.ok(after.gotra);
assert.equal(ed.family.persons.find((p) => p.name_roman === "Sita Jha")!.place, undefined, "nobody else's card changes");
assert.equal(applyEdit(withMarried, unc, {}).changed, false);

// making a person private: only the position, the gender and "Private person 1" are left
assert.equal(nextPrivateNumber(withMarried), 1);
const r = makePrivate(withMarried, unc);
assert.equal(r.ok, true); assert.equal(r.number, 1); assert.deepEqual(r.links, [{ tree: "other", person: "p9", at: "2026-01-01" }]);
const card = r.family.persons.find((p) => p.id === unc)!;
assert.deepEqual(Object.keys(card).sort(), ["flags", "gender", "id", "name_dev", "name_roman", "placeholder", "private", "status"]);
assert.equal(card.name_roman, "Private person 1"); assert.equal(card.name_dev, "निजी व्यक्ति 1"); assert.equal(card.gender, "male"); assert.equal(card.private, true);
assert.deepEqual(r.family.rels, withMarried.rels, "the family structure is untouched");
const sis = r.family.persons.find((p) => p.name_roman === "Sita Jha")!;
assert.equal(sis.married_to, "Private person 1, Darbhanga", "the name is wiped from others' notes"); assert.equal(sis.notes, "Sita met Private person 1 often", "also the nickname, whatever the case");
assert.ok(!JSON.stringify(r.family).includes("Ramesh") && !JSON.stringify(r.family).includes("Munna") && !JSON.stringify(r.family).includes("919800000001") && !JSON.stringify(r.family).includes("Teaches"));
assert.equal(withMarried.persons.find((p) => p.id === unc)!.name_roman, "Ramesh Jha", "the original is not changed");
assert.equal(makePrivate(r.family, unc).ok, false, "already private");
assert.equal(makePrivate(withMarried, withMarried.persons.find((p) => p.is_me)!.id).ok, false, "not yourself");
assert.equal(makePrivate(withMarried, "nope").ok, false);
assert.equal(nextPrivateNumber(r.family), 2, "the next card is number 2");
const two = makePrivate(r.family, id("Sita Jha")); assert.equal(two.family.persons.find((p) => p.id === id("Sita Jha"))!.name_roman, "Private person 2");

// nothing can put details back, and the card is skipped everywhere
assert.equal(applyEdit(r.family, unc, { place: "X" }).changed, false);
const ops = applyOps(r.family, [{ op: "update_person", id: unc, set: { name_roman: "Back Again", place: "Delhi", birth: "1950", gender: "female" } }]).family;
assert.deepEqual(ops.persons.find((p) => p.id === unc), card, "chat or editor commands cannot refill it");
const stockBlank = fillStock(r.family).family.persons.find((p) => p.id === unc)!; assert.equal(stockBlank.gotra, undefined, "the family gotra is not filled into a private card");
assert.equal(toFamilyData(r.family)!.persons.find((p) => p.person_id === unc)!.name_roman, "Private person 1", "shown by name in the tree, not as 'Name not known'");

// the browser cannot undo it, nor make anyone private
const back = structuredClone(r.family); back.persons = back.persons.map((p) => (p.id === unc ? { ...p, name_roman: "Ramesh Jha", place: "Darbhanga", private: undefined, placeholder: undefined } : p));
keepPrivate(back, r.family);
assert.deepEqual(back.persons.find((p) => p.id === unc), card, "the stored private card wins");
const forged = structuredClone(fam); forged.persons[0]!.private = true; keepPrivate(forged, fam); assert.equal(forged.persons[0]!.private, undefined, "a forged flag is dropped");
const gone = structuredClone(r.family); gone.persons = gone.persons.filter((p) => p.id !== unc); gone.rels = gone.rels.filter((x) => x.a !== unc && x.b !== unc); keepPrivate(gone, r.family); assert.ok(!gone.persons.some((p) => p.id === unc), "the creator may still delete the card");
// the flag survives the chat's sanitising (so chat edits stay blocked) 
assert.equal(sanitizeFamily(JSON.parse(JSON.stringify(r.family)))!.persons.find((p) => p.id === unc)!.private, true);
console.log("private ok");

/**
 * Bulk import of a Maithil Brahmin vanshavali (family genealogy) written in Hindi,
 * Hinglish or English. Parses the raw text with Claude into a structured list of
 * persons + relationships, then returns update operations the normal family
 * data model can apply.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { AgentDeps } from "./agent";
import { applyOps, emptyFamily, type DFamily, type FamilyMeta, type Op, type Gender, type PanjiRef } from "./family";

/**
 * Community names that mean the same thing as "Maithil Brahmin" — diaspora families
 * often use these alternate labels. The canonical form is stored; the original goes
 * into community_as_stated so the user's own wording is preserved.
 */
const COMMUNITY_ALIASES: Record<string, string> = {
  "maithil brahmin": "Maithil Brahmin",
  "maithili brahmin": "Maithil Brahmin",
  "mithilavasi brahmin": "Maithil Brahmin",
  "mithilawasi brahmin": "Maithil Brahmin",
  "mithila brahmin": "Maithil Brahmin",
  "मैथिल ब्राह्मण": "Maithil Brahmin",
  "मिथिलावासी ब्राह्मण": "Maithil Brahmin",
  "मिथिला ब्राह्मण": "Maithil Brahmin",
  "karna kayastha": "Karna Kayastha",
  "कर्ण कायस्थ": "Karna Kayastha",
};

/**
 * Hand-maintained map of mool spelling variants to their canonical Roman name and seed id.
 * Grows as we see real-world data. Common drifts (Jajwade → Jajiwala, etc.) land on the
 * right seed entry instead of being flagged as custom.
 */
const MOOL_ALIASES: { patterns: RegExp[]; roman: string; dev: string; id: string }[] = [
  { patterns: [/^jajwa+de?$/i, /^jajwade$/i, /^jajwar$/i, /^jajiwala$/i, /^jajivāla$/i], roman: "jajivāla", dev: "जजिवाल", id: "m_jajivāla" },
  { patterns: [/^sodarpur$/i, /^sodarapura$/i, /^sodarpura$/i], roman: "sodarapura", dev: "सोदरपुर", id: "m_sodarapura" },
  { patterns: [/^khauwal$/i, /^khauāla$/i, /^khauala$/i, /^khaual$/i], roman: "khauāla", dev: "खौआल", id: "m_khauāla" },
  { patterns: [/^karmaha$/i, /^karamahā$/i, /^karamaha$/i], roman: "karamahā", dev: "करमहा", id: "m_karamahā" },
  { patterns: [/^pali$/i, /^pālī$/i, /^palli$/i], roman: "pallī", dev: "पल्ली", id: "m_pallī" },
];

function normalizeCommunity(stated: string | undefined): { canonical?: string; stated?: string } {
  if (!stated) return {};
  const key = stated.trim().toLowerCase().replace(/\s+/g, " ");
  const canonical = COMMUNITY_ALIASES[key];
  return { canonical, stated: stated.trim() };
}

/** Canonicalize a mool when its spelling matches a known alias; otherwise mark it as custom for admin review. */
function canonicalizeMool(roman: string | undefined, dev: string | undefined): PanjiRef | undefined {
  if (!roman) return undefined;
  for (const entry of MOOL_ALIASES) {
    if (entry.patterns.some((rx) => rx.test(roman))) {
      return { id: entry.id, roman: entry.roman, dev: entry.dev };
    }
  }
  return { roman, ...(dev ? { dev } : {}), custom: true };
}

export interface ImportedPerson {
  ref: string;              // temporary id used within this import batch (e.g. "p1", "p2")
  name_roman: string;
  name_dev?: string;
  nickname?: string;        // pet / home name if distinct from the formal name
  honorific?: string;       // "Shri", "Shrimati", "Pandit", "Pt.", etc. — also a gender hint
  gender?: Gender;
  birth?: string;           // e.g. "1920" or "1958-03-14"
  death?: string;
  place?: string;           // current village / town where this person lives (or lived)
  /** Vedic patrilineal clan — e.g. Shandilya, Kashyapa, Vatsya. Inherits down the father line. */
  gotra?: string;
  gotra_dev?: string;       // Devanagari spelling when the source text uses it
  /** sub-lineage village identity — e.g. Sodarpur, Khauwal, Karmaha. Inherits down the father line. */
  mool?: string;
  mool_dev?: string;
  /** a husband's name and village for a daughter / sister married out, as one short note */
  married_to?: string;
  /** academic qualifications — e.g. "B.Sc., LL.B., BTC" or "M.Com., B.Com." */
  education?: string;
  /** profession / occupation — e.g. "Advocate", "Engineer", "Pandit" */
  profession?: string;
  /** birth order among siblings — "eldest", "second", "third", "fourth" (or the Devanagari form the source uses) */
  birth_order?: string;
  /** generation number the vanshavali explicitly places this person in (1 = earliest) */
  generation?: number;
  notes?: string;
}

/** Family-wide context stated once in the vanshavali (community, secondary gotra, migration story, etc.) — attached to the root ancestor's notes so the user sees it in the tree. */
export interface VanshavaliMeta {
  /** e.g. "Mithilavasi Brahmin", "Maithil Brahmin", "Karna Kayastha" */
  community?: string;
  /** some Maithil sub-groups also carry a Khera gotra alongside the Vedic Rishi gotra */
  khera_gotra?: string;
  khera_gotra_dev?: string;
  /** richer description of the ancestral area beyond just the mool village, e.g. "Mithiladham, Jajwade" */
  ancestral_region?: string;
  /** one-line story of where the family came from and where they are now, e.g. "Migrated from Mithila to Uttar Pradesh" */
  migration_note?: string;
  /** current places the extended family lives, e.g. ["Kantaur, Kasganj, UP", "Aligarh, UP"] */
  current_regions?: string[];
}

export interface ImportedRelationship {
  type: "parent_of" | "spouse_of";
  a: string;                // ref of person A
  b: string;                // ref of person B
}

export interface ParsedVanshavali {
  persons: ImportedPerson[];
  relationships: ImportedRelationship[];
  meta?: VanshavaliMeta;    // family-wide context (community, migration, etc.)
  summary: string;          // short natural-language summary of what was found
  warnings?: string[];      // ambiguities, unclear passages, missed sections
}

const IMPORT_TOOL = {
  name: "record_vanshavali",
  description: "Record the persons and relationships found in a Maithil Brahmin vanshavali text. Call this exactly once after you have read the whole text.",
  input_schema: {
    type: "object",
    properties: {
      persons: {
        type: "array",
        description: "Every unique person named in the text. Do not duplicate. Use ref 'p1', 'p2' ... in order of first appearance.",
        items: {
          type: "object",
          properties: {
            ref: { type: "string", description: "A short unique id for this person within this import, e.g. 'p1', 'p2'." },
            name_roman: { type: "string", description: "Name in Roman letters. Transliterate Devanagari if needed." },
            name_dev: { type: "string", description: "Name in Devanagari. Include if the source text uses Devanagari." },
            nickname: { type: "string", description: "A pet name / home name (dāk nām) if the text gives one that differs from the formal name." },
            gender: { type: "string", enum: ["male", "female"], description: "Only when stated or clearly implied by the relationship word (putra/son → male; putri/daughter → female; wife → female; husband → male)." },
            birth: { type: "string", description: "Year or date if the text states one. Leave out otherwise." },
            death: { type: "string", description: "Year or date of death if stated." },
            place: { type: "string", description: "Current village or town where the person lives / lived." },
            gotra: { type: "string", description: "The Vedic patrilineal clan in Roman letters, e.g. 'Shandilya', 'Kashyapa', 'Vatsya', 'Bharadwaja'. Set this for EVERY male in the line and for unmarried women — a Maithil gotra inherits strictly from father to child, so if the text states it once for the root, apply it to every descendant on that line." },
            gotra_dev: { type: "string", description: "Gotra in Devanagari when the source uses Devanagari (e.g. शांडिल्य, काश्यप)." },
            mool: { type: "string", description: "The sub-lineage village-identity in Roman letters, e.g. 'Sodarpur', 'Khauwal', 'Karmaha', 'Pali'. Like gotra, this inherits down the father's line — repeat it for every descendant on that line unless the text says otherwise." },
            mool_dev: { type: "string", description: "Mool in Devanagari when the source uses Devanagari (e.g. सोदरपुर, खौआल)." },
            married_to: { type: "string", description: "For a daughter / sister married OUT of this family: a short note with the husband's name and his village if given, e.g. 'Rajesh Jha, Darbhanga'. Only for women who leave the line — do not set for wives who entered the family." },
            honorific: { type: "string", description: "Honorific prefix stated in the text: 'Shri' (श्री), 'Shrimati' (श्रीमती), 'Pandit' (पं.), 'Smt.', etc. This is also a strong gender hint — Shri → male, Shrimati → female." },
            education: { type: "string", description: "Academic qualifications stated for this person, listed as written — e.g. 'B.Sc., LL.B., BTC', 'M.Com., B.Com.', 'D.Pharm, B.Sc.', 'ITI, BMC (Engineer)'. Leave blank if the text does not mention." },
            profession: { type: "string", description: "Occupation / profession if stated — e.g. 'Advocate', 'Engineer', 'Pandit', 'Teacher'. Different from education: education is the degree, profession is the work." },
            birth_order: { type: "string", description: "Position among siblings when the text states it — 'eldest' (ज्येष्ठ), 'second' (द्वितीय), 'third' (तृतीय), 'fourth' (चतुर्थ), 'youngest' (कनिष्ठ). Keep it in the language the source uses." },
            generation: { type: "number", description: "Generation number the vanshavali explicitly places this person in: 1 for the earliest ancestor (प्रथम पीढ़ी), 2 for the next generation (द्वितीय पीढ़ी), etc. Only set if the text explicitly numbers the generations." },
            notes: { type: "string", description: "Any other short fact the text states that doesn't fit the other fields (titles, achievements, honors, special circumstances)." },
          },
          required: ["ref", "name_roman"],
        },
      },
      relationships: {
        type: "array",
        description: "Every relationship between persons the text states. Use the refs defined above.",
        items: {
          type: "object",
          properties: {
            type: { type: "string", enum: ["parent_of", "spouse_of"], description: "parent_of: a is a parent of b. spouse_of: a and b are married." },
            a: { type: "string", description: "ref of person A" },
            b: { type: "string", description: "ref of person B" },
          },
          required: ["type", "a", "b"],
        },
      },
      meta: {
        type: "object",
        description: "Family-wide context stated once in the vanshavali (usually in a header or footer section). Only fill the sub-fields the text actually states.",
        properties: {
          community: { type: "string", description: "The family's community / sub-caste name as the text states it, e.g. 'Mithilavasi Brahmin' (मिथिलावासी ब्राह्मण), 'Maithil Brahmin', 'Karna Kayastha'." },
          khera_gotra: { type: "string", description: "A Khera gotra in Roman letters when the text states one alongside the Rishi (Vedic) gotra — e.g. 'Kachhnaar'. Some Maithil sub-groups carry both; most vanshavalis have only the Vedic gotra, so leave blank if not stated." },
          khera_gotra_dev: { type: "string", description: "Khera gotra in Devanagari when the source uses Devanagari, e.g. कछनाड़." },
          ancestral_region: { type: "string", description: "A richer description of the ancestral area beyond the mool village — e.g. 'Mithiladham, Jajwade' (मिथिलाधाम, जजवाड़े) or 'Mithila, Bihar'. Leave blank if only the mool village is given." },
          migration_note: { type: "string", description: "A short sentence summarising where the family came from and where they live now, if the text tells a migration story — e.g. 'Migrated from Mithila to Uttar Pradesh' (मिथिला से उत्तर प्रदेश में बसे)." },
          current_regions: {
            type: "array",
            description: "Current family residences stated at the family level (not per-person) — e.g. ['Kantaur, Kasganj, Uttar Pradesh', 'Aligarh, Uttar Pradesh']. Each entry is one short string.",
            items: { type: "string" },
            maxItems: 10,
          },
        },
      },
      summary: { type: "string", description: "One or two sentences describing what was found, e.g. 'Found 47 persons across 5 generations, rooted at Ram Jha of Madhubani (Shandilya gotra, Sodarpur mool).'" },
      warnings: {
        type: "array",
        description: "Any ambiguities, unclear passages or parts you could not confidently parse. Keep each warning one short sentence.",
        items: { type: "string" },
      },
    },
    required: ["persons", "relationships", "summary"],
  },
} satisfies Anthropic.Messages.Tool;

const IMPORT_PROMPT = `You are reading a Maithil Brahmin vanshavali (family genealogy). The text may be in Hindi (Devanagari), Hinglish, or English, and may use traditional forms such as:
- "X के पुत्र Y" or "X ke putra Y" (X's son is Y)
- "X की पुत्री Y" or "X ki putri Y" (X's daughter is Y)
- "X एवं Y के पुत्र A" (son of X and Y is A)
- Lists of children: "पुत्र: A, B, C" or "sons: A, B, C"
- Multi-generation chains: "P1 → P2 → P3" meaning P1 is parent of P2 who is parent of P3
- Marriage notes: "X की पत्नी Y" (X's wife Y), "X ki patni Y", "wife of X: Y"
- Gotra / mool statements: "गोत्र: शांडिल्य, मूल: सोदरपुर" or "Gotra Shandilya, Mool Sodarpur" — these usually appear once near the top of the text and apply to the whole patrilineal line.
- Residence: "X मधुबनी गाँव के निवासी थे" / "X of Madhubani" — the current or last village of that person. If the vanshavali lists a family-wide section like "हमारे वर्तमान आवास कांतौर, कासगंज और अलीगढ़ में हैं" (our current residences are …), capture those as meta.current_regions — do NOT guess which specific person lives at which one, just record them as the family's current residences; the app will use them as a sensible default address for everyone.
- Woman married out: "X की पुत्री Y, विवाह Z के साथ, दरभंगा" / "Y was married to Z of Darbhanga" — record Y as a daughter with married_to = "Z, Darbhanga"; do not create a separate chart for Z unless the vanshavali actually extends into his family.

YOUR JOB:
1. Read the entire text carefully. Vanshavalis usually have THREE parts: a header with family-level identity (gotra, mool, community, migration), the body describing each person branch by branch, and often a chronological summary section that repeats the structure.
2. Fill the family-level 'meta' object from the header / footer when any of its fields are stated: community (मिथिलावासी ब्राह्मण, etc.), khera_gotra (for Northern Maithil sub-groups that use a dual gotra system), ancestral_region (e.g. मिथिलाधाम, जजवाड़े), migration_note (मिथिला से उत्तर प्रदेश), current_regions (list of current family villages/cities).
3. Extract EVERY unique person the text names. Give each a short ref ('p1', 'p2' …) in order of first mention.
4. Extract EVERY relationship the text explicitly states. Use parent_of (directed: parent → child) and spouse_of (symmetric).
5. For each person, fill every field the text supports: name_dev, nickname, honorific (श्री / श्रीमती / पं.), gender, birth, death, place, gotra (+ gotra_dev), mool (+ mool_dev), married_to, education, profession, birth_order, generation, notes.
6. Call record_vanshavali EXACTLY ONCE with everything you found.

INHERITANCE RULES (Maithil Panji tradition):
- Gotra and mool inherit STRICTLY from father to child. If the text states gotra or mool once at the top (e.g. "गोत्र शांडिल्य, मूल सोदरपुर" before listing the family), you MUST copy that gotra and mool onto EVERY descendant in that patrilineal line — sons, grandsons, their sons, and unmarried daughters.
- A woman who married INTO this family (a wife) keeps her OWN father's gotra and mool, not her husband's. If the text states her father's gotra/mool, record that; otherwise leave them blank for her.
- A woman who married OUT of this family (daughter / sister) keeps the family gotra until marriage; record the husband as a married_to note, do not change her gotra.
- Place (current village) does NOT inherit — only set it for a person the text actually says lived there.

HONORIFIC — ALWAYS CAPTURE IT:
- If a name is written with an honorific in the source (श्री, श्रीमती, पं., Shri, Shrimati, Smt., Pandit, Pt.), you MUST set the honorific field for that person. Do NOT drop it.
- Store the honorific in whatever script the source uses: "श्री" if the source uses Devanagari, "Shri" if the source is Roman. Keep name_roman and name_dev CLEAN — honorific goes in its own field, not inside the name.
- Honorific is also a strong gender hint: श्री / Shri / पं. / Pandit → male; श्रीमती / Shrimati / Smt. → female.

BIRTH ORDER AND GENERATION:
- Vanshavalis often state birth order plainly: "ज्येष्ठ पुत्र" (eldest son), "द्वितीय पुत्र" (second son), "तृतीय पुत्र" (third son), "चतुर्थ पुत्र" (fourth son), "कनिष्ठ पुत्र" (youngest). Record the birth_order field whenever the text says this.
- When the vanshavali numbers its generations explicitly ("प्रथम पीढ़ी", "द्वितीय पीढ़ी", "तृतीय पीढ़ी", "चतुर्थ पीढ़ी", "पाँचवीं पीढ़ी"), set the generation number on every person in that generation.

EDUCATION AND PROFESSION:
- Capture degree lists exactly as written ("B.Sc., LL.B., BTC", "D.Pharm एवं B.Sc.", "Polytechnic (Mechanical Automobile) एवं B.Tech.") in the education field.
- Capture profession separately when stated ("व्यवसाय: अधिवक्ता" → profession: "Advocate (अधिवक्ता)"). If only education is stated and no profession, leave profession blank — do NOT infer.

OTHER RULES:
- Only include what the text says. Do NOT guess relationships or attributes that are not stated. The one exception is gotra/mool inheritance above.
- Transliterate Devanagari names to Roman in name_roman; keep the Devanagari in name_dev. Do the same for gotra_dev, mool_dev, khera_gotra_dev when the source is in Devanagari.
- For gender: use explicit relationship words (putra/son → male; putri/daughter → female; wife → female; husband → male) OR the honorific. If neither applies, leave blank.
- A person mentioned in two places (e.g. as a son in one generation and a father in the next) is ONE person with ONE ref.
- If a passage is unclear or you skipped something, add a short warning.
- Keep the summary to one or two sentences and mention the root ancestor + their gotra/mool + community if stated.`;

/**
 * Parse a vanshavali text with Claude and return a structured set of persons + relationships.
 */
export async function parseVanshavaliAI(
  deps: AgentDeps,
  text: string,
): Promise<ParsedVanshavali> {
  const res = await deps.client.messages.create({
    model: deps.model,
    max_tokens: 8000,
    system: [{ type: "text", text: IMPORT_PROMPT }],
    tools: [IMPORT_TOOL],
    tool_choice: { type: "auto" },
    messages: [{ role: "user", content: text.slice(0, 200_000) }],
  });

  const use = res.content.find((b): b is Anthropic.Messages.ToolUseBlock => b.type === "tool_use");
  if (!use) {
    // the model replied with text instead of calling the tool — treat as nothing parsed
    const textBlock = res.content.find((b): b is Anthropic.Messages.TextBlock => b.type === "text");
    throw new Error(`Could not parse the vanshavali. ${textBlock?.text?.slice(0, 200) ?? ""}`.trim());
  }

  const inp = (use.input ?? {}) as Partial<ParsedVanshavali>;
  return {
    persons: Array.isArray(inp.persons) ? inp.persons : [],
    relationships: Array.isArray(inp.relationships) ? inp.relationships : [],
    meta: (inp.meta && typeof inp.meta === "object") ? inp.meta : undefined,
    summary: typeof inp.summary === "string" ? inp.summary : "",
    warnings: Array.isArray(inp.warnings) ? inp.warnings : [],
  };
}

/* ───────────────────────── biographical note formatting ───────────────────────── */

/**
 * Format a readable biographical block for the notes field.
 *
 * Honorific, education and profession are ALSO stored on their own DPerson fields
 * (first-class). Keeping them here too means the current UI, which only renders
 * notes, still shows them. When the person-edit UI is updated to render the
 * first-class fields directly, this duplication can be dropped.
 */
function buildPersonNotes(p: ImportedPerson): string {
  const lines: string[] = [];
  const topline: string[] = [];
  if (p.honorific) topline.push(p.honorific);
  if (p.generation) topline.push(`पीढ़ी ${p.generation}`);
  if (p.birth_order) topline.push(p.birth_order);
  if (topline.length) lines.push(topline.join(" · "));
  if (p.profession) lines.push(`व्यवसाय / Profession: ${p.profession}`);
  if (p.education) lines.push(`शिक्षा / Education: ${p.education}`);
  if (p.notes) lines.push(p.notes);
  return lines.join("\n");
}

/** A family-identity preamble shown on the root ancestors' notes, so the user sees the community and migration without needing new UI. */
function buildFamilyIdentityPreamble(meta: FamilyMeta | undefined): string {
  if (!meta) return "";
  const lines: string[] = [];
  if (meta.community) {
    const stated = meta.community_as_stated && meta.community_as_stated !== meta.community ? ` (${meta.community_as_stated})` : "";
    lines.push(`समुदाय / Community: ${meta.community}${stated}`);
  }
  if (meta.khera_gotra) {
    const label = meta.khera_gotra.dev ? `${meta.khera_gotra.dev} (${meta.khera_gotra.roman})` : meta.khera_gotra.roman;
    lines.push(`खेड़ा गोत्र / Khera gotra: ${label}`);
  }
  if (meta.ancestral_region) lines.push(`मूल क्षेत्र / Ancestral region: ${meta.ancestral_region}`);
  if (meta.migration_note) lines.push(`प्रवास / Migration: ${meta.migration_note}`);
  if (meta.current_regions && meta.current_regions.length) lines.push(`वर्तमान आवास / Current residences: ${meta.current_regions.join(" · ")}`);
  return lines.join("\n");
}

/** Convert VanshavaliMeta (import-side shape) to FamilyMeta (storage shape), normalizing community and canonicalizing the Khera gotra ref. */
function buildFamilyMeta(meta: VanshavaliMeta | undefined): FamilyMeta | undefined {
  if (!meta) return undefined;
  const out: FamilyMeta = {};
  const community = normalizeCommunity(meta.community);
  if (community.canonical) out.community = community.canonical;
  if (community.stated && community.stated !== community.canonical) out.community_as_stated = community.stated;
  else if (community.stated && !community.canonical) out.community_as_stated = community.stated;
  if (meta.khera_gotra) {
    out.khera_gotra = { roman: meta.khera_gotra, ...(meta.khera_gotra_dev ? { dev: meta.khera_gotra_dev } : {}), custom: true };
  }
  if (meta.ancestral_region) out.ancestral_region = meta.ancestral_region;
  if (meta.migration_note) out.migration_note = meta.migration_note;
  // keep current_regions as structured data so place inheritance can fall back to it
  if (meta.current_regions && meta.current_regions.length) out.current_regions = meta.current_regions.slice(0, 10);
  return Object.keys(out).length ? out : undefined;
}

/** First explicit place anywhere up the patrilineal chain, used when a person has no place of their own. */
function inheritedPlace(ref: string, byRef: Map<string, ImportedPerson>, parentsOf: Map<string, Set<string>>): string | undefined {
  const seen = new Set<string>();
  let cur = ref;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const parents = parentsOf.get(cur);
    if (!parents || parents.size === 0) return undefined;
    // prefer the father (male) — maternal side has its own place
    let father: ImportedPerson | undefined;
    for (const pRef of parents) {
      const p = byRef.get(pRef);
      if (!p) continue;
      if (p.gender === "male") { father = p; break; }
      if (!father) father = p;
    }
    if (!father) return undefined;
    if (father.place) return father.place;
    cur = father.ref;
  }
  return undefined;
}

/**
 * Convert a parsed vanshavali into the family data model's Op list, so it can be
 * merged into an existing family (or applied to an empty one for a brand-new tree).
 *
 * For each person we emit an add_person op with the ref carried through so later
 * relationship ops (parent_of / spouse_of) resolve correctly inside applyOps.
 *
 * A safety-net inheritance pass runs here too: even if the AI misses propagating
 * gotra / mool down a patrilineal line (sometimes happens on long vanshavalis),
 * we walk the parent_of edges and copy the father's gotra and mool onto every
 * descendant that doesn't have them set. Wives keep their own; husbands and
 * sons / daughters inherit from the father.
 */
export function vanshavaliToOps(parsed: ParsedVanshavali): Op[] {
  // --- defensive copy so we can mutate for the inheritance pass ---
  const persons = parsed.persons.map((p) => ({ ...p }));
  const byRef = new Map(persons.map((p) => [p.ref, p]));

  // map: child ref -> set of parent refs (from parent_of edges where b is child)
  const parentsOf = new Map<string, Set<string>>();
  for (const r of parsed.relationships) {
    if (r.type !== "parent_of") continue;
    if (!byRef.has(r.a) || !byRef.has(r.b)) continue;
    if (!parentsOf.has(r.b)) parentsOf.set(r.b, new Set());
    parentsOf.get(r.b)!.add(r.a);
  }

  // inheritance pass: topologically fill gotra / mool from a father down the chain.
  // runs at most persons.length rounds, exits early when no more changes are made.
  for (let round = 0; round < persons.length; round++) {
    let changed = false;
    for (const p of persons) {
      if (p.gotra && p.mool) continue;
      const parents = parentsOf.get(p.ref);
      if (!parents || parents.size === 0) continue;
      // prefer a father (male parent) when one is identified; fall back to any parent
      let donor: ImportedPerson | undefined;
      for (const parentRef of parents) {
        const parent = byRef.get(parentRef);
        if (!parent) continue;
        if (parent.gender === "male") { donor = parent; break; }
        if (!donor) donor = parent;
      }
      if (!donor) continue;
      if (!p.gotra && donor.gotra) { p.gotra = donor.gotra; if (!p.gotra_dev && donor.gotra_dev) p.gotra_dev = donor.gotra_dev; changed = true; }
      if (!p.mool && donor.mool) { p.mool = donor.mool; if (!p.mool_dev && donor.mool_dev) p.mool_dev = donor.mool_dev; changed = true; }
    }
    if (!changed) break;
  }

  // family-wide meta (needed before place inheritance so we can use current_regions as a fallback place)
  const familyMeta = buildFamilyMeta(parsed.meta);
  const defaultPlace = familyMeta?.current_regions?.[0];

  // place inheritance:
  //   1. Use the person's own stated place.
  //   2. Otherwise walk up the patrilineal chain and take the nearest ancestor's place.
  //   3. Otherwise fall back to the family's primary current residence (meta.current_regions[0]).
  // This gives every person a reasonable default address, which the user can refine later.
  for (const p of persons) {
    if (p.place) continue;
    const inherited = inheritedPlace(p.ref, byRef, parentsOf);
    if (inherited) { p.place = inherited; continue; }
    if (defaultPlace) p.place = defaultPlace;
  }

  const preamble = buildFamilyIdentityPreamble(familyMeta);
  const rootRefs = new Set<string>();
  if (preamble) {
    for (const p of persons) if (!parentsOf.get(p.ref)?.size) rootRefs.add(p.ref);
    if (rootRefs.size === 0 && persons[0]) rootRefs.add(persons[0].ref);
  }

  // --- emit ops ---
  const ops: Op[] = [];
  for (const p of persons) {
    if (!p.name_roman || !p.ref) continue;
    const gotraRef = p.gotra ? { roman: p.gotra, ...(p.gotra_dev ? { dev: p.gotra_dev } : {}), custom: true } : undefined;
    const moolRef = canonicalizeMool(p.mool, p.mool_dev);
    const bio = buildPersonNotes(p);
    const notes = rootRefs.has(p.ref) && preamble
      ? (bio ? `${preamble}\n\n${bio}` : preamble)
      : bio;
    ops.push({
      op: "add_person",
      ref: p.ref,
      name_roman: p.name_roman,
      ...(p.name_dev ? { name_dev: p.name_dev } : {}),
      ...(p.nickname ? { nickname: p.nickname } : {}),
      ...(p.honorific ? { honorific: p.honorific } : {}),
      ...(p.gender ? { gender: p.gender } : {}),
      ...(p.birth ? { birth: p.birth } : {}),
      ...(p.death ? { death: p.death, status: "deceased" as const } : {}),
      ...(p.place ? { place: p.place } : {}),
      ...(gotraRef ? { gotra: gotraRef } : {}),
      ...(moolRef ? { mool: moolRef } : {}),
      ...(p.education ? { education: p.education } : {}),
      ...(p.profession ? { profession: p.profession } : {}),
      ...(p.married_to ? { married_to: p.married_to } : {}),
      ...(notes ? { notes } : {}),
    });
  }
  for (const r of parsed.relationships) {
    if (!r.a || !r.b || r.a === r.b) continue;
    ops.push({ op: "link", type: r.type, a: r.a, b: r.b });
  }
  return ops;
}

/**
 * Convenience: parse and apply in one call, starting from either an empty family
 * or an existing one. Returns the new family plus the parse result for the UI preview,
 * plus a ref→id map so the UI can mark one of the imported persons as "me".
 */
export async function importVanshavali(
  deps: AgentDeps,
  text: string,
  base?: DFamily,
): Promise<{ family: DFamily; parsed: ParsedVanshavali; applied: number; refToId: Record<string, string> }> {
  const parsed = await parseVanshavaliAI(deps, text);
  const ops = vanshavaliToOps(parsed);
  const result = applyOps(base ?? emptyFamily(), ops, { panji: true });
  const applied = result.results.filter((r) => r.ok).length;
  // attach family-wide meta (community, khera gotra, migration story) to the family
  const meta = buildFamilyMeta(parsed.meta);
  if (meta) result.family.meta = { ...(result.family.meta ?? {}), ...meta };
  // save the AI's warnings as findings — the chat will show them first so the user can
  // confirm or correct them conversationally, rather than through a separate edit form.
  if (parsed.warnings && parsed.warnings.length) {
    result.family.meta = { ...(result.family.meta ?? {}), import_findings: parsed.warnings.slice(0, 20) };
  }
  // IMPORTANT: clear is_me from everyone — applyOps auto-flags the first-added person
  // (the oldest ancestor the AI listed) as "me", which is almost never what the user wants
  // on a bulk import. The UI will set it explicitly from the user's "Who are you?" choice.
  for (const p of result.family.persons) { delete p.is_me; }
  // build the ref → generated-id map, so the UI can set is_me on whoever the user picks
  const refToId: Record<string, string> = {};
  let i = 0;
  for (const op of ops) {
    if (op.op !== "add_person") continue;
    const opRef = op.ref;
    const r = result.results[i];
    if (opRef && r && r.ok && r.id) refToId[opRef] = r.id;
    i++;
  }
  return { family: result.family, parsed, applied, refToId };
}

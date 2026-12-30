/**
 * Bulk import of a Maithil Brahmin vanshavali (family genealogy) written in Hindi,
 * Hinglish or English. Parses the raw text with Claude into a structured list of
 * persons + relationships, then returns update operations the normal family
 * data model can apply.
 */
import type Anthropic from "@anthropic-ai/sdk";
import type { AgentDeps } from "./agent";
import { applyOps, emptyFamily, type DFamily, type Op, type Gender } from "./family";

export interface ImportedPerson {
  ref: string;              // temporary id used within this import batch (e.g. "p1", "p2")
  name_roman: string;
  name_dev?: string;
  gender?: Gender;
  birth?: string;           // e.g. "1920" or "1958-03-14"
  death?: string;
  place?: string;           // village / town if stated
  notes?: string;
}

export interface ImportedRelationship {
  type: "parent_of" | "spouse_of";
  a: string;                // ref of person A
  b: string;                // ref of person B
}

export interface ParsedVanshavali {
  persons: ImportedPerson[];
  relationships: ImportedRelationship[];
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
            gender: { type: "string", enum: ["male", "female"], description: "Only when stated or clearly implied by the relationship word (putra/son → male; putri/daughter → female; wife → female; husband → male)." },
            birth: { type: "string", description: "Year or date if the text states one. Leave out otherwise." },
            death: { type: "string", description: "Year or date of death if stated." },
            place: { type: "string", description: "Village or town if stated for this specific person." },
            notes: { type: "string", description: "A short note about this person if the text says anything else notable (profession, honorific, etc.)." },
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
      summary: { type: "string", description: "One or two sentences describing what was found, e.g. 'Found 47 persons across 5 generations, rooted at Ram Jha of Madhubani.'" },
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
- Marriage notes: "X की पत्नी Y" (X's wife Y)

YOUR JOB:
1. Read the entire text carefully.
2. Extract EVERY unique person the text names. Give each a short ref ('p1', 'p2' …) in order of first mention.
3. Extract EVERY relationship the text explicitly states. Use parent_of (directed: parent → child) and spouse_of (symmetric).
4. Call record_vanshavali EXACTLY ONCE with everything you found.

RULES:
- Only include what the text says. Do NOT guess relationships that are not stated.
- Transliterate Devanagari names to Roman in name_roman; keep the Devanagari in name_dev.
- For gender: only set it when the relationship word in the text makes it unambiguous (putra/son/father → male; putri/daughter/mother/wife → female). Otherwise leave blank.
- A person mentioned in two places (e.g. as a son in one generation and a father in the next) is ONE person with ONE ref.
- If a passage is unclear or you skipped something, add a short warning.
- Keep the summary to one or two sentences.`;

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
    summary: typeof inp.summary === "string" ? inp.summary : "",
    warnings: Array.isArray(inp.warnings) ? inp.warnings : [],
  };
}

/**
 * Convert a parsed vanshavali into the family data model's Op list, so it can be
 * merged into an existing family (or applied to an empty one for a brand-new tree).
 *
 * For each person we emit an add_person op with the ref carried through so later
 * relationship ops (parent_of / spouse_of) resolve correctly inside applyOps.
 */
export function vanshavaliToOps(parsed: ParsedVanshavali): Op[] {
  const ops: Op[] = [];
  // 1. add every person, carrying the ref
  for (const p of parsed.persons) {
    if (!p.name_roman || !p.ref) continue;
    ops.push({
      op: "add_person",
      ref: p.ref,
      name_roman: p.name_roman,
      ...(p.name_dev ? { name_dev: p.name_dev } : {}),
      ...(p.gender ? { gender: p.gender } : {}),
      ...(p.birth ? { birth: p.birth } : {}),
      ...(p.death ? { death: p.death, status: "deceased" } : {}),
      ...(p.place ? { place: p.place } : {}),
      ...(p.notes ? { notes: p.notes } : {}),
    });
  }
  // 2. link relationships using the same refs
  for (const r of parsed.relationships) {
    if (!r.a || !r.b || r.a === r.b) continue;
    ops.push({ op: "link", type: r.type, a: r.a, b: r.b });
  }
  return ops;
}

/**
 * Convenience: parse and apply in one call, starting from either an empty family
 * or an existing one. Returns the new family plus the parse result for the UI preview.
 */
export async function importVanshavali(
  deps: AgentDeps,
  text: string,
  base?: DFamily,
): Promise<{ family: DFamily; parsed: ParsedVanshavali; applied: number }> {
  const parsed = await parseVanshavaliAI(deps, text);
  const ops = vanshavaliToOps(parsed);
  const result = applyOps(base ?? emptyFamily(), ops, { panji: true });
  const applied = result.results.filter((r) => r.ok).length;
  return { family: result.family, parsed, applied };
}

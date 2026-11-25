import { z } from "zod";

/**
 * The Lexicon (E18.1): the family's own words, reused verbatim in a Story.
 *
 * Each term is a pair — what we would say, and what this family says. The
 * comfort object is "Wubbie", not "the blanket"; the adult is "Baba", not
 * "Dad"; the feeling is "wobbly", not "scared". Layer 4 of personalisation:
 * the words a Child already recognises as theirs.
 *
 * A Lexicon is declared by a Guardian, so it is part of a Profile Version and
 * versioned with everything else (ADR 0007). It is Guardian-authored free
 * text that lands in a Child's Book, so it is moderated on entry and on every
 * edit (18.8) — that gate lives in packages/api; this module is pure.
 *
 * Six terms at most: the Lexicon is the handful of words that matter, not a
 * dictionary, and every term is one more thing a page has to carry.
 */

export const LEXICON_MAX_TERMS = 6;

export const lexiconTermSchema = z.strictObject({
    /** What the Story would otherwise say: "Dad", "blanket", "scared". */
    canonical: z.string().trim().min(1).max(60),
    /** What this family says instead, used exactly as written. */
    family: z.string().trim().min(1).max(60),
});
export type LexiconTerm = z.infer<typeof lexiconTermSchema>;

export const lexiconSchema = z
    .array(lexiconTermSchema)
    .max(LEXICON_MAX_TERMS)
    .check((ctx) => {
        const seen = new Set<string>();
        for (const term of ctx.value) {
            const key = term.canonical.toLowerCase();
            if (seen.has(key)) {
                ctx.issues.push({
                    code: "custom",
                    message: `"${term.canonical}" is listed twice; one family word per term`,
                    input: ctx.value,
                });
            }
            seen.add(key);
        }
    });
export type Lexicon = z.infer<typeof lexiconSchema>;

function escapeRegExp(term: string): string {
    return term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** "Dad" → "Baba" keeps its capital; "dad" → "baba" keeps its lowercase. */
function matchCase(matched: string, replacement: string): string {
    const first = matched.charAt(0);
    if (first === first.toUpperCase() && first !== first.toLowerCase()) {
        return replacement.charAt(0).toUpperCase() + replacement.slice(1);
    }
    return replacement;
}

/**
 * Rewrites every whole-word occurrence of a canonical term with the family's
 * word, in one pass so a family word can never be rewritten by a later term.
 * Case-insensitive on the match; the family word keeps the sentence's
 * capitalisation. This is what makes "used verbatim" true by construction,
 * exactly as the engine's variable interpolation does for a name: the model
 * is also told the words, but nothing depends on it obeying.
 */
export function applyLexicon(
    text: string,
    lexicon: readonly LexiconTerm[],
): string {
    if (lexicon.length === 0) return text;
    const byCanonical = new Map(
        lexicon.map((term) => [term.canonical.toLowerCase(), term.family]),
    );
    const alternation = [...byCanonical.keys()]
        // Longest first, so "big brother" wins over "brother".
        .sort((a, b) => b.length - a.length)
        .map((canonical) =>
            canonical.split(/\s+/).map(escapeRegExp).join("\\s+"),
        )
        .join("|");
    const pattern = new RegExp(
        `(?<![\\p{L}\\p{N}])(?:${alternation})(?![\\p{L}\\p{N}])`,
        "giu",
    );
    return text.replace(pattern, (matched) => {
        const family = byCanonical.get(
            matched.toLowerCase().replace(/\s+/g, " "),
        );
        return family === undefined ? matched : matchCase(matched, family);
    });
}

/**
 * The Lexicon as prompt guidance, so the model writes the family's words into
 * the slots it fills rather than the usual ones. `applyLexicon` then catches
 * anything it missed; the two together are belt and braces.
 */
export function lexiconGuidance(
    lexicon: readonly LexiconTerm[],
): string | null {
    if (lexicon.length === 0) return null;
    const lines = lexicon
        .map((term) => `- say "${term.family}", never "${term.canonical}"`)
        .join("\n");
    return `This family's own words. Use them exactly as written:\n${lines}`;
}

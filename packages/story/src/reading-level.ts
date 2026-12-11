import { z } from "zod";

/**
 * Reading Level (S5, ADR 0003): a generation parameter independent of Age
 * Band. Age Band picks the Skeleton and how the Hero is drawn; Reading Level
 * governs vocabulary and sentence length. Neither derives from the other.
 *
 * Because the level steers the prompt rather than the Skeleton, compliance is
 * MEASURED on the generated Page text with `checkReadingLevel`, never assumed
 * from the template. The rules are deliberately simple and mechanical — word
 * counts and a vowel-group syllable heuristic — so a verdict is deterministic
 * and explainable to a Guardian.
 */

export const READING_LEVELS = [
    "pre_reader",
    "early_reader",
    "developing_reader",
    "independent_reader",
] as const;
export const readingLevelSchema = z.enum(READING_LEVELS);
export type ReadingLevel = z.infer<typeof readingLevelSchema>;

export type ReadingLevelRules = {
    /** No sentence may exceed this many words. */
    maxWordsPerSentence: number;
    /** No word may exceed this many syllables (vowel-group heuristic). */
    maxSyllablesPerWord: number;
    /**
     * The page's average sentence length must reach this floor. Guards the
     * other direction: a Story too babyish for a Child who reads alone.
     */
    minAverageWordsPerSentence: number;
    /**
     * The whole page may not exceed this many words. The words are set over
     * the Text Well, and the PDF shrinks the type until a page fits — so a
     * page that runs long is not wrong, it is unreadable.
     */
    maxWordsPerPage: number;
    /** The instruction carried into the per-Page generation prompt. */
    guidance: string;
};

export const READING_LEVEL_RULES: Record<ReadingLevel, ReadingLevelRules> = {
    pre_reader: {
        maxWordsPerSentence: 8,
        maxSyllablesPerWord: 2,
        minAverageWordsPerSentence: 0,
        maxWordsPerPage: 30,
        guidance:
            "This child does not read yet; an adult reads aloud. Use very short sentences of at most 8 words, and only simple everyday words of one or two syllables. The whole page is at most 30 words.",
    },
    early_reader: {
        maxWordsPerSentence: 12,
        maxSyllablesPerWord: 3,
        minAverageWordsPerSentence: 0,
        maxWordsPerPage: 45,
        guidance:
            "This child is just starting to read. Use short sentences of at most 12 words and familiar words of at most three syllables. The whole page is at most 45 words.",
    },
    developing_reader: {
        maxWordsPerSentence: 18,
        maxSyllablesPerWord: 4,
        minAverageWordsPerSentence: 3,
        maxWordsPerPage: 70,
        guidance:
            "This child reads with growing confidence. Use sentences of at most 18 words, averaging at least 3 words, and words of at most four syllables. The whole page is at most 70 words.",
    },
    independent_reader: {
        maxWordsPerSentence: 25,
        maxSyllablesPerWord: 6,
        minAverageWordsPerSentence: 5,
        maxWordsPerPage: 100,
        guidance:
            "This child reads alone. Write fluent sentences of at most 25 words, averaging at least 5 words per sentence, with rich but not obscure vocabulary. The whole page is at most 100 words.",
    },
};

/** The prompt section for a level. One place, so every caller phrases it identically. */
export function readingLevelGuidance(level: ReadingLevel): string {
    return `Reading level:\n${READING_LEVEL_RULES[level].guidance}`;
}

export type ReadingLevelReport =
    | { ok: true }
    | { ok: false; violations: string[] };

function sentencesOf(text: string): string[] {
    return text
        .split(/[.!?]+/)
        .map((sentence) => sentence.trim())
        .filter((sentence) => sentence.length > 0);
}

function wordsOf(sentence: string): string[] {
    return sentence
        .split(/[\s–—-]+/)
        .map((word) => word.replace(/[^a-zA-Z']/g, ""))
        .filter((word) => word.length > 0);
}

/**
 * Vowel-group heuristic, with the two silent endings English spells but does
 * not say. Counting groups alone makes "favourite" four syllables and "home"
 * two, which fails text a Guardian would read aloud without stumbling:
 *
 *  - a final "e" is silent ("home", "favourite") unless a consonant + "le"
 *    carries it ("little", "puzzle");
 *  - a final "-ed" is silent ("arrived", "wished") unless it follows t or d,
 *    where it is pronounced ("wanted", "landed").
 *
 * Both are mechanical, so a verdict stays deterministic and explainable.
 */
function syllablesOf(word: string): number {
    let stem = word.toLowerCase().replace(/'/g, "");
    if (/[a-z]{2}ed$/.test(stem) && !/[td]ed$/.test(stem)) {
        stem = stem.slice(0, -2);
    }
    if (stem.length > 2 && stem.endsWith("e") && !/[^aeiouy]le$/.test(stem)) {
        stem = stem.slice(0, -1);
    }
    const groups = stem.match(/[aeiouy]+/g);
    return Math.max(1, groups?.length ?? 0);
}

/**
 * Measures a generated Page text against a Reading Level's rules.
 * Violations name the rule and the offending text, so a failure reason is
 * actionable rather than a bare "too hard".
 */
export function checkReadingLevel(
    text: string,
    level: ReadingLevel,
): ReadingLevelReport {
    const rules = READING_LEVEL_RULES[level];
    const violations: string[] = [];

    const sentences = sentencesOf(text);
    let totalWords = 0;
    for (const sentence of sentences) {
        const words = wordsOf(sentence);
        totalWords += words.length;
        if (words.length > rules.maxWordsPerSentence) {
            violations.push(
                `sentence "${sentence}" has ${words.length} words (max ${rules.maxWordsPerSentence} for ${level})`,
            );
        }
        for (const word of words) {
            const syllables = syllablesOf(word);
            if (syllables > rules.maxSyllablesPerWord) {
                violations.push(
                    `word "${word}" has ${syllables} syllables (max ${rules.maxSyllablesPerWord} for ${level})`,
                );
            }
        }
    }
    if (totalWords > rules.maxWordsPerPage) {
        violations.push(
            `page has ${totalWords} words (max ${rules.maxWordsPerPage} for ${level})`,
        );
    }
    if (sentences.length > 0) {
        const average = totalWords / sentences.length;
        if (average < rules.minAverageWordsPerSentence) {
            violations.push(
                `sentences average ${average.toFixed(1)} words (min ${rules.minAverageWordsPerSentence} for ${level})`,
            );
        }
    }

    return violations.length === 0 ? { ok: true } : { ok: false, violations };
}

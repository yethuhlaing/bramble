import type { Ai } from "@bramble/ai";
import {
    authoredText,
    checkReadingLevel,
    motionNoteSchema,
    renderPageText,
    sceneNoteSchema,
    shotLengthViolation,
    WRITER_SYSTEM,
    type PlannedPage,
    type ReadingLevel,
    type Sensitivities,
} from "@bramble/story";
import { z } from "zod";

import { GuardianFacingError } from "../failure";
import { postGenerationGate } from "../safety";

/**
 * Writing one Page's words (S4, S5, S14; Scene Note per ADR 0012). One
 * function, because three callers write pages — the generation job, the
 * Guardian's "write it differently", and the editing conversation — and
 * a page written three slightly different ways would be three safety
 * policies.
 *
 * The model is asked for the slot fills and a Scene Note together; the
 * Reading Level is measured on what it wrote and a violating draft is asked
 * for again with the rules it broke quoted back; the result goes through
 * the post-generation gate before it is handed back. Nothing here touches
 * the database: the caller decides where the words go.
 *
 * A Film's page is a Shot (SM17): its words are held to the Shot's word
 * cap the same way, as one more rule a draft can break, and the writer
 * also returns a Motion Note, gated with the rest.
 */

/**
 * How many times one Page's text may be asked for before a Reading Level
 * violation fails it. Small: each attempt is a paid model call, and a level
 * the model cannot hit in three tries will not be hit in ten.
 */
export const READING_LEVEL_ATTEMPTS = 3;

export type WrittenPage = {
    text: string;
    sceneNote: string | null;
    /** A Film Shot's Motion Note; null on a Book, or when the writer left it out. */
    motionNote: string | null;
};

export async function writePageText(
    ai: Ai,
    input: {
        planned: PlannedPage;
        readingLevel: ReadingLevel;
        sensitivities: Sensitivities;
        /**
         * A Guardian's correction of this page, from the editing
         * conversation. Appended after the plan so the page is still the
         * plan's page, written with the correction applied.
         */
        instruction?: string;
        /** A Film's page is a Shot: short words and a Motion Note. */
        medium?: "book" | "film";
    },
    ctx: { requestId: string },
): Promise<WrittenPage> {
    const { planned, readingLevel, sensitivities } = input;
    const film = input.medium === "film";
    const schema = z.object({
        ...Object.fromEntries(
            planned.slots.map((slot) => [slot.name, z.string().min(1)]),
        ),
        // The Scene Note (ADR 0012): what the illustrator is told. Written
        // here, alongside the words, so no second call. Optional only so a
        // model that drops it costs one small call at illustration time
        // rather than the page. A Shot's Motion Note likewise.
        sceneNote: sceneNoteSchema.optional(),
        ...(film ? { motionNote: motionNoteSchema.optional() } : {}),
    });
    // The Child's topics to avoid, told up front so the page is written
    // around them rather than written and then refused by the gate. Topics
    // only: listing trigger words in a prompt invites them. The gate still
    // runs on the result; this only saves it work.
    const avoid = sensitivities.topicsToAvoid
        .map((topic) => topic.trim())
        .filter(Boolean);
    const avoidLine =
        avoid.length > 0
            ? `\n\nNever go near these topics: ${avoid.join(", ")}. Do not hint at them and do not mention avoiding them.`
            : "";
    const basePrompt = input.instruction
        ? `${planned.prompt}${avoidLine}\n\nThe parent has read this page and asked for this change: "${input.instruction}". Write the page again with that applied; keep everything they did not mention.`
        : `${planned.prompt}${avoidLine}`;

    // S5: Reading Level is measured on the output, never assumed from the
    // template (ADR 0003). A violating draft is discarded and asked for
    // again with the rules it broke quoted back, because one over-long
    // sentence is a model slip, not a reason to lose the Story. Only an
    // exhausted budget fails, with the concrete rule.
    let text = "";
    let sceneNote: string | null = null;
    let motionNote: string | null = null;
    let violations: string[] = [];
    for (let attempt = 1; attempt <= READING_LEVEL_ATTEMPTS; attempt += 1) {
        const { value } = await ai.text.generate(
            {
                role: "text.bulk",
                system: WRITER_SYSTEM,
                schema,
                prompt:
                    violations.length === 0
                        ? basePrompt
                        : `${basePrompt}\n\nYour previous attempt broke the reading level: ` +
                          `${violations.join("; ")}. Rewrite it so every rule holds.`,
            },
            ctx,
        );
        const {
            sceneNote: note,
            motionNote: motion,
            ...fills
        } = value as Record<string, string | undefined>;
        sceneNote = note ?? null;
        motionNote = motion ?? null;
        const filled = fills as Record<string, string>;
        text = renderPageText(planned, filled);
        // Measured on what the model wrote, not on the rendered Page: the
        // template around the slots is fixed and chosen by Age Band, so a
        // cap it breaks repeats identically on every attempt (ADR 0003).
        const report = checkReadingLevel(
            authoredText(planned, filled),
            readingLevel,
        );
        const tooLong = film ? shotLengthViolation(text) : null;
        violations = [
            ...(report.ok ? [] : report.violations),
            ...(tooLong ? [tooLong] : []),
        ];
        if (violations.length === 0) break;
    }
    if (violations.length > 0) {
        throw new ReadingLevelViolationError(readingLevel, violations);
    }

    // S14 gate 2: a not-ok output is discarded, never persisted. The Scene
    // Note and the Motion Note go through the same gate: they steer a
    // picture a Child will see, and how it moves.
    const verdict = await postGenerationGate(
        ai,
        {
            text: [text, sceneNote, motionNote].filter(Boolean).join("\n"),
            sensitivities,
        },
        ctx,
    );
    if (!verdict.ok) {
        throw new GateRejectedError(verdict.reason);
    }
    return { text, sceneNote, motionNote };
}

/** A safety gate said no: the outcome is "refused", not an error. */
export class GateRejectedError extends GuardianFacingError {
    constructor(reason: string) {
        super(`Blocked by a safety gate: ${reason}`, "refused");
        this.name = "GateRejectedError";
    }
}

/**
 * Generated text broke the Reading Level's rules (S5). The message is the
 * Guardian-facing failure reason, so it names the level and each violation.
 */
export class ReadingLevelViolationError extends GuardianFacingError {
    constructor(level: string, violations: string[]) {
        super(
            `Generated text violates the ${level} Reading Level: ${violations.join("; ")}`,
            "reading_level",
        );
        this.name = "ReadingLevelViolationError";
    }
}

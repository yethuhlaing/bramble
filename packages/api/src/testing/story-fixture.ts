import type { Database } from "@bramble/db";
import { child } from "@bramble/db/schema/child";
import {
    storyConversation,
    type ConversationStatus,
    type ConversationTurn,
} from "@bramble/db/schema/conversation";
import {
    story,
    type StoryForm,
    type StoryStatus,
} from "@bramble/db/schema/story";
import type { ComposedArc, StoryBrief } from "@bramble/story";
import { eq } from "drizzle-orm";

import type { Harness } from "./harness";

/**
 * One composed Story, for the test files that need a generated Story to act
 * on rather than to specify (S8, S9, S10, S11, S12).
 *
 * Under ADR 0009 a Story is generated from an Arc an agent composed and the
 * Guardian confirmed — there is no Scenario to seed and no Skeleton version
 * to insert. What these tests need is the *result*: a Story with six pages
 * of known text. So this is the fixture, in one place, rather than the same
 * six beats copied into five files.
 *
 * The stub keys are the part worth understanding. The fake model matches a
 * stub by prompt substring and keeps the first one registered, and a
 * composed page's prompt carries the Brief and the **whole** plan — so a key
 * taken from a plan line would match every page in the book, not its own.
 * The page number is the only thing in a page's prompt unique to that page,
 * which is what `promptFor` keys on.
 */

export const STORY_PROFILE = {
    name: "Ayla",
    ageBand: "5-7",
    readingLevel: "early_reader",
    pronouns: "she/her",
    familyStructure: "single_parent",
    appearance: {
        skinTone: "light brown",
        hairColour: "black",
        hairTexture: "curly",
        hairLength: "short",
        eyeColour: "brown",
        glasses: false,
        freckles: false,
        wheelchair: false,
        hearingAid: false,
        prosthetic: false,
        birthmark: false,
        feedingTube: false,
    },
    worldDetails: {},
} as const;

/** What the Guardian said. Kept out of the Brief and the plan, so it can be
 *  a stub key for the pre-generation gate without shadowing a page. */
export const STORY_SITUATION = "She keeps saying she does not want to go.";

export const STORY_BRIEF: StoryBrief = {
    summary: "Ayla is starting a new school and is dreading the first day.",
    notes: [
        { label: "What worries her", value: "the first day at a new school" },
    ],
};

export const STORY_ARC: ComposedArc = {
    title: "The Last Ordinary Morning",
    beats: [
        {
            id: "opening",
            label: "Ordinary world",
            line: "Ayla wakes up in the bed she knows, on the last ordinary morning.",
        },
        {
            id: "worry",
            label: "The worry",
            line: "Ayla thinks about the new school, and the worry sits in her tummy.",
        },
        {
            id: "comfort",
            label: "Someone notices",
            line: "Someone sits with Ayla and does not hurry her out of it.",
        },
        {
            id: "try",
            label: "The try",
            line: "Ayla tries the small possible thing: packing her own bag.",
        },
        {
            id: "succeed",
            label: "It holds",
            line: "Ayla manages it, and the day does not fall apart.",
        },
        {
            id: "close",
            label: "A new ordinary",
            line: "Ayla sleeps, in a world that has a new school in it now.",
        },
    ],
};

/**
 * What each page comes back as. A composed page has no authored text, so
 * this is the whole page — which is why every line names Ayla: nothing else
 * would put her in it.
 */
export const STORY_PAGES: ReadonlyArray<readonly [string, string]> = [
    ["opening", "Ayla wakes up. The room is still."],
    ["worry", "Ayla thinks about school. Her tummy is tight."],
    ["comfort", "Someone sits with Ayla. Nobody hurries her."],
    ["try", "Ayla packs her bag. She does it herself."],
    ["succeed", "Ayla manages it. The day holds."],
    ["close", "Ayla sleeps. The new school waits."],
];

/**
 * The Full Story's Arc: the same movement with room around the middle
 * (ADR 0004 — twelve pages, not a six-page arc stretched).
 */
export const STORY_FULL_ARC: ComposedArc = {
    title: "The Last Ordinary Morning",
    beats: [
        ...STORY_ARC.beats.slice(0, 2),
        {
            id: "the-questions",
            label: "The questions",
            line: "Ayla asks the easy questions first, and keeps one harder one back.",
        },
        {
            id: "the-waiting",
            label: "The waiting",
            line: "The week before takes its own slow time.",
        },
        {
            id: "the-wobble",
            label: "The wobble",
            line: "The feeling gets bigger than Ayla is, at the worst moment.",
        },
        ...STORY_ARC.beats.slice(2, 4),
        {
            id: "saying-it",
            label: "Saying it out loud",
            line: "Ayla says the hard thing out loud, and nothing breaks.",
        },
        {
            id: "the-gate",
            label: "The gate",
            line: "Ayla walks to the gate on the morning itself.",
        },
        {
            id: "one-face",
            label: "One face",
            line: "One face in the new classroom turns out to be friendly.",
        },
        ...STORY_ARC.beats.slice(4, 6),
    ],
};

/**
 * The fragment of one page's prompt that is unique to that page.
 *
 * It is the page *number*, because that is the only thing in a composed
 * page's prompt that the other pages' prompts do not also contain.
 */
export function promptFor(beatId: string, kind: "short" | "full" = "short") {
    const arc = kind === "full" ? STORY_FULL_ARC : STORY_ARC;
    const index = arc.beats.findIndex((beat) => beat.id === beatId);
    return `This is page ${index + 1} of ${arc.beats.length}`;
}

/** The text one page comes back with. */
export function pageTextOf(beatId: string): string {
    return STORY_PAGES.find(([id]) => id === beatId)![1];
}

/**
 * The Scene Note one page comes back with (ADR 0012): what the illustrator
 * is shown instead of the page's words. Named after the beat so a test can
 * tell the illustrator was handed the note and not the text.
 */
export function sceneNoteOf(beatId: string): string {
    return `Ayla in the ${beatId} moment, a medium shot, the bottom third quiet.`;
}

export const STORY_COVER_SCENE_NOTE =
    "Ayla at her bedroom window, looking out toward a new school, the top third quiet sky.";

export const ALLOW = { allowed: true, reason: null };

export type StoryBackMatter = {
    title: string;
    dedication: string;
    parentLetter: {
        whatItDoes: string;
        howToUse: string;
        promptOne: string;
        promptTwo: string;
        promptThree: string;
    };
};

export const STORY_BACK_MATTER: StoryBackMatter = {
    // The cover carries the title the Guardian confirmed on the Blueprint;
    // the model is never asked for another, so this is the Arc's.
    title: STORY_ARC.title,
    dedication: "For Ayla, who is braver than she knows.",
    parentLetter: {
        whatItDoes:
            "This Story helps Ayla rehearse a big change in a safe place.",
        howToUse: "Read it together at bedtime and pause where she pauses.",
        promptOne: "What do you think Ayla was most worried about?",
        promptTwo: "What helped Ayla feel braver?",
        promptThree: "What would you pack for your own first day?",
    },
};

/**
 * Every model answer one clean generation needs: the pre-gate allow, a
 * controlled page per Beat with its moderation, and the S6 back matter with
 * its own.
 *
 * Order matters — the fake keeps the first registered stub whose key is in
 * the prompt — so the keys here are chosen not to contain one another.
 */
export function stubSafeStory(
    h: Pick<Harness, "ai">,
    situation = STORY_SITUATION,
): void {
    h.ai.stubText(situation, ALLOW);
    h.ai.stubText("one warm sentence to the child", {
        dedication: STORY_BACK_MATTER.dedication,
        coverSceneNote: STORY_COVER_SCENE_NOTE,
    });
    h.ai.stubText(STORY_BACK_MATTER.dedication, ALLOW);
    h.ai.stubText("Parent Letter", STORY_BACK_MATTER.parentLetter);
    h.ai.stubText("This Story helps", ALLOW);
    for (const [beatId, text] of STORY_PAGES) {
        h.ai.stubText(promptFor(beatId), {
            narration: text,
            sceneNote: sceneNoteOf(beatId),
        });
        h.ai.stubText(text, ALLOW);
    }
    // A Full Story's pages are numbered out of twelve, so they are different
    // keys and both sets can be registered without colliding.
    STORY_FULL_ARC.beats.forEach((beat, index) => {
        const text = `Page ${index + 1}. Ayla goes on with the day.`;
        h.ai.stubText(promptFor(beat.id, "full"), {
            narration: text,
            sceneNote: `Ayla, page ${index + 1}, a quiet moment in the day.`,
        });
        h.ai.stubText(text, ALLOW);
    });
}

/** The text one page of the Full Story comes back with. */
export function fullPageTextOf(beatId: string): string {
    const index = STORY_FULL_ARC.beats.findIndex((beat) => beat.id === beatId);
    return `Page ${index + 1}. Ayla goes on with the day.`;
}

/**
 * A Conversation thread, already said.
 *
 * The Conversation is kept server-side now, so `plan` and `start` read the
 * transcript and the Template from a thread rather than from their input. A
 * test that needs a Story to act on does not want to hold five turns with
 * an agent to get one, so it seeds the thread the turns would have left.
 */
export async function seedConversation(
    db: Database,
    childId: string,
    values: {
        said?: string;
        transcript?: ConversationTurn[];
        brief?: StoryBrief | null;
        scenarioId?: string | null;
        status?: ConversationStatus;
        form?: StoryForm;
    } = {},
): Promise<string> {
    const transcript =
        values.transcript ??
        (values.said === undefined
            ? []
            : [{ role: "guardian" as const, text: values.said }]);
    const [row] = await db
        .insert(storyConversation)
        .values({
            childId,
            title: transcript[0]?.text ?? null,
            transcript,
            // An explicit null is a thread with nothing understood yet.
            brief: values.brief === undefined ? STORY_BRIEF : values.brief,
            scenarioId: values.scenarioId ?? null,
            status: values.status ?? "ready",
            form: values.form ?? "book",
        })
        .returning();
    if (!row) throw new Error("could not seed a conversation");
    return row.id;
}

/**
 * A Story row of a given Form, seeded directly.
 *
 * `story.start` only ever makes a Book; a Film is started by the Film flow
 * (FM4). A test that needs a Film Story to act on — to prove the Book flow
 * refuses it, say — seeds the row the Film flow would have left, pinned to
 * the Child's current Profile Version, with no Pages and no Blueprint.
 */
export async function seedStory(
    db: Database,
    childId: string,
    values: { form?: StoryForm; status?: StoryStatus } = {},
): Promise<string> {
    const [owner] = await db
        .select({ profileVersionId: child.currentProfileVersionId })
        .from(child)
        .where(eq(child.id, childId))
        .limit(1);
    if (!owner?.profileVersionId) {
        throw new Error("could not seed a story: the Child has no Profile");
    }
    const [row] = await db
        .insert(story)
        .values({
            childId,
            profileVersionId: owner.profileVersionId,
            form: values.form ?? "book",
            status: values.status ?? "ready_for_review",
            intakeAnswers: {},
            brief: STORY_BRIEF,
        })
        .returning();
    if (!row) throw new Error("could not seed a story");
    return row.id;
}

/** The input `story.start` takes for this fixture's Story. */
export function startComposedStory(
    childId: string,
    kind: "short" | "full" = "short",
    conversationId?: string,
) {
    return {
        childId,
        kind,
        brief: STORY_BRIEF,
        arc: kind === "full" ? STORY_FULL_ARC : STORY_ARC,
        ...(conversationId ? { conversationId } : {}),
    };
}

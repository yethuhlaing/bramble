import { z } from "zod";

import type { ArcBeat } from "./arc";
import type { SkeletonKind } from "./skeleton";

/**
 * Shapes (SM2): the kind of story an Arc is.
 *
 * Every Story used to follow one six-part therapeutic movement whatever it
 * was about. That is right for a Child whose grandfather has died and wrong
 * for a Child nervous about a maths day, whose Story then described the
 * worry and stopped. A Shape is one of five movements, authored here as
 * data: Hard feeling is the movement that existed before, unchanged; the
 * other four let something happen.
 *
 * Each Shape carries a plain arc per kind. It is both the Shape's Beat
 * slots (its labels, in order) and what a composition that could not be
 * used falls back to, so the two cannot drift apart. The twelve-Beat arc is
 * the six-Beat movement with the middle carrying the added length (ADR
 * 0004: a Short Story is a complete arc, never a cut).
 *
 * A **Takeaway** is the one thought the Child is left with, said or thought
 * by the Hero on the last Page. Hard feeling carries none and lets the
 * composer invent nothing; the other four carry one and may invent small
 * plot events.
 *
 * Pure: no IO, no vendor imports.
 */

export const SHAPE_IDS = [
    "hard_feeling",
    "challenge",
    "kindness",
    "curiosity",
    "adventure",
] as const;
export type ShapeId = (typeof SHAPE_IDS)[number];
export const shapeIdSchema = z.enum(SHAPE_IDS);

/** The Shape every Story was before Shapes existed, and the safe default. */
export const HARD_FEELING: ShapeId = "hard_feeling";

/** The Shapes that carry a Takeaway and may invent, in table order. */
export const INVENTIVE_SHAPE_IDS = [
    "challenge",
    "kindness",
    "curiosity",
    "adventure",
] as const satisfies readonly ShapeId[];

export type Shape = {
    id: ShapeId;
    /** What a Guardian reads on the Storyline. */
    label: string;
    /** One line for the composer: what this kind of story does. */
    movement: string;
    /** The plain arc for each kind; its labels are the Shape's Beat slots. */
    arcs: Record<SkeletonKind, readonly ArcBeat[]>;
    /** Whether the Hero ends on a Takeaway. */
    carriesTakeaway: boolean;
    /** Whether the composer may invent plot events the Guardian did not give. */
    allowsInvention: boolean;
    /** The Takeaway a refused or missing one falls back to. Null when none is carried. */
    fallbackTakeaway: string | null;
    /** The premise a refused or missing one falls back to. `{name}` is the Child. */
    fallbackPremise: string;
};

/* ------------------------------------------------------------ Hard feeling */

/**
 * The movement a therapeutic picture book makes: an ordinary world, a
 * change, the feeling the change brings, being met in it, a try, and a new
 * ordinary that is not a return to the old one. This is the plain arc that
 * existed before Shapes, moved here unchanged.
 */
const HARD_FEELING_SHORT: readonly ArcBeat[] = [
    {
        id: "ordinary-world",
        label: "Ordinary world",
        line: "A day that looks like all the other days, and the small things that make it theirs.",
    },
    {
        id: "something-changes",
        label: "Something changes",
        line: "The thing this story is about arrives, and the ordinary day bends around it.",
    },
    {
        id: "the-feeling",
        label: "The feeling",
        line: "The feeling that comes with it, named plainly and not argued with.",
    },
    {
        id: "someone-notices",
        label: "Someone notices",
        line: "Someone sits down beside them, stays, and does not hurry it.",
    },
    {
        id: "the-try",
        label: "The try",
        line: "They try the small, possible thing — not the brave thing, the possible one.",
    },
    {
        id: "a-new-ordinary",
        label: "A new ordinary",
        line: "The day settles into a shape that holds them, changed and still theirs.",
    },
];

const HARD_FEELING_FULL: readonly ArcBeat[] = [
    HARD_FEELING_SHORT[0]!,
    {
        id: "a-change-is-coming",
        label: "A change is coming",
        line: "Something is different before anyone says so, and they notice it first.",
    },
    HARD_FEELING_SHORT[1]!,
    {
        id: "the-questions",
        label: "The questions",
        line: "The easy questions come out first, and one harder one stays underneath.",
    },
    HARD_FEELING_SHORT[2]!,
    {
        id: "the-waiting",
        label: "The waiting",
        line: "Waiting takes its own time, the way it does when something big is at the end of it.",
    },
    {
        id: "the-wobble",
        label: "The wobble",
        line: "The feeling gets bigger than they are, in the way it does at the worst moment.",
    },
    HARD_FEELING_SHORT[3]!,
    {
        id: "saying-it-out-loud",
        label: "Saying it out loud",
        line: "They say the hard thing out loud, and nothing breaks.",
    },
    HARD_FEELING_SHORT[4]!,
    {
        id: "something-of-their-own",
        label: "Something of their own",
        line: "They find the part of this that belongs to them alone.",
    },
    HARD_FEELING_SHORT[5]!,
];

/* --------------------------------------------------------------- Challenge */

const CHALLENGE_SHORT: readonly ArcBeat[] = [
    {
        id: "the-want",
        label: "The want",
        line: "They want to manage the thing this story is about, and want it badly.",
    },
    {
        id: "the-obstacle",
        label: "The obstacle",
        line: "Something stands in the way, and it is harder than it looked.",
    },
    {
        id: "the-first-try",
        label: "The first try fails",
        line: "They have a go, and it does not work this time.",
    },
    {
        id: "help-or-an-idea",
        label: "Help or an idea",
        line: "Someone helps, or a small idea arrives, and there is a new way to try.",
    },
    {
        id: "the-second-try",
        label: "The second try",
        line: "They try again, a little differently, and keep going when it wobbles.",
    },
    {
        id: "the-win",
        label: "The win",
        line: "They manage it, in their own way, and know that they did.",
    },
];

const CHALLENGE_FULL: readonly ArcBeat[] = [
    CHALLENGE_SHORT[0]!,
    {
        id: "getting-ready",
        label: "Getting ready",
        line: "They get ready for it, and the day it happens comes closer.",
    },
    CHALLENGE_SHORT[1]!,
    {
        id: "sizing-it-up",
        label: "Sizing it up",
        line: "They look at the hard part closely and see how big it is.",
    },
    CHALLENGE_SHORT[2]!,
    {
        id: "the-wobble",
        label: "The wobble",
        line: "For a moment they want to stop trying altogether.",
    },
    {
        id: "a-pause",
        label: "A pause",
        line: "They stop, breathe, and the feeling gets smaller again.",
    },
    CHALLENGE_SHORT[3]!,
    {
        id: "practising",
        label: "Practising",
        line: "They practise the new way where nobody is watching.",
    },
    CHALLENGE_SHORT[4]!,
    {
        id: "nearly-there",
        label: "Nearly there",
        line: "It nearly goes wrong again, and this time they keep going.",
    },
    CHALLENGE_SHORT[5]!,
];

/* ---------------------------------------------------------------- Kindness */

const KINDNESS_SHORT: readonly ArcBeat[] = [
    {
        id: "together",
        label: "Together",
        line: "They and someone they love are together, doing what they always do.",
    },
    {
        id: "the-rift",
        label: "The rift",
        line: "Something goes wrong between them, and they are apart.",
    },
    {
        id: "the-hurt",
        label: "The hurt",
        line: "It hurts, and they are not sure what to do with it.",
    },
    {
        id: "the-other-side",
        label: "Seeing the other side",
        line: "They see how it looked from the other one's side.",
    },
    {
        id: "the-repair",
        label: "The repair",
        line: "They take the first small step to put it right.",
    },
    {
        id: "closer-than-before",
        label: "Closer than before",
        line: "They are together again, and a little closer than before.",
    },
];

const KINDNESS_FULL: readonly ArcBeat[] = [
    KINDNESS_SHORT[0]!,
    {
        id: "what-they-share",
        label: "What they share",
        line: "The small things they share, which nobody else has.",
    },
    KINDNESS_SHORT[1]!,
    {
        id: "the-silence",
        label: "The silence",
        line: "Neither of them says anything, and the quiet goes on too long.",
    },
    KINDNESS_SHORT[2]!,
    {
        id: "missing-them",
        label: "Missing them",
        line: "They notice the gap where the other one usually is.",
    },
    {
        id: "a-question",
        label: "A question",
        line: "Someone asks what happened, and they tell it.",
    },
    KINDNESS_SHORT[3]!,
    {
        id: "finding-the-words",
        label: "Finding the words",
        line: "They work out what they want to say, and how.",
    },
    KINDNESS_SHORT[4]!,
    {
        id: "being-heard",
        label: "Being heard",
        line: "The other one listens, and says something back.",
    },
    KINDNESS_SHORT[5]!,
];

/* --------------------------------------------------------------- Curiosity */

const CURIOSITY_SHORT: readonly ArcBeat[] = [
    {
        id: "the-question",
        label: "The question",
        line: "A question about the thing this story is about will not leave them alone.",
    },
    {
        id: "setting-out",
        label: "Setting out",
        line: "They set out to find the answer for themselves.",
    },
    {
        id: "the-wrong-guess",
        label: "The wrong guess",
        line: "Their first guess turns out to be wrong.",
    },
    {
        id: "a-clue",
        label: "A clue",
        line: "They notice something small that points the right way.",
    },
    {
        id: "the-discovery",
        label: "The discovery",
        line: "They find out, and it makes sense now.",
    },
    {
        id: "telling-someone",
        label: "Telling someone",
        line: "They tell someone what they found, in their own words.",
    },
];

const CURIOSITY_FULL: readonly ArcBeat[] = [
    CURIOSITY_SHORT[0]!,
    {
        id: "asking-around",
        label: "Asking around",
        line: "They ask, and the answers do not quite fit.",
    },
    CURIOSITY_SHORT[1]!,
    {
        id: "looking-closely",
        label: "Looking closely",
        line: "They look closely at things they usually walk past.",
    },
    CURIOSITY_SHORT[2]!,
    {
        id: "puzzled",
        label: "Puzzled",
        line: "They are puzzled, and nearly give the question up.",
    },
    {
        id: "a-second-look",
        label: "A second look",
        line: "They go back and look again, more slowly.",
    },
    CURIOSITY_SHORT[3]!,
    {
        id: "following-it",
        label: "Following it",
        line: "They follow the clue one step at a time.",
    },
    CURIOSITY_SHORT[4]!,
    {
        id: "it-fits",
        label: "It fits",
        line: "The pieces fit together, and the question has its answer.",
    },
    CURIOSITY_SHORT[5]!,
];

/* --------------------------------------------------------------- Adventure */

const ADVENTURE_SHORT: readonly ArcBeat[] = [
    {
        id: "the-call",
        label: "The call",
        line: "Something calls them out of the ordinary day.",
    },
    {
        id: "setting-out",
        label: "Setting out",
        line: "They set out, with what they need and someone beside them.",
    },
    {
        id: "the-danger",
        label: "The danger",
        line: "Something in the way makes the going hard and a little scary.",
    },
    {
        id: "the-clever-turn",
        label: "The clever turn",
        line: "They think of a clever way around it.",
    },
    {
        id: "the-way-home",
        label: "The way home",
        line: "They find the way back, tired and pleased.",
    },
    {
        id: "home-changed",
        label: "Home changed",
        line: "Home is the same, and they are a little different in it.",
    },
];

const ADVENTURE_FULL: readonly ArcBeat[] = [
    ADVENTURE_SHORT[0]!,
    {
        id: "deciding-to-go",
        label: "Deciding to go",
        line: "They decide to go, even though a part of them would rather stay.",
    },
    ADVENTURE_SHORT[1]!,
    {
        id: "the-new-place",
        label: "The new place",
        line: "The new place is strange and interesting at once.",
    },
    ADVENTURE_SHORT[2]!,
    {
        id: "lost-for-a-moment",
        label: "Lost for a moment",
        line: "For a moment they do not know which way to go.",
    },
    {
        id: "holding-on",
        label: "Holding on",
        line: "They hold on to someone, or something, that feels like home.",
    },
    ADVENTURE_SHORT[3]!,
    {
        id: "over-the-top",
        label: "Over the top",
        line: "They get past the hard part, one step at a time.",
    },
    ADVENTURE_SHORT[4]!,
    {
        id: "almost-there",
        label: "Almost there",
        line: "They see home ahead, and walk the last bit slowly.",
    },
    ADVENTURE_SHORT[5]!,
];

/* ------------------------------------------------------------------ table */

export const SHAPES: Record<ShapeId, Shape> = {
    hard_feeling: {
        id: "hard_feeling",
        label: "A hard feeling, met",
        movement:
            "A hard feeling, named plainly and met by someone who stays. Nothing is fixed, won or learned.",
        arcs: { short: HARD_FEELING_SHORT, full: HARD_FEELING_FULL },
        carriesTakeaway: false,
        allowsInvention: false,
        fallbackTakeaway: null,
        fallbackPremise: "{name} meets a hard feeling, and is not alone in it.",
    },
    challenge: {
        id: "challenge",
        label: "A challenge, overcome",
        movement:
            "The child wants something, is stopped, fails once, finds help or an idea, and gets there.",
        arcs: { short: CHALLENGE_SHORT, full: CHALLENGE_FULL },
        carriesTakeaway: true,
        allowsInvention: true,
        fallbackTakeaway: "I can try again, a little differently.",
        fallbackPremise:
            "{name} wants to manage something hard, trips up once, and gets there.",
    },
    kindness: {
        id: "kindness",
        label: "A friendship, repaired",
        movement:
            "Two people who belong together fall out, the child sees the other side, and they mend it.",
        arcs: { short: KINDNESS_SHORT, full: KINDNESS_FULL },
        carriesTakeaway: true,
        allowsInvention: true,
        fallbackTakeaway: "Saying sorry and listening can mend things.",
        fallbackPremise:
            "{name} falls out with someone they love, and finds a way back.",
    },
    curiosity: {
        id: "curiosity",
        label: "A question, answered",
        movement:
            "The child wants to know something, guesses wrong, follows a clue, and finds out.",
        arcs: { short: CURIOSITY_SHORT, full: CURIOSITY_FULL },
        carriesTakeaway: true,
        allowsInvention: true,
        fallbackTakeaway: "If I keep asking, I can find out.",
        fallbackPremise:
            "{name} wonders about something, guesses wrong, and finds out.",
    },
    adventure: {
        id: "adventure",
        label: "An adventure, had",
        movement:
            "The child sets out, meets something in the way, gets round it cleverly, and comes home changed.",
        arcs: { short: ADVENTURE_SHORT, full: ADVENTURE_FULL },
        carriesTakeaway: true,
        allowsInvention: true,
        fallbackTakeaway: "I can be brave and still come home.",
        fallbackPremise:
            "{name} sets out on a small adventure and comes home a little braver.",
    },
};

export function shapeOf(id: ShapeId): Shape {
    return SHAPES[id];
}

/** A Shape's Beat slots for a kind: the plain arc's ids and labels, in order. */
export function shapeBeatSlots(
    id: ShapeId,
    kind: SkeletonKind,
): { id: string; label: string }[] {
    return SHAPES[id].arcs[kind].map(({ id: beatId, label }) => ({
        id: beatId,
        label,
    }));
}

/** The premise a Story of this Shape falls back to, for this Child. */
export function fallbackPremise(id: ShapeId, childName: string): string {
    return SHAPES[id].fallbackPremise.replace("{name}", childName);
}

/** A shape id read from anything, or null when it is not one. */
export function parseShapeId(value: unknown): ShapeId | null {
    const parsed = shapeIdSchema.safeParse(value);
    return parsed.success ? parsed.data : null;
}

/* --------------------------------------------------- the heavy-topic lock */

/**
 * The topic a Situation is classified into, server-side, before the Arc is
 * composed. Only the categories on `UNLOCKED_TOPICS` may be told as a Shape
 * other than Hard feeling.
 */
export const TOPIC_CATEGORIES = {
    loss_or_death: "someone or a pet has died, is dying, or is gone for good",
    serious_illness: "a serious illness or injury, theirs or someone close",
    separation:
        "parents separating or divorcing, a parent leaving, prison, deployment, foster or care moves",
    abuse_adjacent:
        "abuse, neglect, violence at home, unsafe adults, or anything near them",
    fear: "a fear or anxiety that frightens them: nightmares, phobias, panic",
    school: "school, nursery, learning, tests, a new class or teacher",
    friendship: "friends, falling out, sharing, being left out, making friends",
    new_sibling: "a new baby or a new step-sibling arriving",
    moving_home: "moving house, a new room, a new town",
    milestone:
        "an everyday first or milestone: potty, bedtime, haircut, dentist, swimming, a new club",
    everyday: "anything else ordinary in a normal week",
} as const;
export type TopicCategory = keyof typeof TOPIC_CATEGORIES;
export const topicCategorySchema = z.enum(
    Object.keys(TOPIC_CATEGORIES) as [TopicCategory, ...TopicCategory[]],
);

/** The everyday topics. Anything not listed here is locked. */
const UNLOCKED_TOPICS: ReadonlySet<string> = new Set<TopicCategory>([
    "school",
    "friendship",
    "new_sibling",
    "moving_home",
    "milestone",
    "everyday",
]);

/**
 * Whether a Situation of this topic is held to Hard feeling.
 *
 * Read as an allow list, not a block list: a missing or unrecognised
 * category is locked, so a classifier that fails or invents a category can
 * never hand a grieving Child a "try harder" Story.
 */
export function isLockedToHardFeeling(
    category: string | null | undefined,
): boolean {
    return !category || !UNLOCKED_TOPICS.has(category);
}

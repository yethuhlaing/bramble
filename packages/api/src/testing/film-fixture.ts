import { NARRATION_VOICES } from "@bramble/ai/voices";
import type { Stitcher } from "@bramble/film";
import type { FakeJobsOptions } from "@bramble/jobs";

import { runAnimateFilm } from "../jobs/animateFilm";
import { runGenerateFilm } from "../jobs/generateFilm";
import type { AuthedHarness } from "./fixtures";
import {
    ALLOW,
    fullPageTextOf,
    pageTextOf,
    promptFor,
    sceneNoteOf,
    stubSafeStory,
    STORY_ARC,
    STORY_BRIEF,
    STORY_FULL_ARC,
    STORY_PROFILE,
    STORY_SITUATION,
} from "./story-fixture";

/**
 * A Film, end to end, for caller tests (SM17–SM19): a Child with a
 * Character Sheet, a Conversation forked into a Film and confirmed on its
 * Blueprint, and both Film jobs run inline the way `story/generate` runs in
 * the Finalise tests — drawing the Storyboard, then animating it.
 */

/** The Conversation turn's prompt marker, for stubbing the agent's reply. */
const TURN_KEY = "The conversation so far:";

/** Where the emails' links point in tests. */
export const FILM_BASE_URL = "https://bramble.test.invalid";

export const FILM_CONFIRMED = {
    settings: {
        format: "landscape",
        mood: "brave",
        setting: "adventure",
        light: "dusk",
        season: "autumn",
    },
    voice: NARRATION_VOICES[1]!.id,
    ambience: true,
} as const;

export type FilmSettings = {
    format: "portrait" | "landscape" | "square";
    mood: "gentle" | "playful" | "brave" | "cosy" | "silly";
    setting: "everyday" | "nature" | "dreamlike" | "adventure";
    light: "morning" | "daylight" | "golden_hour" | "dusk" | "night";
    season: "spring" | "summer" | "autumn" | "winter";
};

export type FilmJobOptions = {
    /**
     * The stitcher the animation is handed, read at each run so a test can
     * swap in one that breaks. The harness's fake when absent.
     */
    stitcher?: () => Stitcher | undefined;
};

/**
 * Both Film jobs, inline, against the harness `h()` returns. A getter, so
 * the handlers can be passed to `createAuthedHarness` before it exists.
 */
export function filmJobHandlers(
    h: () => AuthedHarness,
    options: FilmJobOptions = {},
): NonNullable<FakeJobsOptions["handlers"]> {
    const notify = () => ({ email: h().email, baseUrl: FILM_BASE_URL });
    return {
        "film/generate": (payload, step) =>
            runGenerateFilm(
                {
                    db: h().db,
                    ai: h().context.ai,
                    cache: h().context.cache,
                    storage: h().context.storage,
                    notify: notify(),
                },
                payload,
                step,
                2,
            ),
        "film/animate": (payload, step) =>
            runAnimateFilm(
                {
                    db: h().db,
                    ai: h().context.ai,
                    storage: h().context.storage,
                    cache: h().context.cache,
                    stitcher: options.stitcher?.() ?? h().stitcher,
                    notify: notify(),
                },
                payload,
                step,
                2,
            ),
    };
}

/** A Child who can be filmed: a Profile and a Character Sheet. */
export async function createFilmChild(
    h: AuthedHarness,
    profile: Parameters<AuthedHarness["caller"]["child"]["create"]>[0] = {
        ...STORY_PROFILE,
    },
): Promise<string> {
    const view = await h.caller.child.create(profile);
    await h.caller.characterSheet.generate({ childId: view.id });
    return view.id;
}

/**
 * A Conversation talked through the one door (`story.converse`) in one
 * turn the agent found enough, and planned. The thread every Film test
 * forks from. With no compose stub the plan is the plain arc, which is
 * still a plan.
 */
export async function plannedThread(
    h: AuthedHarness,
    childId: string,
    kind: "short" | "full" = "short",
): Promise<string> {
    h.ai.stubText(STORY_SITUATION, ALLOW);
    h.ai.stubText(TURN_KEY, {
        summary: STORY_BRIEF.summary,
        notes: STORY_BRIEF.notes,
        reply: "I have enough. Shall I plan it?",
        enough: true,
    });
    const turn = await h.caller.story.converse({
        childId,
        text: STORY_SITUATION,
    });
    if (turn.outcome !== "ready") {
        throw new Error(`the telling did not reach ready: ${turn.outcome}`);
    }
    await h.caller.story.plan({
        childId,
        kind,
        brief: STORY_BRIEF,
        conversationId: turn.conversationId,
    });
    return turn.conversationId;
}

/** A planned Conversation, forked into a Film on the Blueprint. */
export async function forkedFilm(
    h: AuthedHarness,
    childId: string,
    kind: "short" | "full" = "short",
): Promise<{ storyId: string; conversationId: string }> {
    const conversationId = await plannedThread(h, childId, kind);
    return h.caller.film.start({ childId, conversationId, kind });
}

/** A Film telling, talked through, planned, forked and confirmed: ready to make. */
export async function confirmedFilm(
    h: AuthedHarness,
    childId: string,
    choices: {
        settings?: Partial<FilmSettings>;
        voice?: string;
        ambience?: boolean;
    } = {},
): Promise<{ storyId: string; conversationId: string }> {
    const started = await forkedFilm(h, childId);
    await h.caller.film.confirmSettings({
        childId,
        conversationId: started.conversationId,
        settings: { ...FILM_CONFIRMED.settings, ...choices.settings },
        voice: choices.voice ?? FILM_CONFIRMED.voice,
        ambience: choices.ambience ?? FILM_CONFIRMED.ambience,
    });
    return started;
}

/** The Motion Note one Shot comes back with. */
export function motionNoteOf(beatId: string): string {
    return `Ayla breathes slowly in the ${beatId} moment; nothing else moves.`;
}

/**
 * Every model answer one clean Film drawing needs: a Book's, with each
 * Shot's writer also returning its Motion Note. The page stubs replace the
 * Book's under the same keys, so their moderation stubs still answer.
 */
export function stubSafeFilm(h: Pick<AuthedHarness, "ai">): void {
    stubSafeStory(h);
    for (const beat of STORY_ARC.beats) {
        h.ai.stubText(promptFor(beat.id), {
            narration: pageTextOf(beat.id),
            sceneNote: sceneNoteOf(beat.id),
            motionNote: motionNoteOf(beat.id),
        });
    }
    STORY_FULL_ARC.beats.forEach((beat, index) => {
        h.ai.stubText(promptFor(beat.id, "full"), {
            narration: fullPageTextOf(beat.id),
            sceneNote: `Ayla, page ${index + 1}, a quiet moment in the day.`,
            motionNote: motionNoteOf(beat.id),
        });
    });
}

/** Draws the Film's Storyboard and reads where it is. */
export async function drawStoryboard(
    h: AuthedHarness,
    childId: string,
    storyId: string,
) {
    stubSafeFilm(h);
    await h.caller.film.generate({ childId, storyId });
    return h.caller.film.get({ childId, storyId });
}

/** A Film drawn to its Storyboard and animated: waiting at review. */
export async function animatedFilm(
    h: AuthedHarness,
    childId: string,
    choices: Parameters<typeof confirmedFilm>[2] = {},
): Promise<{ storyId: string; conversationId: string }> {
    const started = await confirmedFilm(h, childId, choices);
    await drawStoryboard(h, childId, started.storyId);
    await h.caller.film.animate({ childId, storyId: started.storyId });
    return started;
}

/** A Film made the whole way: drawn, animated, watched and accepted. */
export async function makeFilm(
    h: AuthedHarness,
    childId: string,
    choices: Parameters<typeof confirmedFilm>[2] = {},
): Promise<{ storyId: string; filmId: string }> {
    const { storyId } = await animatedFilm(h, childId, choices);
    const { filmId } = await h.caller.film.accept({ childId, storyId });
    return { storyId, filmId };
}

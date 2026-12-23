import { eventType } from "inngest";
import { z } from "zod";

/**
 * The event registry. **One typed registry, defined here.**
 *
 * The publish interface accepts only a registered name with its declared
 * payload type, so an unregistered or misshapen event is a compile error.
 */

/**
 * Every event carries the request identifier that caused it. One identifier
 * links a user action to its background work and its provider calls.
 *
 * The field is declared per schema, and `assertEveryEventCarriesRequestId`
 * below makes omitting it a compile error rather than a convention.
 */
const requestId = z.string().min(1);

export const EVENTS = {
    /**
     * A trivial job used to demonstrate the progress channel end to end. Not a
     * product event: product events arrive with the features that publish them.
     */
    "platform/progress.demo": eventType("platform/progress.demo", {
        schema: z.object({
            requestId,
            jobId: z.string().min(1),
            steps: z.number().int().min(1).max(20),
        }),
    }),
    /**
     * Generate a Story's Pages from its pinned Skeleton version, Profile
     * Version and Intake answers (S4). Progress is published under the
     * Story id, so `storyId` is also the progress channel's job id.
     */
    "story/generate": eventType("story/generate", {
        schema: z.object({
            requestId,
            storyId: z.string().min(1),
        }),
    }),
    /**
     * Render a Book's Editions (S11, ADR 0012): the web Edition and the
     * screen PDF, as two parallel steps, the moment a Story is finalised.
     * Progress is published under the Book id.
     */
    /**
     * Carry out the actions an editing turn decided on (ADR 0012): rewrite
     * or redraw pages, insert or remove one, change a Story Setting. The
     * actions are validated by `@bramble/story`'s `editActionSchema` at the
     * router; here they are an opaque list the job re-validates.
     */
    "story/edit": eventType("story/edit", {
        schema: z.object({
            requestId,
            storyId: z.string().min(1),
            actions: z.array(z.unknown()).min(1).max(12),
        }),
    }),
    /**
     * Draw a Film Story's Storyboard from its frozen Blueprint (SM17, ADR
     * 0014): the same writing and drawing as a Book's, one Shot per Beat —
     * short words, a still with no Text Well, a Motion Note — then the
     * Story waits at Storyboard for the Guardian. Published by
     * `film.generate` once the Storyboard charge has landed. Progress is
     * published under the Story id.
     */
    "film/generate": eventType("film/generate", {
        schema: z.object({
            requestId,
            storyId: z.string().min(1),
        }),
    }),
    /**
     * Animate a Film from its Storyboard (SM19): a Narration and a
     * generated clip per Shot, assembled with the Cover, then the Story
     * waits at review. Published by `film.animate` once the Animate charge
     * has landed. Progress is published under the Story id, the channel the
     * drawing used.
     */
    "film/animate": eventType("film/animate", {
        schema: z.object({
            requestId,
            storyId: z.string().min(1),
        }),
    }),
    /**
     * Make a Read-Along of a finalised Book in one Voice (SM7, ADR 0014):
     * a baked frame and a Narration per Page from the Book's frozen
     * content, stitched as a Film's Pages are. Published by
     * `readAlong.request`; progress is published under the Read-Along's own
     * channel, one per Book and Voice.
     */
    "book/read-along": eventType("book/read-along", {
        schema: z.object({
            requestId,
            bookId: z.string().min(1),
            childId: z.string().min(1),
            /** An id from `NARRATION_VOICES`. */
            voice: z.string().min(1),
            /** Resolved where there is a session, as the Book's Editions are. */
            watermark: z.boolean(),
        }),
    }),
    "book/render-editions": eventType("book/render-editions", {
        schema: z.object({
            requestId,
            bookId: z.string().min(1),
            childId: z.string().min(1),
            /** Resolved where there is a session: a free-tier Book is stamped. */
            watermark: z.boolean(),
        }),
    }),
} as const;

export type EventRegistry = typeof EVENTS;
export type EventName = keyof EventRegistry;

/** The full payload, including the request identifier. */
export type EventPayload<Name extends EventName> = z.infer<
    EventRegistry[Name]["schema"]
>;

/** What a caller supplies: the payload minus the envelope the package adds. */
export type EventInput<Name extends EventName> = Omit<
    EventPayload<Name>,
    "requestId"
>;

/**
 * Compile-time guard. An event schema without a `requestId: string` fails to
 * satisfy this mapped type, and the registry stops type checking.
 */
type RequestIdCarrier = { requestId: string };
const assertEveryEventCarriesRequestId: {
    [Name in EventName]: EventPayload<Name> extends RequestIdCarrier
        ? true
        : never;
} = {
    "platform/progress.demo": true,
    "story/generate": true,
    "story/edit": true,
    "film/generate": true,
    "film/animate": true,
    "book/render-editions": true,
    "book/read-along": true,
};
void assertEveryEventCarriesRequestId;

export const EVENT_NAMES = Object.keys(EVENTS) as EventName[];

export function isEventName(value: string): value is EventName {
    return Object.hasOwn(EVENTS, value);
}

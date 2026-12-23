import type { Database } from "@bramble/db";
import { user } from "@bramble/db/schema/auth";
import { child, guardianship, profileVersion } from "@bramble/db/schema/child";
import { userPreferences } from "@bramble/db/schema/preferences";
import { story } from "@bramble/db/schema/story";
import type { Email, EmailMessage } from "@bramble/email";
import {
    filmFailedEmail,
    filmReadyEmail,
    storyReadyEmail,
    unsubscribeUrl,
} from "@bramble/email";
import { eq } from "drizzle-orm";

/**
 * Telling a Guardian their story has finished (W8), or their Film has —
 * made or failed (FM7).
 *
 * Generation takes minutes, which is long enough to close the laptop. The
 * Home's Conversations list is the way back for someone who is still here;
 * this is the way back for someone who is not.
 *
 * Three rules, all of them about not being a nuisance:
 *
 *   - **It never throws.** A story that generated successfully must not be
 *     reported as failed because a mail provider had a bad minute. Every
 *     failure is swallowed and reported through `onProblem`, which the
 *     application points at its logger.
 *   - **It asks first.** A Guardian who has turned the email off gets
 *     nothing, and a Guardian with no preferences row gets it, because the
 *     column defaults to on and this is the email people actually want.
 *   - **It carries the way out.** Every message goes with a working
 *     unsubscribe link, which is also the RFC 8058 one-click target.
 */
export type NotifyServices = {
    db: Database;
    email: Email;
    /** The app's own base URL — where the link in the email points. */
    baseUrl: string;
    onProblem?: (message: string) => void;
};

/** One Guardian to tell, with their choice and their way out. */
type Recipient = {
    email: string;
    /** Null when no preferences row exists: no choice made, default on. */
    notify: boolean | null;
    token: string | null;
};

/**
 * Who hears about one Story, and the Child's name to greet them with:
 * every Guardian of the Child, each with their address, their choice and
 * their unsubscribe token. A Guardian who has never saved a preference has
 * no `user_preferences` row, hence the left join and the null-means-yes.
 */
async function audienceOf(
    db: Database,
    childId: string,
): Promise<{ childName: string; recipients: Recipient[] }> {
    const recipients = await db
        .select({
            email: user.email,
            notify: userPreferences.notifyStoryReady,
            token: userPreferences.unsubscribeToken,
        })
        .from(guardianship)
        .innerJoin(user, eq(user.id, guardianship.guardianId))
        .leftJoin(
            userPreferences,
            eq(userPreferences.userId, guardianship.guardianId),
        )
        .where(eq(guardianship.childId, childId));

    // The name lives on the current Profile Version, not on the Child
    // (ADR 0002), so it is a join rather than a column read.
    const [named] = await db
        .select({ name: profileVersion.name })
        .from(child)
        .innerJoin(
            profileVersion,
            eq(profileVersion.id, child.currentProfileVersionId),
        )
        .where(eq(child.id, childId))
        .limit(1);

    return { childName: named?.name ?? "your child", recipients };
}

/**
 * Sends one message to every Guardian who has not turned it off. Each
 * carries a working way out: the one-click target, or Settings for a
 * Guardian with no stored token — there is nothing stored to switch off yet.
 */
async function sendToAudience(
    services: NotifyServices,
    recipients: Recipient[],
    label: string,
    compose: (recipient: {
        to: string;
        unsubscribeUrl: string;
    }) => EmailMessage,
): Promise<void> {
    const { email, baseUrl } = services;
    for (const recipient of recipients) {
        if (recipient.notify === false) continue;
        const link = recipient.token
            ? unsubscribeUrl(baseUrl, recipient.token, "story_ready")
            : new URL("/settings", baseUrl).toString();
        const result = await email.send(
            compose({ to: recipient.email, unsubscribeUrl: link }),
        );
        if (!result.sent) {
            services.onProblem?.(`${label} email not sent: ${result.reason}`);
        }
    }
}

export async function notifyStoryReady(
    services: NotifyServices,
    storyId: string,
): Promise<void> {
    const { db, email, baseUrl } = services;

    if (!email.enabled) return;

    try {
        // The Story's own row, read here rather than passed in: the title is
        // written during generation, and a caller holding a value from
        // before that wrote it would send "a new story is ready" for a story
        // that has a name.
        const [row] = await db
            .select({
                childId: story.childId,
                title: story.title,
            })
            .from(story)
            .where(eq(story.id, storyId))
            .limit(1);

        if (!row) return;

        const { childName, recipients } = await audienceOf(db, row.childId);
        const storyUrl = new URL(
            `/stories/${storyId}?child=${row.childId}`,
            baseUrl,
        ).toString();

        await sendToAudience(services, recipients, "story-ready", (to) =>
            storyReadyEmail({
                to: to.to,
                childName,
                storyTitle: row.title,
                storyUrl,
                unsubscribeUrl: to.unsubscribeUrl,
            }),
        );
    } catch (error) {
        services.onProblem?.(
            `story-ready notification failed: ${
                error instanceof Error ? error.message : String(error)
            }`,
        );
    }
}

/**
 * Where a Film got to: ready for the Guardian to watch at review (SM19), or
 * failed. One email per ending, sent from its own step after it is recorded.
 */
export type FilmOutcome = { ready: boolean };

/**
 * Telling a Guardian their Film is ready to watch, or that it did not come
 * out (FM7). The same rules as `notifyStoryReady` — never throws, asks
 * first, carries the way out — and the same preference: a Guardian who
 * turned off "tell me when it is ready" has turned it off for Films too.
 *
 * Both link to `/films/<storyId>`: a ready Film is reviewed and accepted
 * there before it reaches the Library, and a failed one shows its reason
 * and "Try again".
 */
export async function notifyFilm(
    services: NotifyServices,
    storyId: string,
    outcome: FilmOutcome,
): Promise<void> {
    const { db, email, baseUrl } = services;

    if (!email.enabled) return;

    try {
        // Read now, not passed in: the failure reason is written by the
        // step before this one, and the title during generation.
        const [row] = await db
            .select({
                childId: story.childId,
                title: story.title,
                failureReason: story.failureReason,
                failureCode: story.failureCode,
            })
            .from(story)
            .where(eq(story.id, storyId))
            .limit(1);

        if (!row) return;

        const { childName, recipients } = await audienceOf(db, row.childId);
        const link = (id: string) =>
            new URL(`/films/${id}?child=${row.childId}`, baseUrl).toString();

        if (outcome.ready) {
            const filmUrl = link(storyId);
            await sendToAudience(services, recipients, "film-ready", (to) =>
                filmReadyEmail({
                    to: to.to,
                    childName,
                    filmTitle: row.title,
                    filmUrl,
                    unsubscribeUrl: to.unsubscribeUrl,
                }),
            );
        } else {
            const retryUrl = link(storyId);
            await sendToAudience(services, recipients, "film-failed", (to) =>
                filmFailedEmail({
                    to: to.to,
                    childName,
                    filmTitle: row.title,
                    reason: row.failureReason,
                    canRetry: row.failureCode !== "refused",
                    retryUrl,
                    unsubscribeUrl: to.unsubscribeUrl,
                }),
            );
        }
    } catch (error) {
        services.onProblem?.(
            `film notification failed: ${
                error instanceof Error ? error.message : String(error)
            }`,
        );
    }
}

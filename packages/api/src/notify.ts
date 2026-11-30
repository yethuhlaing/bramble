import type { Database } from "@bramble/db";
import { user } from "@bramble/db/schema/auth";
import { child, guardianship, profileVersion } from "@bramble/db/schema/child";
import { userPreferences } from "@bramble/db/schema/preferences";
import { story } from "@bramble/db/schema/story";
import type { Email } from "@bramble/email";
import { storyReadyEmail, unsubscribeUrl } from "@bramble/email";
import { eq } from "drizzle-orm";

/**
 * Telling a Guardian their story has finished (W8).
 *
 * Generation takes minutes, which is long enough to close the laptop. The
 * Home's "On the desk" list is the way back for someone who is still here;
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

        // Every Guardian of this Child, with their address, their choice and
        // their unsubscribe token — one read. A Guardian who has never saved
        // a preference has no `user_preferences` row, hence the left join
        // and the null-means-yes below.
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
            .where(eq(guardianship.childId, row.childId));

        // The name lives on the current Profile Version, not on the Child
        // (ADR 0002), so it is a join rather than a column read.
        const [named] = await db
            .select({ name: profileVersion.name })
            .from(child)
            .innerJoin(
                profileVersion,
                eq(profileVersion.id, child.currentProfileVersionId),
            )
            .where(eq(child.id, row.childId))
            .limit(1);

        const childName = named?.name ?? "your child";
        const storyUrl = new URL(
            `/stories/${storyId}?child=${row.childId}`,
            baseUrl,
        ).toString();

        for (const recipient of recipients) {
            // No row means no choice made, and the default is on.
            if (recipient.notify === false) continue;
            // No row also means no token. The link has to work, so a
            // Guardian without one gets the Settings page instead of a
            // one-click target — there is nothing stored to switch off yet.
            const link = recipient.token
                ? unsubscribeUrl(baseUrl, recipient.token, "story_ready")
                : new URL("/settings", baseUrl).toString();

            const result = await email.send(
                storyReadyEmail({
                    to: recipient.email,
                    childName,
                    storyTitle: row.title,
                    storyUrl,
                    unsubscribeUrl: link,
                }),
            );

            if (!result.sent) {
                services.onProblem?.(
                    `story-ready email not sent: ${result.reason}`,
                );
            }
        }
    } catch (error) {
        services.onProblem?.(
            `story-ready notification failed: ${
                error instanceof Error ? error.message : String(error)
            }`,
        );
    }
}

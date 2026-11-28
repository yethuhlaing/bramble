import type { Session } from "@bramble/auth";
import { user } from "@bramble/db/schema/auth";
import { AGE_BANDS, type SkeletonKind } from "@bramble/story";
import { beforeAll, describe, expect, test } from "vitest";

import { createHarness, type Harness } from "../testing/harness";

function makeSkeleton(kind: SkeletonKind, beatCount: number) {
    return {
        kind,
        beats: Array.from({ length: beatCount }, (_, i) => ({
            id: `beat-${i + 1}`,
            requiredVariables: ["childName"],
            variants: Object.fromEntries(
                AGE_BANDS.map((band) => [
                    band,
                    [
                        {
                            id: `beat-${i + 1}-${band}`,
                            guidance: `Beat ${i + 1} for ages ${band}.`,
                        },
                    ],
                ]),
            ),
        })),
    };
}

async function createContentOpsHarness(): Promise<Harness> {
    const id = crypto.randomUUID();
    const email = `${id}@test.invalid`;
    const now = new Date();
    const bootstrap = createHarness();
    await bootstrap.db.insert(user).values({ id, name: "Content Ops", email });
    const session = {
        user: {
            id,
            name: "Content Ops",
            email,
            emailVerified: false,
            image: null,
            createdAt: now,
            updatedAt: now,
        },
        session: {
            id: crypto.randomUUID(),
            userId: id,
            token: id,
            expiresAt: new Date(Date.now() + 3_600_000),
            createdAt: now,
            updatedAt: now,
            ipAddress: null,
            userAgent: null,
        },
    } as Session;
    return createHarness({ session });
}

function uniqueSlug(prefix: string): string {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

/** The prompts a Template offers. Three is the authoring floor (S3). */
const INTAKE_QUESTIONS = [
    { key: "petName", label: "What is the pet called?", type: "text" as const },
    { key: "when", label: "When did it happen?", type: "date" as const },
    {
        key: "reaction",
        label: "How is your child reacting so far?",
        type: "select" as const,
        options: ["excited", "worried", "hasn't noticed"],
    },
];

async function createScenario(h: Harness, slug: string) {
    return h.caller.scenario.create({
        slug,
        category: "loss-and-grief",
        title: "Saying goodbye to a pet",
        blurb: "For a child whose pet has died or is dying.",
        ageBands: ["5-7", "8-10"],
        sensitive: true,
    });
}

/** Authors, signs off, sample-approves and sets live one skeleton version. */
async function takeSkeletonLive(
    h: Harness,
    scenarioId: string,
    kind: SkeletonKind,
) {
    const version = await h.caller.scenario.authorSkeleton({
        scenarioId,
        skeleton: makeSkeleton(kind, kind === "short" ? 6 : 9),
    });
    await h.caller.scenario.signOffSkeleton({
        skeletonVersionId: version.id,
        reviewedBy: "Dr Example, Child Psychologist",
    });
    await h.caller.scenario.approveSample({
        skeletonVersionId: version.id,
        sampleNotes: "Sample output read and approved.",
    });
    return h.caller.scenario.setSkeletonLive({ skeletonVersionId: version.id });
}

describe("scenario router", () => {
    let h: Harness;

    beforeAll(async () => {
        h = await createContentOpsHarness();
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    test("authoring a new Scenario needs no deploy: created through the router, it is retrievable", async () => {
        const slug = uniqueSlug("new-sibling");
        const created = await createScenario(h, slug);
        const fetched = await h.caller.scenario.get({ slug });
        expect(fetched.id).toBe(created.id);
        expect(fetched.title).toBe("Saying goodbye to a pet");
    });

    test("an invalid Skeleton is rejected at authoring time", async () => {
        const scenario = await createScenario(h, uniqueSlug("invalid"));
        await expect(
            h.caller.scenario.authorSkeleton({
                scenarioId: scenario.id,
                // A Short Skeleton must have exactly six Beats (ADR 0004).
                skeleton: makeSkeleton("short", 5),
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    });

    test("a live Skeleton version is immutable; changes create a new version", async () => {
        const scenario = await createScenario(h, uniqueSlug("immutable"));
        const live = await takeSkeletonLive(h, scenario.id, "full");

        await expect(
            h.caller.scenario.updateSkeleton({
                skeletonVersionId: live.id,
                skeleton: makeSkeleton("full", 8),
            }),
        ).rejects.toMatchObject({ code: "CONFLICT" });

        const next = await h.caller.scenario.authorSkeleton({
            scenarioId: scenario.id,
            skeleton: makeSkeleton("full", 8),
        });
        expect(next.version).toBe(live.version + 1);
        expect(next.status).toBe("draft");
    });

    test("every live version records which clinician reviewed it and when", async () => {
        const scenario = await createScenario(h, uniqueSlug("signoff"));
        const version = await h.caller.scenario.authorSkeleton({
            scenarioId: scenario.id,
            skeleton: makeSkeleton("full", 9),
        });

        // Without clinical sign-off it cannot go live.
        await h.caller.scenario.approveSample({
            skeletonVersionId: version.id,
            sampleNotes: "ok",
        });
        await expect(
            h.caller.scenario.setSkeletonLive({
                skeletonVersionId: version.id,
            }),
        ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

        await h.caller.scenario.signOffSkeleton({
            skeletonVersionId: version.id,
            reviewedBy: "Dr Example, Child Psychologist",
        });
        const live = await h.caller.scenario.setSkeletonLive({
            skeletonVersionId: version.id,
        });
        expect(live.reviewedBy).toBe("Dr Example, Child Psychologist");
        expect(live.reviewedAt).toBeTruthy();
    });

    test("a sample-output review step gates going live", async () => {
        const scenario = await createScenario(h, uniqueSlug("sample"));
        const version = await h.caller.scenario.authorSkeleton({
            scenarioId: scenario.id,
            skeleton: makeSkeleton("full", 9),
        });
        await h.caller.scenario.signOffSkeleton({
            skeletonVersionId: version.id,
            reviewedBy: "Dr Example, Child Psychologist",
        });

        // Signed off but sample output not yet reviewed: not live.
        await expect(
            h.caller.scenario.setSkeletonLive({
                skeletonVersionId: version.id,
            }),
        ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

        await h.caller.scenario.approveSample({
            skeletonVersionId: version.id,
            sampleNotes: "Read three sample stories; arc holds.",
        });
        const live = await h.caller.scenario.setSkeletonLive({
            skeletonVersionId: version.id,
        });
        expect(live.status).toBe("live");
    });

    test("a Template cannot go live with nothing to fill in", async () => {
        // A catalogue entry used to need both Skeleton kinds signed off and
        // live, because a Scenario *was* the Story. Under ADR 0009 it is a
        // Template: a prefilled Brief and a few prompts, with the Story
        // composed from what a Guardian writes under them. So what it needs
        // is the thing it actually contributes.
        const scenario = await createScenario(h, uniqueSlug("golive"));

        await expect(
            h.caller.scenario.goLive({ scenarioId: scenario.id }),
        ).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });

        await h.caller.scenario.setIntakeQuestions({
            scenarioId: scenario.id,
            questions: INTAKE_QUESTIONS,
        });
        const live = await h.caller.scenario.goLive({
            scenarioId: scenario.id,
        });
        expect(live.liveAt).toBeTruthy();
    });

    test("the catalogue lists live Scenarios by category, stating what each is for and which Age Bands it suits", async () => {
        const slug = uniqueSlug("catalogue");
        const scenario = await createScenario(h, slug);
        await h.caller.scenario.setIntakeQuestions({
            scenarioId: scenario.id,
            questions: INTAKE_QUESTIONS,
        });
        await h.caller.scenario.goLive({ scenarioId: scenario.id });

        const catalogue = await h.caller.scenario.list({
            category: "loss-and-grief",
        });
        const entry = catalogue.find((s) => s.slug === slug);
        expect(entry).toMatchObject({
            title: "Saying goodbye to a pet",
            blurb: "For a child whose pet has died or is dying.",
            ageBands: ["5-7", "8-10"],
            category: "loss-and-grief",
            sensitive: true,
        });

        // A Scenario that never went live is not in the catalogue.
        const draft = await createScenario(h, uniqueSlug("draft"));
        const again = await h.caller.scenario.list({
            category: "loss-and-grief",
        });
        expect(again.some((s) => s.id === draft.id)).toBe(false);
    });

    test("authoring requires a session", async () => {
        const anonymous = createHarness();
        await expect(
            createScenario(anonymous, uniqueSlug("anon")),
        ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    });

    // S3: Intake questions are authored as part of a Scenario (3–6 typed
    // questions) and read back with it; S4 validates answers against them.
    test("Intake questions are authored on a Scenario and returned with it", async () => {
        const slug = uniqueSlug("intake");
        const scenario = await createScenario(h, slug);
        const questions = [
            {
                key: "babyName",
                label: "What is the baby's name?",
                type: "text",
                required: true,
            },
            {
                key: "dueDate",
                label: "When is the baby due?",
                type: "date",
                required: true,
            },
            {
                key: "reaction",
                label: "How is your child reacting so far?",
                type: "select",
                required: true,
                options: ["excited", "worried", "hasn't noticed"],
            },
        ];
        await h.caller.scenario.setIntakeQuestions({
            scenarioId: scenario.id,
            questions,
        });
        const fetched = await h.caller.scenario.get({ slug });
        expect(fetched.intakeQuestions).toEqual(questions);

        // Fewer than three questions cannot make the Story about this week.
        await expect(
            h.caller.scenario.setIntakeQuestions({
                scenarioId: scenario.id,
                questions: questions.slice(0, 2),
            }),
        ).rejects.toMatchObject({ code: "BAD_REQUEST" });
        // The rejected set did not overwrite the authored one.
        const unchanged = await h.caller.scenario.get({ slug });
        expect(unchanged.intakeQuestions).toEqual(questions);
    });
});

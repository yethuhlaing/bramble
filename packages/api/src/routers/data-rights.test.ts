import { profileVersion } from "@bramble/db/schema/child";
import { generationEvent } from "@bramble/db/schema/generation";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { recordGenerationEvent } from "../generation-events";
import { createAuthedHarness } from "../testing/fixtures";
import { appRouter } from "./index";

/**
 * S15 — data rights: per-Child purge, no-photo enforcement, and the
 * generation audit log. One test per acceptance criterion; the seam is the
 * tRPC caller (F6 harness).
 */

/** A complete Profile as a Guardian would enter it. */
const minaProfile = {
    ageBand: "5-7" as const,
    readingLevel: "early_reader" as const,
    familyStructure: "two_mums" as const,
    name: "Mina",
    pronouns: "she/her",
    appearance: {
        skinTone: "medium-deep",
        hairColour: "black",
        hairTexture: "curly",
        hairLength: "short",
        eyeColour: "brown",
        glasses: true,
        freckles: false,
        wheelchair: true,
        hearingAid: false,
        prosthetic: false,
        birthmark: false,
        feedingTube: false,
    },
    worldDetails: {},
    sensitivities: {
        topicsToAvoid: [],
        wordsToAvoid: [],
        knownTriggers: [],
    },
};

const PNG = { contentType: "image/png" };

describe("per-Child purge (ADR 0001)", () => {
    it("deletes everything under the Child: rows, every Profile Version, and a later read is NOT_FOUND", async () => {
        const guardian = await createAuthedHarness();
        const created = await guardian.caller.child.create(minaProfile);
        await guardian.caller.child.update({
            childId: created.id,
            name: "Minerva",
        });

        const result = await guardian.caller.child.delete({
            childId: created.id,
        });
        expect(result).toEqual({ deleted: true });

        await expect(
            guardian.caller.child.get({ childId: created.id }),
        ).rejects.toMatchObject({ code: "NOT_FOUND" });

        const versions = await guardian.db
            .select()
            .from(profileVersion)
            .where(eq(profileVersion.childId, created.id));
        expect(versions).toHaveLength(0);
    });

    it("removes the Child's stored objects by prefix delete, in both buckets, for every entity type", async () => {
        const guardian = await createAuthedHarness();
        const created = await guardian.caller.child.create(minaProfile);
        const keep = await createAuthedHarness();
        const kept = await keep.caller.child.create(minaProfile);

        // Objects a Child accrues over its life: the tenant id is the Child
        // (F2's key layout), so a purge is one prefix delete per entity type.
        const seed = async (
            bucket: "public" | "private",
            entityType: string,
            tenantId: string,
        ) =>
            guardian.storage.put(
                bucket,
                { entityType, tenantId, entityId: "e1", purpose: "p" },
                "png",
                new TextEncoder().encode(`${bucket}:${entityType}:${tenantId}`),
                PNG,
            );

        await seed("public", "character_sheet", created.id);
        await seed("public", "story", created.id);
        await seed("private", "edition", created.id);
        // Another Child's objects must survive the purge untouched.
        await seed("public", "story", kept.id);

        await guardian.caller.child.delete({ childId: created.id });

        const remaining = [
            ...guardian.storage.keys("public"),
            ...guardian.storage.keys("private"),
        ];
        expect(
            remaining.filter((key) => key.includes(created.id)),
        ).toHaveLength(0);
        expect(remaining.filter((key) => key.includes(kept.id))).toHaveLength(
            1,
        );
    });
});

describe("generation audit log", () => {
    it("records one audit row with inputs, outputs, Skeleton version, request identifier and outcome", async () => {
        const guardian = await createAuthedHarness();
        const created = await guardian.caller.child.create(minaProfile);

        const { id } = await recordGenerationEvent(guardian.db, {
            requestId: guardian.context.requestId,
            childId: created.id,
            kind: "story",
            skeletonVersionId: "skeleton-version-1",
            inputs: { scenarioSlug: "first-day", profileVersionId: "pv-1" },
            outputs: { storyId: "story-1", pages: 12 },
            outcome: "succeeded",
        });

        const rows = await guardian.db
            .select()
            .from(generationEvent)
            .where(eq(generationEvent.id, id));
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({
            requestId: guardian.context.requestId,
            childId: created.id,
            kind: "story",
            skeletonVersionId: "skeleton-version-1",
            inputs: { scenarioSlug: "first-day", profileVersionId: "pv-1" },
            outputs: { storyId: "story-1", pages: 12 },
            outcome: "succeeded",
        });

        // The audit record holds Child data, so the purge takes it too.
        await guardian.caller.child.delete({ childId: created.id });
        const afterPurge = await guardian.db
            .select()
            .from(generationEvent)
            .where(eq(generationEvent.id, id));
        expect(afterPurge).toHaveLength(0);
    });
});

describe("no-photo enforcement (ADR 0005)", () => {
    /** Flattens the router to `path → input zod schemas`. */
    function collectProcedureInputs(): Array<{
        path: string;
        inputs: unknown[];
    }> {
        const procedures = (
            appRouter as unknown as {
                _def: { procedures: Record<string, unknown> };
            }
        )._def.procedures;
        // tRPC v11 flattens nested routers into dot paths here, and each
        // procedure is a callable carrying its `_def`.
        return Object.entries(procedures).map(([path, procedure]) => {
            const def = (procedure as { _def?: { inputs?: unknown[] } })._def;
            return { path, inputs: def?.inputs ?? [] };
        });
    }

    /** Every input key name and zod node type reachable from a schema. */
    function walkZod(
        schema: unknown,
        keys: Set<string>,
        types: Set<string>,
        seen = new Set<unknown>(),
    ): void {
        if (schema === null || typeof schema !== "object") return;
        if (seen.has(schema)) return;
        seen.add(schema);
        const def = (schema as { _zod?: { def?: Record<string, unknown> } })
            ._zod?.def;
        if (!def || typeof def.type !== "string") return;
        types.add(def.type);
        if (def.shape && typeof def.shape === "object") {
            for (const [key, value] of Object.entries(def.shape)) {
                keys.add(key);
                walkZod(value, keys, types, seen);
            }
        }
        for (const nested of [
            def.innerType,
            def.element,
            def.valueType,
            def.keyType,
            def.left,
            def.right,
            def.in,
            def.out,
        ]) {
            walkZod(nested, keys, types, seen);
        }
        for (const list of [def.options, def.items]) {
            if (Array.isArray(list)) {
                for (const entry of list) walkZod(entry, keys, types, seen);
            }
        }
        if (typeof def.getter === "function") {
            walkZod(def.getter(), keys, types, seen);
        }
    }

    it("no procedure input anywhere accepts an image upload", () => {
        const procedures = collectProcedureInputs();
        // The walk must actually cover the router, or it proves nothing.
        expect(procedures.map((p) => p.path)).toEqual(
            expect.arrayContaining(["child.create", "child.delete"]),
        );

        // ...and the zod walk must reach nested keys, or it proves nothing:
        // `skinTone` sits two levels deep in child.create's input.
        const probe = { keys: new Set<string>(), types: new Set<string>() };
        for (const { inputs } of procedures) {
            for (const input of inputs) {
                walkZod(input, probe.keys, probe.types);
            }
        }
        expect([...probe.keys]).toContain("skinTone");

        const uploadish =
            /photo|image|picture|avatar|selfie|upload|file|base64|attachment/i;
        for (const { path, inputs } of procedures) {
            const keys = new Set<string>();
            const types = new Set<string>();
            for (const input of inputs) {
                walkZod(input, keys, types);
            }
            // No file/blob-typed input at all (zod v4 z.file()), and no key
            // that smells like an upload path.
            expect(types.has("file"), `${path} accepts a file`).toBe(false);
            const offending = [...keys].filter((key) => uploadish.test(key));
            expect(
                offending,
                `${path} accepts ${offending.join(", ")}`,
            ).toEqual([]);
        }
    });
});

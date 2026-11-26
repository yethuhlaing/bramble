/**
 * Seeds a walkable demo family for ONE Guardian, straight into the database.
 *
 * The screens read the real routers and nothing else: there is no fixture
 * mode to turn on, and no invented row ever renders beside a real one. What
 * used to be render-time fixtures lives here instead, as rows a Guardian can
 * open, edit, generate from and delete like any other.
 *
 * Writes, per Guardian:
 *   · two Children, each with their first Profile Version (ADR 0002) and a
 *     Guardianship to the named user (ADR 0001),
 *   · optionally one finalised Book per Child, so the Library and the Home's
 *     tallies have something to draw before the pipeline has ever run.
 *
 * THE BOOK TEXT BELOW IS PLACEHOLDER — structurally valid, not generated and
 * not reviewed. It exists so the shelf is not empty on a fresh machine.
 *
 * Profiles are validated with `ProfileInput`, the schema `child.create`
 * validates with, so a seeded Child is exactly as legal as a built one. It
 * does not call the routers: every one of them is a `protectedProcedure` and
 * a script has no session.
 *
 * Idempotent: a Child of the same name under the same Guardian is left alone,
 * and so is a Child that already has a Book.
 *
 * Usage:
 *   pnpm seed:demo --email you@example.com      # kids and a Book each
 *   pnpm seed:demo --email you@example.com --no-books
 *   pnpm seed:demo                              # when the database has one user
 *
 * Run `pnpm seed` first: a Book is pinned to a live Skeleton, and that is
 * what puts one in the catalogue.
 */
import { createDb } from "@bramble/db";
import { user } from "@bramble/db/schema/auth";
import { book, bookRead, type BookContent } from "@bramble/db/schema/book";
import {
    child,
    guardianship,
    profileVersion,
    type ChildAppearance,
    type ChildLexiconTerm,
    type ChildSensitivities,
    type ChildWorldDetails,
} from "@bramble/db/schema/child";
import {
    page,
    scenario,
    skeletonVersion,
    story,
} from "@bramble/db/schema/story";
import { ProfileInput } from "@bramble/api/routers/child";
import { parseSkeleton, type AgeBand } from "@bramble/story";
import type { BatchItem } from "drizzle-orm/batch";
import { and, eq, isNotNull } from "drizzle-orm";

import { ENV } from "../src/env";

const db = createDb(ENV);

/* ----------------------------------------------------------------- people */

type DemoProfile = {
    name: string;
    namePronunciation?: string;
    ageBand: AgeBand;
    readingLevel: "pre_reader" | "early_reader" | "confident_reader";
    pronouns: string;
    appearance: ChildAppearance;
    worldDetails: ChildWorldDetails;
    familyStructure:
        | "single_parent"
        | "two_mums"
        | "two_dads"
        | "grandparent_raised"
        | "foster"
        | "blended";
    sensitivities: ChildSensitivities;
    lexicon: ChildLexiconTerm[];
};

const NO_SENSITIVITIES: ChildSensitivities = {
    topicsToAvoid: [],
    wordsToAvoid: [],
    knownTriggers: [],
};

const DEMO_CHILDREN: DemoProfile[] = [
    {
        name: "Rosa",
        namePronunciation: "ROH-zah",
        ageBand: "5-7",
        readingLevel: "early_reader",
        pronouns: "she/her",
        appearance: {
            skinTone: "warm brown",
            hairColour: "black",
            hairTexture: "coily",
            hairLength: "shoulder",
            eyeColour: "brown",
            glasses: true,
            freckles: false,
            wheelchair: false,
            hearingAid: false,
            prosthetic: false,
            birthmark: false,
            feedingTube: false,
        },
        worldDetails: {
            pets: [{ name: "Biscuit", species: "dog" }],
            comfortObject: "a patchwork blanket",
            favouriteColour: "yellow",
            favouriteAnimal: "owl",
        },
        familyStructure: "blended",
        sensitivities: NO_SENSITIVITIES,
        lexicon: [
            { canonical: "blanket", family: "Patchy" },
            { canonical: "scared", family: "wobbly" },
        ],
    },
    {
        name: "Milo",
        ageBand: "2-4",
        readingLevel: "pre_reader",
        pronouns: "he/him",
        appearance: {
            skinTone: "light",
            hairColour: "sandy",
            hairTexture: "wavy",
            hairLength: "short",
            eyeColour: "green",
            glasses: false,
            freckles: true,
            wheelchair: false,
            hearingAid: true,
            prosthetic: false,
            birthmark: false,
            feedingTube: false,
        },
        worldDetails: {
            siblings: [{ name: "Rosa", age: 6 }],
            comfortObject: "Blue Bear",
            favouriteFood: "pancakes",
        },
        familyStructure: "blended",
        sensitivities: {
            topicsToAvoid: ["hospitals"],
            wordsToAvoid: [],
            knownTriggers: [],
        },
        lexicon: [],
    },
];

/* ------------------------------------------------------------ placeholder */

/**
 * Placeholder Page text, one line per Beat of the pinned Skeleton, cycled if
 * a Skeleton is longer. Written here rather than taken from the Beat's
 * guidance: guidance is an instruction to a model ("{{slot:narration}}"), not
 * prose a child could be read.
 */
const PLACEHOLDER_LINES = [
    "{{name}} woke up before the sun did, and the day was already different.",
    "The news arrived all at once, the way big news does.",
    "{{name}}'s tummy felt like a jar of bees, and the bees would not sit still.",
    "Someone noticed, and did not say anything clever — just stayed.",
    "There was something small to try, so {{name}} tried it.",
    "It was still hard. {{name}} did it anyway, and was still exactly {{name}}.",
];

const PLACEHOLDER_LETTER = {
    whatItDoes:
        "Placeholder seed content. This Book was inserted by scripts/seed-demo.ts, not generated, and nothing in it has been reviewed.",
    howToUse: "Use it to walk the Library, the reader and the Home tallies.",
    conversationPrompts: [
        "Which part of the day felt the biggest?",
        "Who would you look for first?",
    ],
};

/* ---------------------------------------------------------------- writing */

/** The Guardian the demo family belongs to: by `--email`, or the only user. */
async function resolveGuardian(email: string | null): Promise<{
    id: string;
    email: string;
}> {
    if (email) {
        const rows = await db
            .select({ id: user.id, email: user.email })
            .from(user)
            .where(eq(user.email, email))
            .limit(1);
        const found = rows[0];
        if (!found) {
            throw new Error(
                `No user with email ${email}. Sign up in the app first — a Guardianship needs a real account.`,
            );
        }
        return found;
    }

    const rows = await db
        .select({ id: user.id, email: user.email })
        .from(user)
        .limit(2);
    const only = rows[0];
    if (!only || rows.length > 1) {
        throw new Error(
            "Pass --email <address>: the database has no users, or more than one.",
        );
    }
    return only;
}

/**
 * One Child with their first Profile Version and the Guardianship that makes
 * them visible. `currentProfileVersionId` is nullable only inside this batch,
 * so the three writes are one transaction — `child.create` does the same.
 */
async function ensureChild(
    guardianId: string,
    profile: DemoProfile,
): Promise<{ childId: string; profileVersionId: string; created: boolean }> {
    const existing = await db
        .select({
            childId: child.id,
            profileVersionId: profileVersion.id,
        })
        .from(child)
        .innerJoin(guardianship, eq(guardianship.childId, child.id))
        .innerJoin(
            profileVersion,
            eq(profileVersion.id, child.currentProfileVersionId),
        )
        .where(
            and(
                eq(guardianship.guardianId, guardianId),
                eq(profileVersion.name, profile.name),
            ),
        )
        .limit(1);

    const found = existing[0];
    if (found) {
        console.log(`· ${profile.name} already exists — left untouched`);
        return { ...found, created: false };
    }

    const parsed = ProfileInput.parse(profile);

    // neon-http has no interactive transactions; `db.batch` is one HTTP
    // transaction, so the ids are generated up front — exactly what
    // `child.create` does.
    const childId = crypto.randomUUID();
    const profileVersionId = crypto.randomUUID();

    await db.batch([
        db.insert(child).values({ id: childId }),
        db.insert(profileVersion).values({
            id: profileVersionId,
            childId,
            ...parsed,
        }),
        db.insert(guardianship).values({
            id: crypto.randomUUID(),
            childId,
            guardianId,
        }),
        db
            .update(child)
            .set({ currentProfileVersionId: profileVersionId })
            .where(eq(child.id, childId)),
    ]);

    console.log(`+ ${profile.name} (${parsed.ageBand}) added to the cast`);
    return { childId, profileVersionId, created: true };
}

/** The live Short Skeleton a seeded Book is pinned to, with its Scenario. */
async function liveShortSkeleton(): Promise<{
    scenarioId: string;
    skeletonVersionId: string;
    beatIds: Array<{ beatId: string; variantIdFor: (band: AgeBand) => string }>;
} | null> {
    const rows = await db
        .select({
            scenarioId: scenario.id,
            skeletonVersionId: skeletonVersion.id,
            content: skeletonVersion.content,
        })
        .from(skeletonVersion)
        .innerJoin(scenario, eq(scenario.id, skeletonVersion.scenarioId))
        .where(
            and(
                eq(skeletonVersion.kind, "short"),
                eq(skeletonVersion.status, "live"),
                isNotNull(scenario.liveAt),
            ),
        )
        .limit(1);

    const row = rows[0];
    if (!row) return null;

    const skeleton = parseSkeleton(row.content);
    return {
        scenarioId: row.scenarioId,
        skeletonVersionId: row.skeletonVersionId,
        beatIds: skeleton.beats.map((beat) => ({
            beatId: beat.id,
            // The Variant a Guardian would have been given: the first one
            // authored for their Age Band, which is preference order (S5).
            variantIdFor: (band: AgeBand) => beat.variants[band][0]!.id,
        })),
    };
}

/**
 * One finalised Book: the Story it came from, its Pages, and the frozen
 * `book.content` the Library and the reader actually render (ADR 0002). Art
 * keys stay null — seeded rows cost nothing and call no model, so the covers
 * draw on their tone grounds.
 */
async function ensureBook(
    childId: string,
    profileVersionId: string,
    profile: DemoProfile,
    pinned: NonNullable<Awaited<ReturnType<typeof liveShortSkeleton>>>,
    rereads: number,
): Promise<boolean> {
    const existing = await db
        .select({ id: book.id })
        .from(book)
        .where(eq(book.childId, childId))
        .limit(1);
    if (existing[0]) {
        console.log(`· ${profile.name} already has a Book — left untouched`);
        return false;
    }

    const title = `${profile.name} and the First Day`;
    const pages = pinned.beatIds.map((beat, index) => ({
        pageNumber: index + 1,
        beatId: beat.beatId,
        variantId: beat.variantIdFor(profile.ageBand),
        text: (
            PLACEHOLDER_LINES[index % PLACEHOLDER_LINES.length] ?? ""
        ).replace(/\{\{name\}\}/g, profile.name),
    }));

    const dedication = `For ${profile.name}, who was brave before they felt brave.`;
    const storyId = crypto.randomUUID();
    const bookId = crypto.randomUUID();

    const content: BookContent = {
        title,
        dedication,
        parentLetter: PLACEHOLDER_LETTER,
        pages: pages.map((p) => ({
            pageNumber: p.pageNumber,
            text: p.text,
            artKey: null,
        })),
        coverKey: null,
        skeletonVersionId: pinned.skeletonVersionId,
        profileVersionId,
    };

    const writes: Array<BatchItem<"pg">> = [
        db.insert(story).values({
            id: storyId,
            childId,
            scenarioId: pinned.scenarioId,
            skeletonVersionId: pinned.skeletonVersionId,
            profileVersionId,
            status: "finalised",
            title,
            dedication,
            parentLetter: PLACEHOLDER_LETTER,
            intakeAnswers: {},
        }),
        db.insert(page).values(pages.map((p) => ({ storyId, ...p }))),
        db.insert(book).values({ id: bookId, childId, storyId, content }),
        // The re-read tally is rows, never a counter (S13).
        ...(rereads > 0
            ? [
                  db
                      .insert(bookRead)
                      .values(
                          Array.from({ length: rereads }, () => ({ bookId })),
                      ),
              ]
            : []),
    ];

    await db.batch(writes as [BatchItem<"pg">, ...Array<BatchItem<"pg">>]);

    console.log(
        `+ "${title}" bound for ${profile.name} (${pages.length} pages, ${rereads} re-reads)`,
    );
    return true;
}

/* ------------------------------------------------------------------- main */

function flag(name: string): boolean {
    return process.argv.includes(`--${name}`);
}

function option(name: string): string | null {
    const index = process.argv.indexOf(`--${name}`);
    return index === -1 ? null : (process.argv[index + 1] ?? null);
}

async function main() {
    const guardian = await resolveGuardian(option("email"));
    console.log(`Seeding the demo family for ${guardian.email}\n`);

    const wantBooks = !flag("no-books");
    const pinned = wantBooks ? await liveShortSkeleton() : null;
    if (wantBooks && !pinned) {
        console.log(
            "! No live Scenario in the catalogue, so no Book can be pinned to one.\n  Run `pnpm seed` first, then this again.\n",
        );
    }

    let index = 0;
    for (const profile of DEMO_CHILDREN) {
        const { childId, profileVersionId } = await ensureChild(
            guardian.id,
            profile,
        );
        if (pinned) {
            await ensureBook(
                childId,
                profileVersionId,
                profile,
                pinned,
                [7, 3][index] ?? 0,
            );
        }
        index += 1;
    }

    console.log("\nSeeded. Open /home — every row is a real row.");
}

// Not a top-level await: this package is CommonJS, so the runner would
// refuse one. The exit code is what a CI step or a frustrated rerun reads.
main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});

import type { AppRouter } from "@bramble/api/routers/index";
import type { inferProcedureOutput } from "@trpc/server";

/**
 * Seeded fixture data for the signed-in surface (W3).
 *
 * The Home, the Library (W6) and the profile builder (W4) all need something
 * to draw before a Guardian has created anything, and before the generation
 * pipeline can produce a real Book. These rows are typed as the **router's own
 * output**, so a change to `child.list` or `library.listForChild` breaks the
 * fixtures at compile time rather than at render time.
 *
 * They are a fallback, never a mask: a Guardian with a working database and
 * zero Children sees the empty state, not fake Children. `/home?demo=1`
 * forces the fixture scene for design work.
 */

/**
 * Procedure outputs, not `inferRouterOutputs`: the Home reads through a
 * server-side caller, which returns real `Date`s, where the HTTP client would
 * see them serialised to strings (there is no transformer on the link).
 */
type ChildListOutput = inferProcedureOutput<AppRouter["child"]["list"]>;
type LibraryListOutput = inferProcedureOutput<
    AppRouter["library"]["listForChild"]
>;
type StoryListOutput = inferProcedureOutput<AppRouter["story"]["listForChild"]>;

/** One Child as the Home scene needs it (the full `child.list` row). */
export type HomeChild = ChildListOutput[number];

/** One Book on the shelf, tagged with the Child it belongs to. */
export type HomeBook = LibraryListOutput[number] & {
    childId: string;
};

/**
 * One Story that is not a Book yet — still being drawn, waiting to be looked
 * over, or stopped partway. A Book is finished and lives on the shelf; these
 * are the ones that still want something from the Guardian, and until they
 * are listed somewhere the only way back to one is a URL nobody kept.
 */
export type HomeStory = StoryListOutput[number];

/** What the Home scene renders, from fixtures or from the real routers. */
export type HomeData = {
    children: HomeChild[];
    books: HomeBook[];
    /** Stories still in flight: generating, in review, or stopped. */
    unfinished: HomeStory[];
    /** True when the rows below are made up, so the scene can say so. */
    isFixture: boolean;
};

const EPOCH = new Date("2026-01-04T09:00:00.000Z");

function at(dayOffset: number): Date {
    return new Date(EPOCH.getTime() + dayOffset * 86_400_000);
}

export const FIXTURE_CHILDREN: HomeChild[] = [
    {
        id: "fixture-child-rosa",
        profileVersionId: "fixture-profile-rosa-1",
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
        sensitivities: {
            topicsToAvoid: [],
            wordsToAvoid: [],
            knownTriggers: [],
        },
        lexicon: [
            { canonical: "blanket", family: "Patchy" },
            { canonical: "scared", family: "wobbly" },
        ],
        createdAt: at(0),
    },
    {
        id: "fixture-child-milo",
        profileVersionId: "fixture-profile-milo-1",
        name: "Milo",
        namePronunciation: null,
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
        createdAt: at(12),
    },
];

export const FIXTURE_BOOKS: HomeBook[] = [
    {
        childId: "fixture-child-rosa",
        id: "fixture-book-1",
        title: "Rosa and the First Day",
        coverUrl: null,
        createdAt: at(2),
        rereadCount: 7,
    },
    {
        childId: "fixture-child-rosa",
        id: "fixture-book-2",
        title: "The Owl Who Forgot to Sleep",
        coverUrl: null,
        createdAt: at(9),
        rereadCount: 3,
    },
    {
        childId: "fixture-child-milo",
        id: "fixture-book-3",
        title: "Blue Bear Goes to the Dentist",
        coverUrl: null,
        createdAt: at(15),
        rereadCount: 11,
    },
];

export const FIXTURE_HOME: HomeData = {
    children: FIXTURE_CHILDREN,
    books: FIXTURE_BOOKS,
    unfinished: [],
    isFixture: true,
};

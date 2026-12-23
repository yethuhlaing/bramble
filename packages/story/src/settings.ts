import { z } from "zod";

/**
 * Story Settings (ADR 0012): the handful of per-Story choices that shape how
 * a Story is told and drawn, never what it is about.
 *
 * Five axes — Format, Mood, Setting, Light, Season — each with a small fixed
 * list of values. Every value maps to one **Influence**: a short fragment
 * for the writer and one for the illustrator, appended to a generic system
 * prompt. Adding a value is one entry in `INFLUENCES`, not a prompt rewrite.
 *
 * What is deliberately *not* here: an art style (the House Style is owned,
 * not chosen), humour (that is the Child's Temperament), and per-page framing
 * (the system varies it, a Guardian never picks it).
 *
 * Every axis has a default and none is asked before the first Preview (ADR
 * 0008). They live in the Brief, are shown on the Blueprint and are frozen
 * when the Story starts — per Story, never an account default (ADR 0011).
 *
 * Pure: no IO, no vendor imports.
 */

/* ----------------------------------------------------------------- the axes */

export const FORMATS = ["portrait", "landscape", "square"] as const;
export const formatSchema = z.enum(FORMATS);
export type Format = z.infer<typeof formatSchema>;

export const MOODS = ["gentle", "playful", "brave", "cosy", "silly"] as const;
export const moodSchema = z.enum(MOODS);
export type Mood = z.infer<typeof moodSchema>;

export const SETTINGS = [
    "everyday",
    "nature",
    "dreamlike",
    "adventure",
] as const;
export const settingSchema = z.enum(SETTINGS);
export type Setting = z.infer<typeof settingSchema>;

export const LIGHTS = [
    "morning",
    "daylight",
    "golden_hour",
    "dusk",
    "night",
] as const;
export const lightSchema = z.enum(LIGHTS);
export type Light = z.infer<typeof lightSchema>;

export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export const seasonSchema = z.enum(SEASONS);
export type Season = z.infer<typeof seasonSchema>;

/** The Season for a date, northern hemisphere, by meteorological months. */
export function seasonFor(date: Date): Season {
    const month = date.getUTCMonth(); // 0–11
    if (month >= 2 && month <= 4) return "spring";
    if (month >= 5 && month <= 7) return "summer";
    if (month >= 8 && month <= 10) return "autumn";
    return "winter";
}

/**
 * The whole set. Every field has a default so a Story made with no Settings
 * at all — every Story made before ADR 0012 — reads back as the plain one.
 */
export const storySettingsSchema = z.object({
    format: formatSchema.default("portrait"),
    mood: moodSchema.default("gentle"),
    setting: settingSchema.default("everyday"),
    light: lightSchema.default("daylight"),
    season: seasonSchema.default("spring"),
});
export type StorySettings = z.infer<typeof storySettingsSchema>;

/**
 * A partial, as the Conversation agent reports a change: only what was
 * said. Built without the defaults on purpose — a partial of the defaulted
 * schema would fill every axis in, and "make it night" would then read as
 * a change to all five.
 */
export const storySettingsPatchSchema = z.object({
    format: formatSchema.optional(),
    mood: moodSchema.optional(),
    setting: settingSchema.optional(),
    light: lightSchema.optional(),
    season: seasonSchema.optional(),
});
export type StorySettingsPatch = z.infer<typeof storySettingsPatchSchema>;

export function defaultStorySettings(now: Date = new Date()): StorySettings {
    return {
        format: "portrait",
        mood: "gentle",
        setting: "everyday",
        light: "daylight",
        season: seasonFor(now),
    };
}

/** Defaults filled in around whatever was given. Unknown values are dropped. */
export function resolveStorySettings(
    given: Partial<Record<keyof StorySettings, unknown>> | null | undefined,
    now: Date = new Date(),
): StorySettings {
    const resolved = defaultStorySettings(now);
    if (!given) return resolved;
    // Axis by axis, so one unknown value costs that axis its default and
    // nothing else: a Brief is never thrown away over a typo.
    for (const axis of STORY_SETTING_AXES) {
        const parsed = storySettingsSchema.shape[axis].safeParse(given[axis]);
        if (parsed.success && given[axis] !== undefined) {
            (resolved as Record<string, string>)[axis] = parsed.data;
        }
    }
    return resolved;
}

/** What a Guardian sees each value called. Interface copy, kept out of the model. */
export const STORY_SETTING_LABELS = {
    format: {
        label: "Shape",
        values: {
            portrait: "Tall",
            landscape: "Wide",
            square: "Square",
        },
    },
    mood: {
        label: "Mood",
        values: {
            gentle: "Gentle",
            playful: "Playful",
            brave: "Brave",
            cosy: "Cosy",
            silly: "Silly",
        },
    },
    setting: {
        label: "Where",
        values: {
            everyday: "Everyday",
            nature: "Out in nature",
            dreamlike: "Dreamlike",
            adventure: "An adventure",
        },
    },
    light: {
        label: "Light",
        values: {
            morning: "Morning",
            daylight: "Daylight",
            golden_hour: "Golden hour",
            dusk: "Dusk",
            night: "Night",
        },
    },
    season: {
        label: "Season",
        values: {
            spring: "Spring",
            summer: "Summer",
            autumn: "Autumn",
            winter: "Winter",
        },
    },
} as const satisfies {
    [Axis in keyof StorySettings]: {
        label: string;
        values: Record<StorySettings[Axis], string>;
    };
};

export const STORY_SETTING_AXES = [
    "format",
    "mood",
    "setting",
    "light",
    "season",
] as const satisfies readonly (keyof StorySettings)[];

/* ------------------------------------------------------------- the Influences */

export type Influence = {
    /** What the writer is told. Empty when the value says nothing to prose. */
    prose: string;
    /** What the illustrator is told. */
    art: string;
};

/**
 * One Influence per value. Data, not code: a new value is a new entry here
 * and nothing else changes. Each fragment is one sentence so the order
 * they are appended in never produces a paragraph that argues with itself.
 */
export const INFLUENCES: {
    [Axis in keyof StorySettings]: Record<StorySettings[Axis], Influence>;
} = {
    format: {
        portrait: {
            prose: "",
            art: "The page is tall (portrait, 3:4): compose vertically, with room above the figures.",
        },
        landscape: {
            prose: "",
            art: "The page is wide (landscape, 4:3): compose across, with the scene opening out to the sides.",
        },
        square: {
            prose: "",
            art: "The page is square (1:1): keep the subject centred and the scene compact.",
        },
    },
    mood: {
        gentle: {
            prose: "The register is gentle: unhurried sentences, soft verbs, nothing startling.",
            art: "The mood is gentle: soft light, calm poses, nothing sharp or sudden in the frame.",
        },
        playful: {
            prose: "The register is playful: lively rhythm, a small surprise or joke where it fits, never at the child's expense.",
            art: "The mood is playful: bright, bouncy composition, movement in the figures, something fun in the corner of the scene.",
        },
        brave: {
            prose: "The register is brave: the child does the hard thing, with the fear named and then stepped through.",
            art: "The mood is brave: the child stands a little taller, strong clear shapes, a sense of forward motion.",
        },
        cosy: {
            prose: "The register is cosy: close, warm, small, with the safe people near.",
            art: "The mood is cosy: warm tones, enclosed spaces, blankets and lamps, figures close together.",
        },
        silly: {
            prose: "The register is silly: exaggeration, a daft detail, giggles invited on every page, with the feeling still taken seriously.",
            art: "The mood is silly: exaggerated expressions, a ridiculous detail somewhere in the scene, big gestures.",
        },
    },
    setting: {
        everyday: {
            prose: "The story stays in the child's ordinary places: home, street, school, the car, the shops.",
            art: "The setting is everyday and real: ordinary rooms, streets and gardens, drawn with affection for the ordinary.",
        },
        nature: {
            prose: "The story takes place outdoors in nature: woods, fields, beach, hills, a river.",
            art: "The setting is nature: trees, water, sky and weather fill the frame, the people small against them.",
        },
        dreamlike: {
            prose: "The story has a dreamlike edge: one gently impossible thing is allowed, as a child would imagine it, without ever pretending to be real.",
            art: "The setting is dreamlike: floating shapes, soft impossible scale, a touch of the surreal, still readable at a glance.",
        },
        adventure: {
            prose: "The story is an adventure: a journey with a clear destination, obstacles met and passed, companions along the way.",
            art: "The setting is an adventure: maps, paths, boats or mountains, the scene reaching toward somewhere.",
        },
    },
    light: {
        morning: {
            prose: "",
            art: "It is morning: cool, fresh light from low on one side, long gentle shadows, a sense of starting.",
        },
        daylight: {
            prose: "",
            art: "It is full daylight: even, clear light, colours at their truest.",
        },
        golden_hour: {
            prose: "",
            art: "It is golden hour: warm low sun, amber light on faces, soft long shadows.",
        },
        dusk: {
            prose: "",
            art: "It is dusk: blue-violet sky, first lights on, the scene settling.",
        },
        night: {
            prose: "",
            art: "It is night: deep blues, a moon or a lamp as the light source, warm glow where the people are.",
        },
    },
    season: {
        spring: {
            prose: "",
            art: "It is spring: blossom, new green, light rain or puddles, birds.",
        },
        summer: {
            prose: "",
            art: "It is summer: full leaves, bright sky, bare arms, long days.",
        },
        autumn: {
            prose: "",
            art: "It is autumn: turning leaves, russet and gold, scarves, low light.",
        },
        winter: {
            prose: "",
            art: "It is winter: bare branches, frost or snow, coats and hats, breath in the air.",
        },
    },
};

/** The Influence lines for one role, in axis order. Empty fragments are left out. */
export function influenceLines(
    settings: StorySettings,
    role: "writer" | "illustrator",
): string[] {
    const key = role === "writer" ? "prose" : "art";
    return STORY_SETTING_AXES.map(
        (axis) =>
            (INFLUENCES[axis] as Record<string, Influence>)[settings[axis]]?.[
                key
            ] ?? "",
    ).filter((line) => line.length > 0);
}

/** The Settings as a Guardian-readable list, for the Blueprint and the chat. */
export function settingsLines(settings: StorySettings): string[] {
    return STORY_SETTING_AXES.map((axis) => {
        const entry = STORY_SETTING_LABELS[axis];
        const values = entry.values as Record<string, string>;
        return `${entry.label}: ${values[settings[axis]] ?? settings[axis]}`;
    });
}

/* -------------------------------------------------------------- the picture */

/**
 * The Text Well: the quiet band at the bottom of every illustration where
 * the page's words are set. The same fraction on every page, never a choice.
 * On the Cover it sits at the top, for the title.
 */
export const TEXT_WELL_FRACTION = 0.3;

/**
 * Which band of the picture the words are set over. Every page is drawn
 * for the bottom; a Guardian may move one page's words to the top in the
 * Preview, and a redraw after that asks the illustrator for a quiet top.
 */
export const TEXT_PLACEMENTS = ["bottom", "top"] as const;
export type TextPlacement = (typeof TEXT_PLACEMENTS)[number];
export const textPlacementSchema = z.enum(TEXT_PLACEMENTS);
export const DEFAULT_TEXT_PLACEMENT: TextPlacement = "bottom";

/** Pixel size each Format is drawn at. Multiples of 16, as the provider wants. */
export const IMAGE_SIZE_BY_FORMAT: Record<
    Format,
    { width: number; height: number }
> = {
    portrait: { width: 768, height: 1024 },
    landscape: { width: 1024, height: 768 },
    square: { width: 1024, height: 1024 },
};

/** Width over height, for layout. */
export function aspectRatio(format: Format): number {
    const size = IMAGE_SIZE_BY_FORMAT[format];
    return size.width / size.height;
}

/**
 * How one page is framed. Chosen by the system so no two adjacent pages are
 * framed alike; a Guardian never picks this.
 */
export const FRAMINGS = ["wide", "medium", "close", "over_shoulder"] as const;
export type Framing = (typeof FRAMINGS)[number];

const FRAMING_GUIDANCE: Record<Framing, string> = {
    wide: "a wide shot: the whole place visible, the people small enough that the setting tells the story",
    medium: "a medium shot: the people from the knees up, the room or place around them",
    close: "a close shot: faces and hands, the feeling readable in the expression",
    over_shoulder:
        "an over-the-shoulder view: we look past the hero at what they are looking at",
};

/** Deterministic and cyclic, so page n and page n+1 never share a framing. */
export function framingFor(pageNumber: number, attempt = 0): Framing {
    const index =
        (((pageNumber - 1 + attempt) % FRAMINGS.length) + FRAMINGS.length) %
        FRAMINGS.length;
    return FRAMINGS[index] as Framing;
}

export function framingGuidance(framing: Framing): string {
    return FRAMING_GUIDANCE[framing];
}

/** A Scene Note is a picture description, never a caption and never prose. */
export const SCENE_NOTE_MAX_LENGTH = 400;
export const sceneNoteSchema = z
    .string()
    .trim()
    .min(1)
    .max(SCENE_NOTE_MAX_LENGTH);

/**
 * What the writer is told about the Scene Note it writes alongside the page.
 * The page's words are never sent to the illustrator, so the note is the
 * whole of what the picture is drawn from.
 */
export function sceneNoteGuidance(framing: Framing): string {
    return [
        "Alongside the page text, write a sceneNote for the illustrator: one or two sentences describing this page as a single picture.",
        `Frame it as ${framingGuidance(framing)}.`,
        "Say who is in the picture, what each of them is doing, where they are and what they are looking at. Name the child by name and describe the others by their role (their dad, their little brother, the dog).",
        "Describe things, not words: never mention signs, labels, letters, books with readable text, or anything that would put writing in the picture. Do not quote the page text.",
        "Keep the bottom third of the picture quiet: ground, floor, water, grass or a plain wall, with nothing important there, because the words of the page will be printed over it.",
    ].join(" ");
}

/**
 * Where a picture keeps its Text Well: a band for a Book's words, or none
 * for a Film still (SM17), which is drawn edge to edge.
 */
export type PictureWell = TextPlacement | "none";

/**
 * The illustrator's instruction for the Text Well band, kept quiet so the
 * words can be printed over it. A Film still has none.
 */
export function textWellInstruction(well: TextPlacement): string {
    const band = `${well === "top" ? "TOP" : "bottom"} ${Math.round(TEXT_WELL_FRACTION * 100)}%`;
    return `Leave the ${band} of the picture as a quiet, low-detail area — ground, floor, water, grass, sky or a plain wall — with no faces, no hands and no important objects in it. The words of the page will be printed over this area.`;
}

/**
 * The generic illustrator system prompt. Every page, the Cover and every
 * Film still start from this; the Influences and the Scene Note are
 * appended after it. `well` is the band the words will be printed over,
 * kept quiet, or none for a still that fills its frame.
 */
export function illustratorSystem(well: PictureWell = "bottom"): string {
    return [
        "You are illustrating one page of a children's picture book in a single consistent house style: ink line on paper, one stroke weight, flat marker colour, hard ink shadows rather than blurs, warm and hand-drawn.",
        "The hero must look exactly like the child in the reference image: same face, hair, skin, build and clothing proportions. Other people are drawn in the same style.",
        "Absolutely no text of any kind anywhere in the picture: no letters, no words, no numbers, no signs, no labels, no captions, no speech bubbles, no book pages with writing, no logos. If the scene would naturally contain writing, show a blank surface instead.",
        well === "none"
            ? "Fill the whole frame edge to edge; no area is kept for words."
            : textWellInstruction(well),
        "One clear moment, readable at a glance. Nothing frightening, nothing graphic, no weapons, no injuries, no blood.",
    ].join(" ");
}

/** The default system prompt, for callers that never move the well. */
export const ILLUSTRATOR_SYSTEM = illustratorSystem("bottom");

/**
 * The prompt for one page's picture: the system, the Influences, the
 * framing and the Scene Note. The page's text is deliberately not an input.
 */
export function illustrationPrompt(input: {
    pageNumber: number;
    pageCount: number;
    sceneNote: string;
    settings: StorySettings;
    framing: Framing;
    /** Retry ordinal: a regeneration asks for a fresh take, not the same draw. */
    attempt?: number;
    /** Where this page's words will sit. The band is left quiet. */
    textPlacement?: TextPlacement;
}): string {
    return [
        illustratorSystem(input.textPlacement ?? DEFAULT_TEXT_PLACEMENT),
        ...influenceLines(input.settings, "illustrator"),
        `This is page ${input.pageNumber} of ${input.pageCount}, framed as ${framingGuidance(input.framing)}.`,
        ...(input.attempt
            ? [
                  `This is take ${input.attempt + 1} of this scene: compose it freshly, from a different angle, without repeating the previous attempt.`,
              ]
            : []),
        `The scene: ${input.sceneNote}`,
    ].join("\n");
}

/**
 * The Cover's picture. No title is lettered into it: the reader and every
 * Edition set the title over the Text Well, which on the Cover is at the
 * top rather than the bottom.
 */
export function coverPrompt(input: {
    sceneNote: string;
    settings: StorySettings;
}): string {
    return [
        illustratorSystem("top").replace("Leave the TOP", "This is the cover, so leave the TOP"),
        ...influenceLines(input.settings, "illustrator"),
        "This is the cover of the book: a warm, inviting portrait moment of the hero, looking toward the reader or just past them, in the setting of the story.",
        `The scene: ${input.sceneNote}`,
    ].join("\n");
}

/**
 * The prompt that writes a Scene Note for a page that has none: a Story
 * made before Scene Notes existed, or a page whose words a Guardian edited.
 * The illustrator is never shown the page's words — a model shown a
 * sentence tends to paint it — so the note is written first, by the writer,
 * and only the note goes on.
 */
export function sceneNoteFromTextPrompt(input: {
    childName: string;
    pageNumber: number;
    pageCount: number;
    pageText: string;
    framing: Framing;
    settings: StorySettings;
}): string {
    return [
        `Page ${input.pageNumber} of ${input.pageCount} of a picture book about a child called ${input.childName} reads:`,
        input.pageText,
        "",
        ...influenceLines(input.settings, "writer"),
        sceneNoteGuidance(input.framing),
        "Return only the sceneNote.",
    ].join("\n");
}

export function fallbackCoverSceneNote(input: {
    childName: string;
    summary: string;
}): string {
    return `${input.childName}, smiling a little and looking toward the reader, in the place where this story happens: ${input.summary.slice(0, 200)}.`;
}

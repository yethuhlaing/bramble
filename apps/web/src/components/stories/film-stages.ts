import type { StoryProgressData } from "@bramble/api/jobs/generateStory";

/**
 * The four things that happen to a Film, in order (spec FM5/FM6): the Pages
 * are written and drawn exactly as a Book's are, then each is read aloud in
 * the chosen Voice, then the clips are filmed and put together. Progress is
 * published under the Story id, and this reads which stage it is in.
 *
 * Pure, so the generating scene stays a drawing of the event and the rule
 * is tested on its own (vitest reads `.ts` only).
 */

export const FILM_STAGES = [
    "writing",
    "drawing",
    "narrating",
    "filming",
] as const;
export type FilmStageName = (typeof FILM_STAGES)[number];

/**
 * What `film/generate` and `film/render` publish. The Book's counts, plus the
 * Film's own — each optional, because a job that has not reached them yet
 * says nothing about them, and the stage name itself when the job names it.
 */
export type FilmProgressData = StoryProgressData & {
    stage?: FilmStageName | (string & {});
    /** Page numbers whose Narration is spoken, ascending. */
    narrated?: number[];
    /** Whether the mp4 is assembled and stored. */
    filmed?: boolean;
};

export type FilmStage = {
    name: FilmStageName;
    label: string;
    done: boolean;
    now: boolean;
};

const LABELS: Record<FilmStageName, string> = {
    writing: "Writing",
    drawing: "Drawing",
    narrating: "Narrating",
    filming: "Filming",
};

/** The stages, with every one before the current lit done and the current lit now. */
export function filmStages(data: FilmProgressData | undefined): FilmStage[] {
    const pageCount = data?.pageCount ?? 0;
    const knows = pageCount > 0;
    const written = knows && (data?.written.length ?? 0) >= pageCount;
    const drawn =
        knows &&
        (data?.illustrated.length ?? 0) >= pageCount &&
        data?.cover === true;
    const narrated = knows && (data?.narrated?.length ?? 0) >= pageCount;
    const filmed = data?.filmed === true;

    // The job's own word for where it is wins over the counts, which it may
    // not have published for a stage that has no per-page account.
    const named = FILM_STAGES.indexOf(data?.stage as FilmStageName);
    const byCount = [written, drawn, narrated, filmed];
    let current = filmed ? FILM_STAGES.length : byCount.indexOf(false);
    if (named >= 0 && named > current) current = named;

    return FILM_STAGES.map((name, index) => ({
        name,
        label: LABELS[name],
        done: index < current,
        now: index === current,
    }));
}

/**
 * One warm sentence for the state the job is in. The job's own message is
 * the truth; this only puts it in the product's voice.
 */
export function filmMoment(state?: string, message?: string): string {
    if (!message) {
        return state === "started"
            ? "Sharpening the pencils."
            : "Warming up the drawing desk.";
    }
    if (message.startsWith("page ")) return `Writing ${message}.`;
    if (message.startsWith("illustration ")) {
        return `Drawing ${message.replace("illustration", "picture")}.`;
    }
    if (message === "cover") return "Drawing the cover.";
    if (message.startsWith("narration ")) {
        return `Reading ${message.replace("narration", "page")} aloud.`;
    }
    if (message.startsWith("clip ")) {
        return `Filming ${message.replace("clip", "page")}.`;
    }
    if (message === "assemble") return "Putting the pages together.";
    if (message === "probe") return "Checking the film through.";
    if (message === "store") return "Putting it on the shelf.";
    return message;
}

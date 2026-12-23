import type { StoryProgressData } from "@bramble/api/jobs/generateStory";

/**
 * What happens while a Film's Storyboard is drawn (SM17): its Shots are
 * written and drawn exactly as a Book's Pages are, then the Film waits at
 * its Storyboard for the Guardian. Progress is published under the Story
 * id, and this reads which stage it is in.
 *
 * Pure, so the generating scene stays a drawing of the event and the rule
 * is tested on its own (vitest reads `.ts` only).
 */

export const FILM_STAGES = ["writing", "drawing"] as const;
export type FilmStageName = (typeof FILM_STAGES)[number];

/**
 * What `film/generate` publishes: the Book's counts, and the stage name
 * itself when the job names it.
 */
export type FilmProgressData = StoryProgressData & {
    stage?: FilmStageName | (string & {});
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

    // The job's own word for where it is wins over the counts, which it may
    // not have published yet.
    const named = FILM_STAGES.indexOf(data?.stage as FilmStageName);
    const byCount = [written, drawn];
    let current = drawn ? FILM_STAGES.length : byCount.indexOf(false);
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
    if (message.startsWith("page ")) {
        return `Writing ${message.replace("page", "shot")}.`;
    }
    if (message.startsWith("illustration ")) {
        return `Drawing ${message.replace("illustration", "still")}.`;
    }
    if (message === "cover") return "Drawing the cover.";
    return message;
}

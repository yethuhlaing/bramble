import type { FilmChoices } from "@/types/films";

/**
 * Whether a Film Blueprint may be made (ADR 0013: a Film is made blind, so
 * its settings are an explicit pass). Pure, so the rule is tested apart from
 * the screen that draws it.
 *
 * The server's `settingsConfirmed` flag is the truth for a thread opened
 * fresh. What this sitting does on top of it — a tap on a pill, a
 * confirmation, a plan rewritten — is tracked here, because the flag is
 * never cleared server-side and a confirmation must cover exactly what is on
 * screen.
 */
export type FilmConfirmation = {
    /** Choices tapped here; null while the Blueprint's preselection stands. */
    picked: FilmChoices | null;
    /**
     * Whether `film.confirmSettings` recorded what is on screen in this
     * sitting. Null until anything happens here: the thread's flag stands.
     */
    confirmed: boolean | null;
};

export const UNTOUCHED: FilmConfirmation = { picked: null, confirmed: null };

/** "Make film" is enabled only when the choices on screen were confirmed. */
export function canMakeFilm(
    state: FilmConfirmation,
    { serverConfirmed }: { serverConfirmed: boolean },
): boolean {
    return state.confirmed ?? serverConfirmed;
}

/** A tap on any pill: these choices are shown, and are not yet confirmed. */
export function choose(
    _state: FilmConfirmation,
    next: FilmChoices,
): FilmConfirmation {
    return { picked: next, confirmed: false };
}

/**
 * `film.confirmSettings` recorded these. They stay on screen as recorded,
 * so what was confirmed is what is shown and what is made.
 */
export function confirmedAs(
    _state: FilmConfirmation,
    choices: FilmChoices,
): FilmConfirmation {
    return { picked: choices, confirmed: true };
}

/**
 * What the screen shows: the choices tapped here, else the Blueprint's
 * preselection, else nothing until the Blueprint has arrived.
 */
export function shownChoices(
    state: FilmConfirmation,
    preselected: FilmChoices | null,
): FilmChoices | null {
    return state.picked ?? preselected;
}

/**
 * The plan was written again under the choices (a correction to the Arc, or
 * more said in the conversation). `story.plan` saves the Brief back to the
 * thread, settings and all, so whatever was confirmed must be confirmed
 * again; the choices on screen stay as they were.
 */
export function planRewritten(state: FilmConfirmation): FilmConfirmation {
    return { ...state, confirmed: false };
}

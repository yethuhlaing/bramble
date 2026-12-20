"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { BUILDER_STEPS, type BuilderStep, type ProfileDraft } from "./draft";

/**
 * Keeping a half-built character (W4).
 *
 * The decision the ticket asks for: the builder is **resumable**, not
 * restarted. A Guardian who closes the tab halfway through comes back to the
 * same step with the same answers, is told so in plain words, and is given a
 * "Start over" button right there. Nothing is ever discarded silently.
 *
 * Storage is `localStorage`, per flow: one key for the new-Child flow, one per
 * Profile Version when an existing Child is being edited — so a draft left
 * against an older version is ignored rather than quietly re-applied over
 * someone else's edit.
 *
 * ADR 0005: the draft is plain declared traits, so there is nothing here that
 * a browser's storage should not hold.
 */

const VERSION = "v1";

export function newChildDraftKey(): string {
    return `bramble.child-draft.${VERSION}.new`;
}

export function childDraftKey(
    childId: string,
    profileVersionId: string,
): string {
    return `bramble.child-draft.${VERSION}.${childId}.${profileVersionId}`;
}

type StoredDraft = {
    step: BuilderStep;
    draft: ProfileDraft;
    savedAt: string;
};

function read(key: string): StoredDraft | null {
    try {
        const raw = window.localStorage.getItem(key);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as StoredDraft;
        if (!parsed?.draft || !BUILDER_STEPS.includes(parsed.step)) {
            return null;
        }
        return parsed;
    } catch {
        // Private browsing, a full quota, a shape from an older build: in
        // every case the honest answer is "there is no draft".
        return null;
    }
}

export type ProfileDraftState = {
    draft: ProfileDraft;
    setDraft: (
        next: ProfileDraft | ((prev: ProfileDraft) => ProfileDraft),
    ) => void;
    step: BuilderStep;
    setStep: (next: BuilderStep) => void;
    /** True when this session picked up where a previous one stopped. */
    resumed: boolean;
    /** The Guardian has seen the "we kept your place" note. */
    dismissResumed: () => void;
    /** Throw the saved draft away and begin again from the first step. */
    startOver: () => void;
    /** Forget the draft without touching the screen (after a save). */
    forget: () => void;
};

export function useProfileDraft(
    key: string,
    initial: ProfileDraft,
    initialStep: BuilderStep = "name",
): ProfileDraftState {
    const [draft, setDraft] = useState<ProfileDraft>(initial);
    const [step, setStep] = useState<BuilderStep>(initialStep);
    const [resumed, setResumed] = useState(false);
    // Server and first client render must match, so the stored draft is
    // applied in an effect rather than during the initial render.
    const hydrated = useRef(false);

    useEffect(() => {
        const stored = read(key);
        if (stored) {
            setDraft(stored.draft);
            setStep(stored.step);
            setResumed(true);
        }
        hydrated.current = true;
    }, [key]);

    useEffect(() => {
        if (!hydrated.current) return;
        try {
            window.localStorage.setItem(
                key,
                JSON.stringify({
                    step,
                    draft,
                    savedAt: new Date().toISOString(),
                } satisfies StoredDraft),
            );
        } catch {
            // A draft we cannot save is not worth failing the screen over;
            // the Guardian still has everything on screen in front of them.
        }
    }, [key, draft, step]);

    const forget = useCallback(() => {
        try {
            window.localStorage.removeItem(key);
        } catch {
            /* nothing to do */
        }
    }, [key]);

    const startOver = useCallback(() => {
        forget();
        setDraft(initial);
        setStep(initialStep);
        setResumed(false);
    }, [forget, initial, initialStep]);

    const dismissResumed = useCallback(() => setResumed(false), []);

    return {
        draft,
        setDraft,
        step,
        setStep,
        resumed,
        dismissResumed,
        startOver,
        forget,
    };
}

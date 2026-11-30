"use client";

import { useEffect, useState } from "react";

/**
 * How big the story's own words are, in the reader.
 *
 * Per-device and per-browser on purpose, like the theme: the same Guardian
 * reading on a phone held at arm's length and on a laptop wants different
 * answers, and a value stored on the account would fight them. It is also
 * genuinely a comfort setting rather than a fact about a Child, so it has no
 * business on a Profile Version.
 *
 * The value is a multiplier, not a font size. The reader's page text is set
 * in `em` against a root the reader scales, so every breakpoint keeps its
 * proportions — "large" at phone width is the phone size times 1.25, not a
 * desktop size dropped onto a phone.
 */
export const READER_TEXT_SIZES = {
    small: 0.875,
    medium: 1,
    large: 1.25,
    largest: 1.5,
} as const;

export type ReaderTextSize = keyof typeof READER_TEXT_SIZES;

export const READER_TEXT_SIZE_LABELS: Record<ReaderTextSize, string> = {
    small: "Small",
    medium: "Normal",
    large: "Large",
    largest: "Largest",
};

export const DEFAULT_READER_TEXT_SIZE: ReaderTextSize = "medium";

const STORAGE_KEY = "bramble-reader-text-size";

function isSize(value: unknown): value is ReaderTextSize {
    return typeof value === "string" && value in READER_TEXT_SIZES;
}

function read(): ReaderTextSize {
    try {
        const stored = window.localStorage.getItem(STORAGE_KEY);
        return isSize(stored) ? stored : DEFAULT_READER_TEXT_SIZE;
    } catch {
        // Private browsing, or storage blocked. The default is a perfectly
        // good reader; it is not worth failing a bedtime story over.
        return DEFAULT_READER_TEXT_SIZE;
    }
}

/**
 * Read the stored size, and follow it when it changes.
 *
 * It starts on the default and corrects in an effect rather than reading
 * storage during render, because the server has no `window` and a first
 * client render that disagreed with the server's HTML is a hydration
 * mismatch. One frame at the default is the cost.
 *
 * The `storage` listener is what makes the Settings preview honest when the
 * reader is open in another tab.
 */
export function useReaderTextSize(): [
    ReaderTextSize,
    (next: ReaderTextSize) => void,
] {
    const [size, setSize] = useState<ReaderTextSize>(DEFAULT_READER_TEXT_SIZE);

    useEffect(() => {
        setSize(read());

        const onStorage = (event: StorageEvent) => {
            if (event.key !== STORAGE_KEY) return;
            setSize(isSize(event.newValue) ? event.newValue : DEFAULT_READER_TEXT_SIZE);
        };

        window.addEventListener("storage", onStorage);
        return () => window.removeEventListener("storage", onStorage);
    }, []);

    const write = (next: ReaderTextSize) => {
        setSize(next);
        try {
            window.localStorage.setItem(STORAGE_KEY, next);
        } catch {
            // Stored or not, this session honours the choice.
        }
    };

    return [size, write];
}

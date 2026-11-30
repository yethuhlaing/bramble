"use client";

import { useEffect, useState } from "react";

import {
    READER_TEXT_SIZES,
    READER_TEXT_SIZE_LABELS,
    useReaderTextSize,
    type ReaderTextSize,
} from "@/components/reader/text-size";

const ORDER: ReaderTextSize[] = ["small", "medium", "large", "largest"];

/**
 * How big the words are in the book itself.
 *
 * The preview underneath is the point: this is a comfort setting and nobody
 * can judge it from the word "Large". It is set in the reader's own face and
 * scaled the same way the reader scales, so what it shows is what the next
 * page will look like.
 */
export default function ReaderTextSizeChoice() {
    const [size, setSize] = useReaderTextSize();
    const [ready, setReady] = useState(false);

    // Same reason as the theme switch: the stored value is this browser's,
    // and the server render cannot know it.
    useEffect(() => setReady(true), []);

    return (
        <div className="space-y-4">
            <div
                role="radiogroup"
                aria-label="Story text size"
                className="flex flex-wrap gap-2"
            >
                {ORDER.map((option) => {
                    const selected = ready && size === option;
                    return (
                        <button
                            key={option}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            disabled={!ready}
                            onClick={() => setSize(option)}
                            data-active={selected}
                            className="sketch-btn bg-card data-[active=true]:border-coral data-[active=true]:bg-coral-soft cursor-pointer disabled:opacity-60"
                        >
                            {READER_TEXT_SIZE_LABELS[option]}
                        </button>
                    );
                })}
            </div>

            <div
                aria-hidden
                className="sketch-line bg-paper rounded-2xl px-5 py-5"
                style={{ fontSize: `${READER_TEXT_SIZES[size]}rem` }}
            >
                <p className="font-story text-[1.25em] leading-relaxed">
                    The hand dryer roared, and Mia held on tight.
                </p>
            </div>
        </div>
    );
}

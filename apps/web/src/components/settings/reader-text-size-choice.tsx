"use client";

import { Button } from "@bramble/ui/components/button";
import { useEffect, useState } from "react";

import {
    READER_TEXT_SIZES,
    READER_TEXT_SIZE_LABELS,
    useReaderTextSize,
    type ReaderTextSize,
} from "@/components/reader/text-size";
import { SettingsRow } from "@/components/settings/settings-layout";

const ORDER: ReaderTextSize[] = ["small", "medium", "large", "largest"];

/**
 * How big the words are in the book itself. The preview under the row is
 * set in the reader's own face and scale, so what it shows is what the next
 * page will look like.
 */
export default function ReaderTextSizeChoice() {
    const [size, setSize] = useReaderTextSize();
    const [ready, setReady] = useState(false);

    // The stored value is this browser's, and the server render cannot know
    // it.
    useEffect(() => setReady(true), []);

    return (
        <SettingsRow
            label="Story text size"
            description="Only changes the words in the book."
            control={
                <div
                    role="radiogroup"
                    aria-label="Story text size"
                    className="flex flex-wrap gap-1.5"
                >
                    {ORDER.map((option) => {
                        const selected = ready && size === option;
                        return (
                            <Button
                                key={option}
                                variant={selected ? "primary" : "outline"}
                                size="sm"
                                role="radio"
                                aria-checked={selected}
                                disabled={!ready}
                                onClick={() => setSize(option)}
                            >
                                {READER_TEXT_SIZE_LABELS[option]}
                            </Button>
                        );
                    })}
                </div>
            }
        >
            <div
                aria-hidden
                className="rounded-xl bg-canvas-deep px-4 py-3"
                style={{ fontSize: `${READER_TEXT_SIZES[size]}rem` }}
            >
                <p className="font-story text-[1.25em] leading-relaxed">
                    The hand dryer roared, and Mia held on tight.
                </p>
            </div>
        </SettingsRow>
    );
}

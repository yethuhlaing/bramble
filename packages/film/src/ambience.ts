import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import type { Mood } from "@bramble/story/settings";

/**
 * Ambience (FM2): one track per Mood, committed as an asset beside this
 * package and looped under the whole Film by the stitcher. The Blueprint's
 * switch decides whether it plays at all; that is the caller's business.
 *
 * TODO: the five files are silent placeholders until the tracks are
 * licensed (a human task, before FM5 ships). See assets/ambience/README.md.
 */

/** Where the track for a Mood lives, as a file path. */
export function ambiencePath(mood: Mood): string {
    return fileURLToPath(
        new URL(`../assets/ambience/${mood}.wav`, import.meta.url),
    );
}

export async function readAmbience(mood: Mood): Promise<Uint8Array> {
    return new Uint8Array(await readFile(ambiencePath(mood)));
}

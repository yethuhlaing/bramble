/**
 * Measures the playing time of an MP3 by walking its frames.
 *
 * A Narration's duration sets its Page's length on screen (FM3), so it has
 * to be measured, not estimated from byte count. ElevenLabs answers a
 * text-to-speech call with a plain MP3 stream and no duration header, and
 * the alternative — the `with-timestamps` endpoint, which returns base64
 * audio plus a per-character alignment to read the last timestamp from —
 * costs a bigger response and a second parse for the same number.
 *
 * Walking the frames is ~60 lines, has no dependency, and is exact for both
 * constant and variable bitrate streams: every frame says how long it is and
 * how many samples it holds, so the duration is the sum. ID3v2 tags are
 * skipped; anything else before the first sync word is scanned past.
 */

const SAMPLE_RATES: Record<number, readonly number[]> = {
    // MPEG-1, MPEG-2, MPEG-2.5 by version bits (3, 2, 0).
    3: [44100, 48000, 32000],
    2: [22050, 24000, 16000],
    0: [11025, 12000, 8000],
};

// kbit/s by bitrate index; index 0 is "free" and 15 is reserved.
const BITRATES_V1: Record<number, readonly number[]> = {
    3: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
    2: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
    1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
};
const BITRATES_V2: Record<number, readonly number[]> = {
    3: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
    2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
    1: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};

type Frame = { length: number; samples: number; sampleRate: number };

function parseFrame(bytes: Uint8Array, at: number): Frame | null {
    if (at + 4 > bytes.length) return null;
    const b1 = bytes[at]!;
    const b2 = bytes[at + 1]!;
    const b3 = bytes[at + 2]!;
    if (b1 !== 0xff || (b2 & 0xe0) !== 0xe0) return null;

    const version = (b2 >> 3) & 0x03; // 3 = MPEG-1, 2 = MPEG-2, 0 = MPEG-2.5
    const layer = (b2 >> 1) & 0x03; // 3 = I, 2 = II, 1 = III
    const bitrateIndex = (b3 >> 4) & 0x0f;
    const sampleRateIndex = (b3 >> 2) & 0x03;
    const padding = (b3 >> 1) & 0x01;

    if (version === 1 || layer === 0) return null;
    if (bitrateIndex === 0 || bitrateIndex === 15) return null;
    if (sampleRateIndex === 3) return null;

    const sampleRate = SAMPLE_RATES[version]![sampleRateIndex]!;
    const bitrate =
        (version === 3 ? BITRATES_V1 : BITRATES_V2)[layer]![bitrateIndex]! *
        1000;

    if (layer === 3) {
        return {
            length: Math.floor((12 * bitrate) / sampleRate + padding) * 4,
            samples: 384,
            sampleRate,
        };
    }
    const samples = layer === 2 || version === 3 ? 1152 : 576;
    return {
        length: Math.floor((samples / 8) * (bitrate / sampleRate)) + padding,
        samples,
        sampleRate,
    };
}

function id3v2Length(bytes: Uint8Array): number {
    if (bytes.length < 10) return 0;
    if (bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return 0;
    const size =
        ((bytes[6]! & 0x7f) << 21) |
        ((bytes[7]! & 0x7f) << 14) |
        ((bytes[8]! & 0x7f) << 7) |
        (bytes[9]! & 0x7f);
    return 10 + size;
}

/**
 * The playing time in seconds, or null when the bytes hold no MPEG audio
 * frame — which is the caller's cue that the provider did not return an MP3.
 */
export function mp3DurationSeconds(bytes: Uint8Array): number | null {
    let at = id3v2Length(bytes);
    let seconds = 0;
    let frames = 0;

    while (at < bytes.length) {
        const frame = parseFrame(bytes, at);
        if (!frame) {
            // Not at a frame: scan forward to the next sync word. Only
            // needed before the first frame or across stray padding.
            at += 1;
            continue;
        }
        seconds += frame.samples / frame.sampleRate;
        frames += 1;
        at += frame.length;
    }

    return frames === 0 ? null : seconds;
}

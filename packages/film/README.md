# @bramble/film

Turns a Story's Pages into a Film (ADR 0013): the frame is the asset, the
stitcher behind it is swappable. No database, no router, no `process.env`.

| Export                                                                    | What it is                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bakeFrame(input, format, { watermark })`                                 | Pure: one PNG at the Format's pixel size (1080×1920 / 1920×1080 / 1080×1080). Art edge to edge, Text Well scrim, the words in Andika by the screen PDF's layout rules; the Cover's title in the top well; the free-tier watermark when asked. Text is set as glyph outlines so a frame is the same bytes on every machine. |
| `cameraMove({ pageIndex, pageCount, mood, isCover })`                     | Pure rule: cover push in, pages alternate drift left/right, last page settles; brave/playful fast, cosy/gentle slow.                                                                                                                                                                                                       |
| `pageSeconds({ narrationSeconds })`, `COVER_SECONDS`, `CROSSFADE_SECONDS` | Page length rule: Narration + 1.5 s, minimum 4; cover 3; crossfade 0.6.                                                                                                                                                                                                                                                    |
| `Stitcher`                                                                | `clip`, `assemble`, `probe`. One bounded ffmpeg process per call, so a job step stays inside platform limits.                                                                                                                                                                                                              |
| `createStitcher({ ffmpegPath?, fps? })`                                   | The real one on `ffmpeg-static`: `zoompan`, `xfade`/`acrossfade`, Ambience at −14 dB via `amix`, 2 s end fade, `loudnorm`.                                                                                                                                                                                                 |
| `createFakeStitcher({ hasAudio? })` (also `@bramble/film/testing`)        | Records `calls.clips` / `calls.assembles`, returns deterministic bytes; `probe` answers a clip's requested seconds, or an assembled Film's sum less one crossfade per join (as ffmpeg cuts it), and `hasAudio` true unless told otherwise; `forceProbe({...})` makes it lie.                                               |
| `readAmbience(mood)`                                                      | The Mood's track from `assets/ambience/`. **Silent placeholders until licensed** — see the README there.                                                                                                                                                                                                                   |

## Tests

Unit tests run the frame baker for real (sharp) and assert on PNG size and
pixels. ffmpeg never runs in the suite. To exercise the filter graph:

```bash
FILM_FFMPEG_INTEGRATION=1 pnpm vitest run packages/film/src/ffmpeg.integration.test.ts
```

## Deploying

`sharp` and `ffmpeg-static` are native/binary packages: list them in Next's
`serverExternalPackages` so they are not bundled, and make sure
`assets/ambience/*` is traced into the serverless function
(`outputFileTracingIncludes`) if the Film job runs on Vercel.

# Ambience

One track per Mood — `gentle`, `playful`, `brave`, `cosy`, `silly` — looped
under the whole Film, ducked −14 dB under the Narration, faded out over the
last 2 s (FM2, SPEC-film "Ambience").

**TODO (human task, before FM5 ships):** these five files are 2 s of silence
standing in for licensed tracks. Replace each `<mood>.wav` with the licensed
recording (any container ffmpeg reads: wav, mp3, m4a — keep the file name)
and record the licence here beside it. Nothing else changes: the loader
reads by Mood and the stitcher loops whatever it is given.

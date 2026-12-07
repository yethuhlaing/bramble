/**
 * Test-only exports of `@bramble/film`: the fake stitcher the harness
 * exposes (FM5/FM6 wire it onto the Context). Kept on its own path so
 * application code cannot reach it by accident.
 */
export {
    createFakeStitcher,
    type FakeStitcher,
    type FakeStitcherOptions,
} from "./fake";

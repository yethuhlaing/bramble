import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { createAuthedHarness, type AuthedHarness } from "../testing/fixtures";
import { startComposedStory, STORY_PROFILE } from "../testing/story-fixture";

/**
 * FM1 (ADR 0013): a Story row says which Form it is becoming, a Book or a
 * Film, beside its kind. The Book flow is unchanged for a Book; a Film is
 * refused by every Book-flow procedure that would preview, edit, regenerate,
 * revise or finalise it, because a Film is made blind. One test per promise,
 * at the one seam: the tRPC caller.
 */

describe("Form on a Story and a Conversation (FM1)", () => {
    let h: AuthedHarness;

    afterEach(() => h.reset());

    beforeAll(async () => {
        h = await createAuthedHarness();
        const health = await h.caller.platform.health();
        expect(health.dependencies.database).toBe(true);
    });

    async function createChild() {
        const view = await h.caller.child.create({ ...STORY_PROFILE });
        await h.caller.characterSheet.generate({ childId: view.id });
        return view;
    }

    it("a Story started through the Book flow has Form book", async () => {
        const child = await createChild();
        const started = await h.caller.story.start(
            startComposedStory(child.id),
        );
        const read = await h.caller.story.get({
            childId: child.id,
            storyId: started.id,
        });
        expect(read.form).toBe("book");
    });
});

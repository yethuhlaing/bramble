"use client";

import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

import { WordList } from "@/components/children/builder-controls";
import { COMMON_TOPICS_TO_AVOID } from "@/components/children/options";
import { useTRPC } from "@/utils/trpc";

export type HouseholdAvoid = {
    alwaysAvoidTopics: string[];
    alwaysAvoidWords: string[];
};

/**
 * The household's standing avoid lists (ADR 0011).
 *
 * The same `WordList` the profile builder uses for a Child's own lists,
 * because they are the same kind of answer asked at a different level — and
 * a Guardian who has filled one in should recognise this immediately.
 *
 * The screen is explicit that these *add* to each child's own rather than
 * replacing them, because the opposite reading is the obvious one and it is
 * the one that would get a Guardian to delete a child's entry believing it
 * was covered here.
 */
export default function HouseholdAvoidPanel({
    initial,
}: {
    initial: HouseholdAvoid;
}) {
    const trpc = useTRPC();
    const [draft, setDraft] = useState<HouseholdAvoid>(initial);
    const [saved, setSaved] = useState<HouseholdAvoid>(initial);

    const save = useMutation(
        trpc.preferences.setHouseholdAvoid.mutationOptions({
            onSuccess: () => {
                setSaved(draft);
                toast.success("Saved. This applies to every story from now.");
            },
            onError: () =>
                toast.error("That didn't save. Try again in a moment."),
        }),
    );

    const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

    return (
        <div className="space-y-5">
            <p className="text-muted-foreground">
                These apply to every child on your account, now and in future.
                They are <strong>added to</strong> each child&rsquo;s own list
                rather than replacing it, so anything you have already put on a
                child&rsquo;s profile still stands.
            </p>

            <WordList
                label="Subjects we never want in a story"
                placeholder="hospitals"
                values={draft.alwaysAvoidTopics}
                suggestions={COMMON_TOPICS_TO_AVOID}
                onChange={(alwaysAvoidTopics) =>
                    setDraft({ ...draft, alwaysAvoidTopics })
                }
            />

            <WordList
                label="Words we never use"
                help="Sometimes it's one particular word, whoever the story is for."
                placeholder="naughty"
                values={draft.alwaysAvoidWords}
                onChange={(alwaysAvoidWords) =>
                    setDraft({ ...draft, alwaysAvoidWords })
                }
            />

            <div className="flex flex-wrap items-center gap-4">
                <button
                    type="button"
                    disabled={!dirty || save.isPending}
                    onClick={() => save.mutate(draft)}
                    className="sketch-btn sketch-btn-solid disabled:pointer-events-none disabled:opacity-50"
                >
                    {save.isPending ? "Saving…" : "Save"}
                </button>
                {dirty && !save.isPending ? (
                    <p className="text-muted-foreground text-sm">
                        Not saved yet.
                    </p>
                ) : null}
            </div>
        </div>
    );
}

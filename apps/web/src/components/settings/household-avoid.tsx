"use client";

import { Button } from "@bramble/ui/components/button";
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
 * The household's standing avoid lists (ADR 0011), as rows of a
 * `SettingsSection`. The same `WordList` the profile builder uses for a
 * Child's own lists. The section's description says these *add* to each
 * child's own lists rather than replacing them.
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
                toast.success("Content filters saved.");
            },
            onError: () =>
                toast.error("That didn't save. Try again in a moment."),
        }),
    );

    const dirty = JSON.stringify(draft) !== JSON.stringify(saved);

    return (
        <>
            <div className="px-5 py-4">
                <WordList
                    label="Topics to avoid"
                    placeholder="hospitals"
                    values={draft.alwaysAvoidTopics}
                    suggestions={COMMON_TOPICS_TO_AVOID}
                    onChange={(alwaysAvoidTopics) =>
                        setDraft({ ...draft, alwaysAvoidTopics })
                    }
                />
            </div>

            <div className="px-5 py-4">
                <WordList
                    label="Words to avoid"
                    placeholder="naughty"
                    values={draft.alwaysAvoidWords}
                    onChange={(alwaysAvoidWords) =>
                        setDraft({ ...draft, alwaysAvoidWords })
                    }
                />
            </div>

            <div className="flex items-center justify-end gap-3 px-5 py-3">
                {dirty && !save.isPending ? (
                    <p className="type-small text-ink-3">Unsaved changes</p>
                ) : null}
                <Button
                    size="sm"
                    disabled={!dirty || save.isPending}
                    onClick={() => save.mutate(draft)}
                >
                    {save.isPending ? "Saving…" : "Save"}
                </Button>
            </div>
        </>
    );
}

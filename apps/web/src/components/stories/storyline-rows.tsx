"use client";

import {
    PREMISE_MAX_LENGTH,
    SHAPES,
    TAKEAWAY_MAX_LENGTH,
} from "@bramble/story";
import { Button } from "@bramble/ui/components/button";
import { Textarea } from "@bramble/ui/components/textarea";
import { useMutation } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import type { StorylineView } from "@/types/stories";
import { useTRPC } from "@/utils/trpc";

import { Row } from "./furniture";

/** The quiet in-row action: a text link in the body colour. */
const NOTE_LINK = "-mx-3.5 h-auto py-0.5 text-ink-2";

/**
 * The Storyline (SM3, SM5): the kind of story this is, what it is about in
 * one sentence, and the thought the Child is left with — at the top of the
 * Blueprint, above the Arc, on a Book and a Film alike.
 *
 * The premise and the Takeaway are edited in place. Each edit is a free
 * text operation (`story.editStoryline`): no model, no Credit. The server
 * checks what was typed against the Child's Sensitivities and Crisis
 * Routing; a premise it refuses leaves the old one standing, with the
 * reason, and a Takeaway it cannot use is replaced by a plain one, which is
 * said out loud so the Guardian sees what was kept.
 *
 * A Story about something heavy is held to a hard feeling: it shows no
 * Takeaway and says plainly why its kind cannot change.
 */
export function StorylineRows({
    childId,
    childName,
    conversationId,
    storyline,
    onChange,
}: {
    childId: string;
    childName: string;
    /** The thread the Storyline is kept on. Edits wait for it. */
    conversationId: string | null;
    /** The Storyline as the server last checked it. */
    storyline: StorylineView;
    onChange: (storyline: StorylineView) => void;
}) {
    const trpc = useTRPC();
    const edit = useMutation(
        trpc.story.editStoryline.mutationOptions({
            onSuccess: (result) => {
                onChange(result.storyline);
                if (result.takeawayReplaced) {
                    toast.message(
                        `That takeaway couldn't be used for ${childName}, so we kept a plain one.`,
                    );
                }
            },
            onError: (error) => toast.error(error.message),
        }),
    );
    const save = (change: { premise?: string; takeaway?: string }) => {
        if (!conversationId) return;
        edit.mutate({ childId, conversationId, edit: change });
    };
    const editable = conversationId !== null && !edit.isPending;
    const shape = SHAPES[storyline.shape];

    return (
        <>
            <Row term="Kind of story">
                <span className="block">{shape.label}</span>
                {storyline.locked ? (
                    <span className="type-small mt-1 flex items-start gap-1.5 text-ink-3">
                        <Lock className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                            What {childName} is going through is heavy, so this
                            story stays with the feeling: nothing is invented
                            and there is no lesson to learn. That is why its
                            kind can&rsquo;t be changed.
                        </span>
                    </span>
                ) : (
                    <span className="type-small block text-ink-3">
                        {shape.movement}
                    </span>
                )}
            </Row>

            <Row term="In a sentence">
                <InlineLine
                    value={storyline.premise}
                    label="What this story is about, in one sentence"
                    maxLength={PREMISE_MAX_LENGTH}
                    disabled={!editable}
                    onCommit={(premise) => save({ premise })}
                />
            </Row>

            {storyline.takeaway !== null ? (
                <Row term="Takeaway">
                    <InlineLine
                        value={storyline.takeaway}
                        label={`The thought ${childName} is left with`}
                        maxLength={TAKEAWAY_MAX_LENGTH}
                        disabled={!editable}
                        onCommit={(takeaway) => save({ takeaway })}
                    />
                    <span className="type-small block text-ink-3">
                        {childName} says or thinks this on the last page.
                    </span>
                </Row>
            ) : null}
        </>
    );
}

/** One line, read until "Change" is pressed, then edited in place. */
function InlineLine({
    value,
    label,
    maxLength,
    disabled,
    onCommit,
}: {
    value: string;
    label: string;
    maxLength: number;
    disabled: boolean;
    onCommit: (next: string) => void;
}) {
    const [draft, setDraft] = useState(value);
    const [editing, setEditing] = useState(false);

    if (!editing) {
        return (
            <div className="flex flex-col items-start">
                <span className="block">{value}</span>
                <Button
                    variant="link"
                    size="sm"
                    className={NOTE_LINK}
                    disabled={disabled}
                    onClick={() => {
                        setDraft(value);
                        setEditing(true);
                    }}
                >
                    Change
                </Button>
            </div>
        );
    }

    const commit = () => {
        const next = draft.trim();
        setEditing(false);
        if (next.length > 0 && next !== value) onCommit(next);
    };

    return (
        <Textarea
            value={draft}
            autoFocus
            rows={2}
            maxLength={maxLength}
            aria-label={label}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commit}
            className="min-h-16"
        />
    );
}

"use client";

import { Button } from "@bramble/ui/components/button";
import { useState } from "react";

/**
 * The confirm button on the unsubscribe page. It posts to the same endpoint
 * a mail client's one-click unsubscribe posts to, so there is one way to turn
 * these emails off and not two that could drift apart.
 */
export default function UnsubscribeForm({ token }: { token: string }) {
    const [state, setState] = useState<"idle" | "working" | "done" | "failed">(
        "idle",
    );

    if (state === "done") {
        return (
            <p className="rounded-2xl bg-sage-soft px-4 py-3 text-sage-deep">
                Done — we won&rsquo;t email you when a story finishes. Your
                stories and books are untouched.
            </p>
        );
    }

    return (
        <div className="space-y-3">
            <Button
                type="button"
                size="lg"
                className="w-full"
                disabled={state === "working"}
                onClick={async () => {
                    setState("working");
                    try {
                        const response = await fetch(
                            `/api/unsubscribe?token=${encodeURIComponent(token)}`,
                            { method: "POST" },
                        );
                        setState(response.ok ? "done" : "failed");
                    } catch {
                        setState("failed");
                    }
                }}
            >
                {state === "working" ? "Stopping…" : "Stop these emails"}
            </Button>

            {state === "failed" ? (
                <p className="type-small text-danger">
                    That didn&rsquo;t go through. Try again, or turn it off in
                    Settings once you&rsquo;re signed in.
                </p>
            ) : null}
        </div>
    );
}

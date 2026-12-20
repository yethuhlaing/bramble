import { cn } from "@bramble/ui/lib/utils";
import type * as React from "react";

/**
 * The settings grammar shared by `/settings` and `/account`: a small section
 * title, then one bordered panel of rows split by hairlines. Each row is a
 * label and a one-line hint on the left, its control on the right — the
 * shape every SaaS settings screen uses, so nobody has to learn it.
 */
export function SettingsSection({
    title,
    description,
    tone = "default",
    children,
}: {
    title: string;
    description?: React.ReactNode;
    tone?: "default" | "danger";
    children: React.ReactNode;
}) {
    return (
        <section className="space-y-3">
            <div>
                <h2
                    className={cn(
                        "text-[15px] font-semibold",
                        tone === "danger" ? "text-danger" : "text-ink",
                    )}
                >
                    {title}
                </h2>
                {description ? (
                    <p className="type-small mt-0.5 text-ink-3">
                        {description}
                    </p>
                ) : null}
            </div>
            <div
                className={cn(
                    "divide-y divide-hairline rounded-2xl border bg-paper",
                    tone === "danger" ? "border-danger/30" : "border-hairline",
                )}
            >
                {children}
            </div>
        </section>
    );
}

export function SettingsRow({
    label,
    description,
    control,
    children,
    htmlFor,
}: {
    label: React.ReactNode;
    description?: React.ReactNode;
    /** Sits on the right at desktop width, under the text on a phone. */
    control?: React.ReactNode;
    /** Anything that needs the full width below the row's heading. */
    children?: React.ReactNode;
    /** Points the label at a form control in `control`. */
    htmlFor?: string;
}) {
    const Label = htmlFor ? "label" : "p";

    return (
        <div className="space-y-4 px-5 py-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <div className="min-w-0">
                    <Label
                        htmlFor={htmlFor}
                        className="block text-[14px] font-medium text-ink"
                    >
                        {label}
                    </Label>
                    {description ? (
                        <p className="type-small mt-0.5 text-ink-3">
                            {description}
                        </p>
                    ) : null}
                </div>
                {control ? (
                    <div className="flex shrink-0 items-center gap-2">
                        {control}
                    </div>
                ) : null}
            </div>
            {children}
        </div>
    );
}

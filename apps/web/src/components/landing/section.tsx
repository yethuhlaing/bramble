import { LabelText } from "@bramble/ui/components/label-text";

/** The landing column: one width, one gutter, one vertical rhythm. */
export function Section({
    id,
    className,
    children,
}: {
    id?: string;
    className?: string;
    children: React.ReactNode;
}) {
    return (
        <section
            id={id}
            className={`mx-auto w-full max-w-[1200px] scroll-mt-20 px-5 py-[72px] md:px-8 md:py-[112px] ${className ?? ""}`}
        >
            {children}
        </section>
    );
}

/** A section's opener: the label, the two-tone title, one subline. */
export function SectionTitle({
    label,
    line1,
    line2,
    sub,
    align = "center",
}: {
    label?: string;
    line1: string;
    line2: string;
    sub?: string;
    align?: "center" | "start";
}) {
    const centred = align === "center";
    return (
        <div
            className={`flex max-w-3xl flex-col gap-4 ${
                centred ? "mx-auto items-center text-center" : "items-start"
            }`}
        >
            {label ? <LabelText>{label}</LabelText> : null}
            <h2 className="type-h1">
                {line1}
                <br />
                <span className="text-ink-3">{line2}</span>
            </h2>
            {sub ? (
                <p className="type-body-lg max-w-xl text-ink-2">{sub}</p>
            ) : null}
        </div>
    );
}

import {
    BookMark,
    FaceMark,
    SparkMark,
} from "@bramble/ui/components/sketch/doodles";

/**
 * The cocoa band: three numbers that say "this is real and it is working".
 * Figures are placeholders until there are honest ones to print.
 */

const STATS = [
    {
        value: "12K+",
        note: "Stories written for real kids (placeholder)",
        Mark: BookMark,
        chip: "bg-coral",
    },
    {
        value: "4.9/5",
        note: "Average rating from parents (placeholder)",
        Mark: FaceMark,
        chip: "bg-sun",
    },
    {
        value: "2 min",
        note: "From idea to a finished PDF (placeholder)",
        Mark: SparkMark,
        chip: "bg-sage",
    },
] as const;

export function StatsBand() {
    return (
        <section className="mx-auto w-full max-w-6xl px-5 pt-2 md:px-8">
            <div className="bg-cocoa text-cocoa-foreground grid gap-8 rounded-[2.5rem] px-8 py-10 sm:grid-cols-3 md:px-12">
                {STATS.map(({ value, note, Mark, chip }) => (
                    <div key={value} className="flex items-center gap-4">
                        <span
                            className={`${chip} text-cocoa flex size-12 shrink-0 items-center justify-center rounded-2xl`}
                        >
                            <Mark className="size-6" />
                        </span>
                        <div>
                            <p className="font-display text-3xl font-bold">
                                {value}
                            </p>
                            <p className="text-cocoa-foreground/70 mt-1 text-sm">
                                {note}
                            </p>
                        </div>
                    </div>
                ))}
            </div>
        </section>
    );
}

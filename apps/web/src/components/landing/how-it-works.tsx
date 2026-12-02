import { TickMark } from "@bramble/ui/components/sketch/doodles";

/**
 * Four steps, each shown as a tiny mock of the product screen it happens
 * on: the describe form, the theme picker, the page review, the finished
 * PDF. Real screenshots can replace each mock one-for-one; the number
 * circle and copy below stay put.
 */

function DescribeMock() {
    return (
        <div className="space-y-2.5">
            {[
                ["Name", "Maya"],
                ["Age", "4"],
                ["Loves", "her dog Biscuit, the moon"],
            ].map(([k, v]) => (
                <div
                    key={k}
                    className="bg-paper flex items-center gap-2 rounded-xl border border-current/10 px-3 py-2 text-left text-xs"
                >
                    <span className="text-muted-foreground w-10 shrink-0">
                        {k}
                    </span>
                    <span className="truncate font-semibold">{v}</span>
                </div>
            ))}
        </div>
    );
}

function ThemeMock() {
    const chips = [
        ["The dentist", "bg-coral text-white"],
        ["New school", "bg-paper"],
        ["The dark", "bg-paper"],
        ["A good day", "bg-paper"],
        ["New baby", "bg-paper"],
    ] as const;
    return (
        <div className="flex flex-wrap justify-center gap-2">
            {chips.map(([label, cls]) => (
                <span
                    key={label}
                    className={`${cls} rounded-full border border-current/10 px-3 py-1.5 text-xs font-semibold`}
                >
                    {label}
                </span>
            ))}
        </div>
    );
}

function ReviewMock() {
    return (
        <div className="bg-paper rounded-xl border border-current/10 p-3 text-left">
            <div className="flex gap-2">
                <div className="bg-sky-soft aspect-square w-2/5 shrink-0 rounded-lg" />
                <div className="flex-1 space-y-1.5 pt-1">
                    <div className="bg-rule h-1.5 w-full rounded" />
                    <div className="bg-rule h-1.5 w-5/6 rounded" />
                    <div className="bg-rule h-1.5 w-2/3 rounded" />
                </div>
            </div>
            <div className="mt-3 flex items-center justify-between text-[11px]">
                <span className="text-muted-foreground">Page 3 of 10</span>
                <span className="text-sage flex items-center gap-1 font-semibold">
                    <TickMark className="size-3.5" /> Approved
                </span>
            </div>
        </div>
    );
}

function PdfMock() {
    return (
        <div className="relative mx-auto w-3/5">
            <div className="bg-paper absolute inset-0 translate-x-2 translate-y-2 rotate-3 rounded-lg border border-current/10" />
            <div className="bg-paper relative aspect-[3/4] rounded-lg border border-current/10 p-2">
                <div className="bg-sun-soft h-2/5 rounded-md" />
                <div className="mt-2 space-y-1">
                    <div className="bg-rule h-1 w-full rounded" />
                    <div className="bg-rule h-1 w-4/5 rounded" />
                </div>
            </div>
            <span className="bg-coral absolute -right-3 -bottom-2 rounded-full px-2 py-0.5 text-[10px] font-bold text-white shadow">
                PDF
            </span>
        </div>
    );
}

const STEPS = [
    {
        n: "1",
        title: "Describe your child",
        note: "Placeholder: name, age, the dog, the comfort blanket.",
        chip: "bg-sky",
        field: "bg-sky-soft",
        Mock: DescribeMock,
    },
    {
        n: "2",
        title: "Pick tonight's theme",
        note: "Placeholder: the dentist, the new school, a very good day.",
        chip: "bg-coral",
        field: "bg-coral-soft",
        Mock: ThemeMock,
    },
    {
        n: "3",
        title: "Review every page",
        note: "Placeholder: you read the whole book before they ever do.",
        chip: "bg-sun text-ink",
        field: "bg-sun-soft",
        Mock: ReviewMock,
    },
    {
        n: "4",
        title: "Read & download the PDF",
        note: "Placeholder: read in bed, print for the shelf.",
        chip: "bg-sage",
        field: "bg-sage-soft",
        Mock: PdfMock,
    },
] as const;

export function HowItWorks() {
    return (
        <section
            id="how"
            className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-12 md:px-8 md:py-16"
        >
            <div className="mx-auto max-w-2xl text-center">
                <p className="eyebrow text-coral">
                    One impactful story at a time
                </p>
                <h2 className="mt-2 text-4xl text-balance md:text-5xl">
                    From your week to{" "}
                    <span className="text-coral italic">their book</span>
                </h2>
            </div>

            <ol className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {STEPS.map(({ n, title, note, chip, field, Mock }) => (
                    <li key={n} className="flex flex-col">
                        <div
                            className={`${field} relative flex aspect-[4/3] items-center justify-center rounded-[1.5rem] p-5`}
                        >
                            <span
                                className={`${chip} font-display absolute -top-4 -left-2 flex size-11 items-center justify-center rounded-full text-xl font-bold text-white shadow-md`}
                            >
                                {n}
                            </span>
                            <div className="w-full">
                                <Mock />
                            </div>
                        </div>
                        <h3 className="mt-4 text-xl">{title}</h3>
                        <p className="text-muted-foreground mt-1 text-sm text-pretty">
                            {note}
                        </p>
                    </li>
                ))}
            </ol>
        </section>
    );
}

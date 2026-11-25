/**
 * Three parents, three quotes. Everything here is placeholder until real
 * parents have said real things — avatars are initials on crayon fields,
 * never stock faces pretending to be customers.
 */

const QUOTES = [
    {
        quote: "Placeholder quote: my daughter asks for 'her book' every single night now. The dentist story actually worked.",
        name: "Parent name",
        role: "Mum of a 4-year-old",
        initials: "AM",
        chip: "bg-coral-soft text-coral",
    },
    {
        quote: "Placeholder quote: we printed the new-baby story and the big brother reads it to the baby. I was not ready.",
        name: "Parent name",
        role: "Dad of two",
        initials: "JK",
        chip: "bg-sky-soft text-sky",
    },
    {
        quote: "Placeholder quote: being able to read every page before bedtime is the reason I trust it. Nothing reaches her unreviewed.",
        name: "Parent name",
        role: "Mum of a 6-year-old",
        initials: "SR",
        chip: "bg-sage-soft text-sage",
    },
] as const;

function Stars() {
    return (
        <p
            className="text-sun text-lg tracking-widest"
            aria-label="5 out of 5 stars"
        >
            ★★★★★
        </p>
    );
}

export function Testimonials() {
    return (
        <section className="mx-auto w-full max-w-6xl px-5 py-16 md:px-8 md:py-20">
            <div className="mx-auto max-w-2xl text-center">
                <p className="hand text-coral text-xl">From the grown-ups</p>
                <h2 className="mt-2 text-4xl text-balance md:text-5xl">
                    Parents do the talking
                </h2>
            </div>

            <div className="mt-10 grid gap-5 md:grid-cols-3">
                {QUOTES.map((q) => (
                    <figure
                        key={q.initials}
                        className="sketch-panel flex flex-col p-6"
                    >
                        <Stars />
                        <blockquote className="mt-3 flex-1 text-pretty">
                            &ldquo;{q.quote}&rdquo;
                        </blockquote>
                        <figcaption className="mt-5 flex items-center gap-3">
                            <span
                                className={`${q.chip} font-display flex size-11 items-center justify-center rounded-full text-sm font-bold`}
                            >
                                {q.initials}
                            </span>
                            <span>
                                <span className="block text-sm font-semibold">
                                    {q.name}
                                </span>
                                <span className="text-muted-foreground block text-xs">
                                    {q.role}
                                </span>
                            </span>
                        </figcaption>
                    </figure>
                ))}
            </div>
        </section>
    );
}

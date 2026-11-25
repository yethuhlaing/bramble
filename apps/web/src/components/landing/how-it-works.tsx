import { PlaceholderPhoto, type PhotoTone } from "./placeholder-photo";

/**
 * Four portraits, four steps: describe them, pick the night's problem,
 * review every page, read and download. The reference's "shaping the
 * future" grid, retold as Bramble's actual flow.
 */

const STEPS = [
    {
        step: "Step one",
        title: "Describe your child",
        note: "Placeholder: name, age, the dog, the comfort blanket.",
        photo: "Parent and child on the sofa, talking",
        tone: "sky" as PhotoTone,
    },
    {
        step: "Step two",
        title: "Pick tonight's theme",
        note: "Placeholder: the dentist, the new school, a very good day.",
        photo: "Child pointing at a picture, excited",
        tone: "coral" as PhotoTone,
    },
    {
        step: "Step three",
        title: "Review every page",
        note: "Placeholder: you read the whole book before they ever do.",
        photo: "Parent reading on a tablet, relaxed",
        tone: "sun" as PhotoTone,
    },
    {
        step: "Step four",
        title: "Read & download the PDF",
        note: "Placeholder: read in bed, print for the shelf.",
        photo: "Bedtime reading, lamp on",
        tone: "sage" as PhotoTone,
    },
] as const;

export function HowItWorks() {
    return (
        <section
            id="how"
            className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-6 md:px-8"
        >
            <div className="mx-auto max-w-2xl text-center">
                <p className="hand text-coral text-xl">
                    One impactful story at a time
                </p>
                <h2 className="mt-2 text-4xl text-balance md:text-5xl">
                    From your week to{" "}
                    <span className="text-coral italic">their book</span>
                </h2>
            </div>

            <ol className="mt-12 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
                {STEPS.map((s) => (
                    <li key={s.step} className="text-center">
                        <PlaceholderPhoto
                            tone={s.tone}
                            label={s.photo}
                            className="mx-auto aspect-square w-full max-w-[220px] rounded-[45%_55%_48%_52%/52%_46%_54%_48%]"
                        />
                        <p className="hand mt-4">{s.step}</p>
                        <h3 className="mt-1 text-xl">{s.title}</h3>
                        <p className="text-muted-foreground mx-auto mt-1 max-w-[26ch] text-sm">
                            {s.note}
                        </p>
                    </li>
                ))}
            </ol>
        </section>
    );
}

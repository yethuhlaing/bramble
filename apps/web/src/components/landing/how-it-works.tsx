import { KidPhoto } from "./kid-photo";

/**
 * Four portraits, four steps: describe them, pick the night's problem,
 * review every page, read and download. The reference's "shaping the
 * future" grid, retold as Bramble's actual flow. Each kid is a cutout
 * standing on a soft crayon blob, head and shoulders breaking past its top.
 */

const STEPS = [
    {
        step: "Step one",
        title: "Describe your child",
        note: "Placeholder: name, age, the dog, the comfort blanket.",
        src: "/kids/kid-2.png",
        alt: "A girl grins straight at the camera",
        accent: "text-sky",
        field: "bg-sky-soft",
    },
    {
        step: "Step two",
        title: "Pick tonight's theme",
        note: "Placeholder: the dentist, the new school, a very good day.",
        src: "/kids/kid-5.png",
        alt: "A boy in red boxing gloves squares up to the week",
        accent: "text-coral",
        field: "bg-coral-soft",
    },
    {
        step: "Step three",
        title: "Review every page",
        note: "Placeholder: you read the whole book before they ever do.",
        src: "/kids/kid-6.png",
        alt: "A boy with crossed arms inspects the result",
        accent: "text-sun",
        field: "bg-sun-soft",
    },
    {
        step: "Step four",
        title: "Read & download the PDF",
        note: "Placeholder: read in bed, print for the shelf.",
        src: "/kids/kid-1.png",
        alt: "A toddler laughs with her head tilted",
        accent: "text-sage",
        field: "bg-sage-soft",
    },
] as const;

export function HowItWorks() {
    return (
        <section
            id="how"
            className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 py-16 md:px-8 md:py-20"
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
                        <KidPhoto
                            src={s.src}
                            alt={s.alt}
                            className="mx-auto aspect-[2/3] w-full max-w-[250px]"
                            field={`${s.field} inset-x-[14%] bottom-[2%] top-[46%] rounded-[46%_54%_44%_56%/52%_48%_52%_48%]`}
                            sizes="(max-width: 640px) 70vw, 250px"
                        />
                        <p className={`hand mt-4 ${s.accent}`}>{s.step}</p>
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

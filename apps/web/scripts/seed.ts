/**
 * Seeds the Template catalogue.
 *
 * What a catalogue entry is changed under ADR 0009. It used to be what a
 * Story was *made of*: a Scenario with a clinically authored Skeleton whose
 * Beats carried the book's actual prose, so every story about a new baby
 * contained the sentence "Then {{babyName}} was really, truly here." A family
 * whose week did not match an entry got the nearest entry anyway, and a
 * family whose week did match got the same book as everyone else who matched
 * it.
 *
 * A Scenario is now a **Template**: a starting point for a Guardian who would
 * rather not talk to anything tonight. It knows what a situation is usually
 * about and what it usually needs known, and that is all it contributes —
 * tapping one prefills a Brief, the Guardian changes it, and the Story is
 * composed from that exactly as a conversation's is. So there are no
 * Skeletons here any more, and there is more than one entry: a shelf of one
 * was the old model's problem, not its content.
 *
 * It writes through the same schema the router validates with
 * (`scenarioInputSchema`), so a seeded Template is exactly as legal as an
 * authored one. It does not call the router, because every authoring
 * procedure is `protectedProcedure` and a script has no session.
 *
 * Idempotent: re-running updates each entry in place.
 *
 * THE COPY BELOW IS PLACEHOLDER. It is structurally valid and reads sanely,
 * but it carries no clinical sign-off. Replace it before this is in front of
 * a real Guardian.
 */
import { createDb } from "@bramble/db";
import { scenario } from "@bramble/db/schema/story";
import { scenarioInputSchema } from "@bramble/story";
import { eq } from "drizzle-orm";

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
    throw new Error("DATABASE_URL is not set: there is nothing to seed into");
}
const db = createDb({ DATABASE_URL });

/**
 * One Template: what this kind of week is usually about, and the handful of
 * things worth knowing about it.
 *
 * The prompts are stored in the `intake_questions` column, which is where
 * the authored Intake used to live. Only their labels are read now — nothing
 * is validated against them, because a Guardian's answer becomes a note on
 * the Brief rather than a typed engine variable. They are suggestions, and
 * every one of them is optional.
 */
type Template = {
    slug: string;
    category: string;
    title: string;
    blurb: string;
    sensitive?: boolean;
    prompts: string[];
};

const TEMPLATES: Template[] = [
    {
        slug: "new-sibling",
        category: "family-changes",
        title: "A new baby is coming",
        blurb: "For the weeks before and after a new sibling arrives, when a child is working out whether there is still room for them.",
        prompts: [
            "What will the baby be called, or what are you calling them for now?",
            "When is the baby due, or when did they arrive?",
            "How is your child reacting, most of the time?",
            "Is there something they have started doing again that they had grown out of?",
        ],
    },
    {
        slug: "starting-school",
        category: "school-and-social",
        title: "Starting somewhere new",
        blurb: "For a first day at a new school, nursery or class, and the week of waiting that comes before it.",
        prompts: [
            "Where are they starting, and when?",
            "What are they most worried about?",
            "Who will be there that they already know?",
            "What are they taking with them?",
        ],
    },
    {
        slug: "big-feelings",
        category: "behaviour",
        title: "A feeling too big to hold",
        blurb: "For the meltdowns, the slammed doors and the hitting — when a feeling arrives faster than a child can do anything with it.",
        prompts: [
            "What usually sets it off?",
            "What does it look like when it happens?",
            "What helps afterwards, if anything does?",
            "What do you find yourself saying?",
        ],
    },
    {
        slug: "the-dark",
        category: "fears",
        title: "The dark, and what is in it",
        blurb: "For bedtime fears — the shapes in the corner, the hallway light, the third time they call you back.",
        prompts: [
            "What happens at bedtime now?",
            "What are they afraid is there?",
            "What is in the room with them?",
            "What have you already tried?",
        ],
    },
    {
        slug: "hospital-visit",
        category: "body-and-health",
        title: "A hospital, a doctor, a procedure",
        blurb: "For an appointment, a test or a stay — when a child needs to know what will happen before it happens.",
        sensitive: true,
        prompts: [
            "What is happening, and when?",
            "What have they been told so far?",
            "What are they most worried about?",
            "Who will be with them?",
        ],
    },
    {
        slug: "someone-has-died",
        category: "loss-and-grief",
        title: "Someone has died",
        blurb: "For a death in the family — a grandparent, a parent, a pet — and the questions that come days later.",
        sensitive: true,
        prompts: [
            "Who died, and when?",
            "What has your child been told?",
            "What are they asking about?",
            "What do you want them to hold on to?",
        ],
    },
];

/**
 * Writes one Template, creating or updating it.
 *
 * `liveAt` is set here rather than behind a separate go-live step. That step
 * existed because a Scenario could not be used until both of its Skeleton
 * kinds were authored and signed off; a Template has nothing to wait for.
 */
async function upsert(template: Template): Promise<"created" | "updated"> {
    const parsed = scenarioInputSchema.parse({
        slug: template.slug,
        category: template.category,
        title: template.title,
        blurb: template.blurb,
        ageBands: ["2-4", "5-7", "8-10"],
        sensitive: template.sensitive ?? false,
    });

    const values = {
        ...parsed,
        intakeQuestions: template.prompts.map((label) => ({ label })),
        liveAt: new Date(),
    };

    const [existing] = await db
        .select({ id: scenario.id })
        .from(scenario)
        .where(eq(scenario.slug, template.slug))
        .limit(1);

    if (existing) {
        await db
            .update(scenario)
            .set(values)
            .where(eq(scenario.id, existing.id));
        return "updated";
    }

    await db.insert(scenario).values(values);
    return "created";
}

async function main() {
    for (const template of TEMPLATES) {
        const outcome = await upsert(template);
        const mark = outcome === "created" ? "+" : "·";
        console.log(
            `${mark} template "${template.slug}" ${outcome} (${template.prompts.length} prompts)`,
        );
    }
    console.log(
        `\nSeeded ${TEMPLATES.length} templates. /stories/new reads the real catalogue;` +
            " the conversation needs none of it.",
    );
}

// Not a top-level await: this package is CommonJS, so the runner would
// refuse one. The exit code is what a CI step or a frustrated rerun reads.
main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
});

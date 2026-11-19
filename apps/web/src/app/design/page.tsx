import { Button } from "@cartoon/ui/components/button";
import {
    EmptyChildrenScene,
    EmptyGeneratingScene,
    EmptyLibraryScene,
} from "@cartoon/ui/components/brand/empty-states";
import { HeroScene } from "@cartoon/ui/components/brand/hero-scene";
import {
    HomeBackdrop,
    HomeDoor,
    HomeOpenBook,
    HomeShelf,
} from "@cartoon/ui/components/brand/home-scene";
import {
    CharacterPortrait,
    PORTRAIT_TONES,
} from "@cartoon/ui/components/brand/character-portrait";
import { ChildCharacter } from "@cartoon/ui/components/brand/child-character";
import {
    FAMILY_STRUCTURE_ILLUSTRATIONS,
    FamilyStructureScene,
} from "@cartoon/ui/components/brand/family-structures";
import { Mascot } from "@cartoon/ui/components/brand/mascot";
import {
    ChoiceMark,
    NoMark,
    YesMark,
} from "@cartoon/ui/components/brand/choice-marks";
import { ScenarioCover } from "@cartoon/ui/components/brand/scenario-cover";
import {
    COMFORT_ICONS,
    PET_ICONS,
    WorldIcon,
} from "@cartoon/ui/components/brand/world-icons";
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from "@cartoon/ui/components/card";
import { Input } from "@cartoon/ui/components/input";

/** Mirrors SCENARIO_CATEGORIES; the cover art is drawn per category (W5). */
const SCENARIO_COVER_CATEGORIES = [
    "family-changes",
    "fears",
    "body-and-health",
    "behaviour",
    "school-and-social",
    "loss-and-grief",
] as const;

const swatches = [
    { name: "cream", varName: "--cream", className: "bg-cream" },
    { name: "paper", varName: "--paper", className: "bg-paper" },
    { name: "ink", varName: "--ink", className: "bg-ink" },
    { name: "ink-soft", varName: "--ink-soft", className: "bg-ink-soft" },
    { name: "coral", varName: "--coral", className: "bg-coral" },
    { name: "coral-soft", varName: "--coral-soft", className: "bg-coral-soft" },
    { name: "sage", varName: "--sage", className: "bg-sage" },
    { name: "sage-soft", varName: "--sage-soft", className: "bg-sage-soft" },
    { name: "sky", varName: "--sky", className: "bg-sky" },
    { name: "sky-soft", varName: "--sky-soft", className: "bg-sky-soft" },
] as const;

const semantic = [
    "background",
    "foreground",
    "card",
    "primary",
    "secondary",
    "accent",
    "muted",
    "muted-foreground",
    "border",
    "ring",
    "destructive",
] as const;

const radii = [
    { name: "xs", className: "rounded-xs" },
    { name: "sm", className: "rounded-sm" },
    { name: "md", className: "rounded-md" },
    { name: "lg", className: "rounded-lg" },
    { name: "xl", className: "rounded-xl" },
    { name: "2xl", className: "rounded-2xl" },
] as const;

const motion = [
    { name: "fast + gentle", className: "duration-fast ease-gentle" },
    { name: "base + gentle", className: "duration-base ease-gentle" },
    { name: "slow + bounce", className: "duration-slow ease-bounce" },
] as const;

function Section({
    title,
    children,
}: {
    title: string;
    children: React.ReactNode;
}) {
    return (
        <section className="space-y-4">
            <h2 className="text-2xl">{title}</h2>
            {children}
        </section>
    );
}

export default function DesignPage() {
    return (
        <main className="mx-auto max-w-5xl space-y-12 overflow-y-auto p-8">
            <header className="space-y-2">
                <h1 className="text-4xl">Design language</h1>
                <p className="text-muted-foreground">
                    Warm pastel storybook: cream paper, ink outlines, coral /
                    sage / sky. Light mode only. Everything below uses tokens,
                    no raw hex.
                </p>
            </header>

            <Section title="Brand palette">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                    {swatches.map((s) => (
                        <div key={s.name} className="space-y-1">
                            <div
                                className={`h-16 rounded-lg border ${s.className}`}
                            />
                            <p className="text-xs text-muted-foreground">
                                {s.name}{" "}
                                <code className="text-[10px]">{s.varName}</code>
                            </p>
                        </div>
                    ))}
                </div>
            </Section>

            <Section title="Semantic tokens">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {semantic.map((name) => (
                        <div key={name} className="space-y-1">
                            <div
                                className="h-12 rounded-lg border"
                                style={{ background: `var(--${name})` }}
                            />
                            <p className="text-xs text-muted-foreground">
                                --{name}
                            </p>
                        </div>
                    ))}
                </div>
            </Section>

            <Section title="Type scale">
                <div className="space-y-2">
                    <p className="font-display text-4xl">
                        Display 4xl — Baloo 2
                    </p>
                    <p className="font-display text-2xl">
                        Display 2xl — for section headings
                    </p>
                    <p className="text-base">
                        Body base — Nunito, for short parent-facing copy that
                        stays easy to read.
                    </p>
                    <p className="text-sm text-muted-foreground">
                        Body sm muted — supporting notes and hints.
                    </p>
                </div>
            </Section>

            <Section title="Radii">
                <div className="flex flex-wrap items-end gap-4">
                    {radii.map((r) => (
                        <div key={r.name} className="space-y-1 text-center">
                            <div
                                className={`size-20 border-2 bg-paper ${r.className}`}
                            />
                            <p className="text-xs text-muted-foreground">
                                {r.className}
                            </p>
                        </div>
                    ))}
                </div>
            </Section>

            <Section title="Motion">
                <div className="flex flex-wrap gap-4">
                    {motion.map((m) => (
                        <div
                            key={m.name}
                            className={`group flex h-24 w-40 items-end rounded-lg border bg-paper p-3 transition-transform hover:-translate-y-2 ${m.className}`}
                        >
                            <p className="text-xs text-muted-foreground">
                                {m.name} (hover)
                            </p>
                        </div>
                    ))}
                </div>
            </Section>

            <Section title="Components on tokens">
                <div className="flex flex-wrap items-center gap-3">
                    <Button>Primary</Button>
                    <Button variant="secondary">Secondary</Button>
                    <Button variant="outline">Outline</Button>
                    <Button variant="destructive">Destructive</Button>
                    <Input className="max-w-48" placeholder="Child's name..." />
                </div>
                <Card className="max-w-sm">
                    <CardHeader>
                        <CardTitle>A storybook card</CardTitle>
                    </CardHeader>
                    <CardContent>
                        Cream paper, ink text, generous corners.
                    </CardContent>
                </Card>
            </Section>

            <Section title="Mascot — Pip the fox cub">
                <div className="flex items-end gap-6">
                    <Mascot className="size-40" />
                    <Mascot className="size-24" />
                    <Mascot className="size-12" />
                </div>
            </Section>

            <Section title="Landing hero scene">
                <HeroScene className="w-full rounded-xl border" />
            </Section>

            <Section title="Empty states">
                <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1">
                        <EmptyChildrenScene className="w-full rounded-xl border bg-paper" />
                        <p className="text-xs text-muted-foreground">
                            No Children yet
                        </p>
                    </div>
                    <div className="space-y-1">
                        <EmptyLibraryScene className="w-full rounded-xl border bg-paper" />
                        <p className="text-xs text-muted-foreground">
                            Empty Library
                        </p>
                    </div>
                    <div className="space-y-1">
                        <EmptyGeneratingScene className="w-full rounded-xl border bg-paper" />
                        <p className="text-xs text-muted-foreground">
                            Nothing generating
                        </p>
                    </div>
                </div>
            </Section>

            <Section title="Scenario covers (W5)">
                <div className="grid gap-4 sm:grid-cols-3">
                    {SCENARIO_COVER_CATEGORIES.map((category) => (
                        <div key={category} className="space-y-1">
                            <ScenarioCover
                                category={category}
                                className="w-full rounded-xl border"
                            />
                            <p className="text-xs text-muted-foreground">
                                {category}
                            </p>
                        </div>
                    ))}
                </div>
            </Section>

            <Section title="Intake answer marks (W5)">
                <div className="flex flex-wrap items-center gap-3">
                    {Array.from({ length: 8 }, (_, index) => (
                        <ChoiceMark
                            key={index}
                            index={index}
                            className="size-12"
                        />
                    ))}
                    <YesMark className="size-12" />
                    <NoMark className="size-12" />
                </div>
            </Section>

            <Section title="Home scene layers (for W3)">
                <div className="space-y-4">
                    <HomeBackdrop className="aspect-video w-full rounded-xl border" />
                    <HomeShelf className="w-full rounded-xl border bg-paper" />
                    <HomeOpenBook className="mx-auto w-full max-w-xl rounded-xl border bg-paper" />
                    <HomeDoor className="mx-auto h-56 w-auto rounded-xl border bg-paper" />
                </div>
            </Section>

            <Section title="Character portraits (Home cards, W3/W4)">
                <div className="flex flex-wrap gap-4">
                    {PORTRAIT_TONES.map((tone) => (
                        <div key={tone} className="space-y-1">
                            <CharacterPortrait
                                tone={tone}
                                className="size-28 rounded-xl border bg-paper"
                            />
                            <p className="text-xs text-muted-foreground">
                                {tone}
                            </p>
                        </div>
                    ))}
                </div>
            </Section>

            <Section title="Character preview traits (profile builder, W4)">
                <div className="flex flex-wrap gap-4">
                    {[
                        { label: "straight, long", props: { hairTexture: "straight" as const, hairLength: "long" as const, skinColour: "var(--skin-porcelain)", hairColour: "var(--hair-blonde)", eyeColour: "var(--eye-blue)" } },
                        { label: "coily, short + glasses", props: { hairTexture: "coily" as const, hairLength: "short" as const, skinColour: "var(--skin-deep)", hairColour: "var(--hair-black)", eyeColour: "var(--eye-brown)", glasses: true } },
                        { label: "curly, shoulder + freckles", props: { hairTexture: "curly" as const, hairLength: "shoulder" as const, skinColour: "var(--skin-tan)", hairColour: "var(--hair-auburn)", eyeColour: "var(--eye-green)", freckles: true } },
                        { label: "wheelchair + hearing aid", props: { hairTexture: "wavy" as const, hairLength: "short" as const, skinColour: "var(--skin-olive)", hairColour: "var(--hair-brown)", eyeColour: "var(--eye-hazel)", wheelchair: true, hearingAid: true } },
                        { label: "prosthetic + feeding tube", props: { hairTexture: "straight" as const, hairLength: "shoulder" as const, skinColour: "var(--skin-brown)", hairColour: "var(--hair-dark-brown)", eyeColour: "var(--eye-grey)", prosthetic: true, feedingTube: true, birthmark: true } },
                    ].map((sample) => (
                        <div key={sample.label} className="space-y-1">
                            <ChildCharacter
                                {...sample.props}
                                className="size-32 rounded-xl border bg-paper"
                            />
                            <p className="text-xs text-muted-foreground">
                                {sample.label}
                            </p>
                        </div>
                    ))}
                </div>
            </Section>

            <Section title="Family Structure (ADR 0001 — none is a default)">
                <div className="grid gap-4 sm:grid-cols-3">
                    {FAMILY_STRUCTURE_ILLUSTRATIONS.map((structure) => (
                        <div key={structure} className="space-y-1">
                            <FamilyStructureScene
                                structure={structure}
                                className="w-full rounded-xl border bg-paper"
                            />
                            <p className="text-xs text-muted-foreground">
                                {structure}
                            </p>
                        </div>
                    ))}
                </div>
            </Section>

            <Section title="World icons (pets and comfort objects, W4)">
                <div className="flex flex-wrap gap-4">
                    {[...PET_ICONS, ...COMFORT_ICONS].map((name) => (
                        <div key={name} className="space-y-1">
                            <WorldIcon
                                name={name}
                                className="size-20 rounded-xl border bg-paper"
                            />
                            <p className="text-xs text-muted-foreground">
                                {name}
                            </p>
                        </div>
                    ))}
                </div>
            </Section>
        </main>
    );
}

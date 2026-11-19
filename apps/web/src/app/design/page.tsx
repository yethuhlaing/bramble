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
import { Mascot } from "@cartoon/ui/components/brand/mascot";
import {
    ChoiceMark,
    NoMark,
    YesMark,
} from "@cartoon/ui/components/brand/choice-marks";
import { ScenarioCover } from "@cartoon/ui/components/brand/scenario-cover";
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
        </main>
    );
}

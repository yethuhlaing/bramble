"use client";

import {
    CharacterPortrait,
    portraitTone,
} from "@cartoon/ui/components/brand/character-portrait";
import { EmptyChildrenScene } from "@cartoon/ui/components/brand/empty-states";
import {
    HomeBackdrop,
    HomeDoor,
    HomeOpenBook,
    HomeShelf,
} from "@cartoon/ui/components/brand/home-scene";
import Link from "next/link";
import { useEffect, useRef } from "react";

import type { HomeBook, HomeChild, HomeData } from "@/fixtures/home";

/**
 * The Home (W3): one illustrated room that *is* the navigation. There is no
 * sidebar and no menu — every destination is a drawn thing a Guardian can
 * point at. Each hotspot is a real link, so the scene is a tab order as much
 * as it is a picture.
 *
 *   character card → /children/[childId]   the profile builder (W4)
 *   open book      → /stories/new          story creation (W5)
 *   bookshelf      → /library              the Library (W6)
 *   corner door    → /account              account, billing, data (W7)
 *
 * On a phone the same links reflow to a stack: cards in a column, the book as
 * a full-width button, the shelf as a horizontal strip. Nothing is dropped.
 */

/**
 * How far each card is lifted off the row, so two Children read as placed in
 * the scene rather than listed. Applied as a margin, not a transform, so the
 * hover and press transforms compose with it instead of cancelling it.
 */
const LIFTS = ["-2.5rem", "1.5rem", "-1rem", "2rem"] as const;
const TILTS = ["-3deg", "2.5deg", "1.5deg", "-2deg"] as const;

export default function HomeScene({ children, books, isFixture }: HomeData) {
    const sceneRef = useParallax();

    return (
        <div
            ref={sceneRef}
            className="relative min-h-svh w-full overflow-hidden bg-cream"
        >
            <ParallaxLayer depth={0.5} className="absolute inset-0 -m-8">
                <HomeBackdrop
                    aria-hidden
                    className="h-full w-full"
                    role={undefined}
                    aria-label={undefined}
                />
            </ParallaxLayer>

            <div className="relative mx-auto flex min-h-svh w-full max-w-7xl flex-col gap-8 px-5 pt-8 pb-14 md:block md:px-10">
                <header className="max-w-lg md:absolute md:top-10 md:left-10">
                    <h1 className="text-3xl md:text-4xl">Your storybook room</h1>
                    <p className="mt-1 text-muted-foreground">
                        Pick a character, open the book, or visit the shelf.
                        {isFixture ? " (Showing example characters.)" : null}
                    </p>
                </header>

                {children.length === 0 ? (
                    <FirstProfileInvitation />
                ) : (
                    <>
                        <ParallaxLayer
                            depth={-0.9}
                            className="md:absolute md:inset-x-10 md:top-[52%]"
                        >
                            <ul className="flex flex-col gap-4 md:flex-row md:items-start md:justify-center md:gap-10">
                                {children.map((child, index) => (
                                    <li key={child.id}>
                                        <CharacterCard
                                            child={child}
                                            bookCount={
                                                books.filter(
                                                    (book) =>
                                                        book.childId ===
                                                        child.id,
                                                ).length
                                            }
                                            index={index}
                                        />
                                    </li>
                                ))}
                            </ul>
                        </ParallaxLayer>

                        <ParallaxLayer
                            depth={-1.6}
                            /* Centred with auto margins, not -translate-x-1/2:
                               the parallax lean already owns `translate`. */
                            className="md:absolute md:inset-x-0 md:top-[16%] md:mx-auto md:w-[26rem]"
                        >
                            <MakeAStoryBook />
                        </ParallaxLayer>

                        <ParallaxLayer
                            depth={-0.4}
                            className="md:absolute md:bottom-10 md:left-10 md:w-[22rem]"
                        >
                            <LibraryShelf books={books} />
                        </ParallaxLayer>
                    </>
                )}

                {/* Last in the DOM on purpose: the way out comes after the way in. */}
                <AccountDoor />
            </div>
        </div>
    );
}

/* ------------------------------------------------------------------ hotspots */

const HOTSPOT =
    "group block rounded-3xl outline-hidden transition duration-base ease-gentle " +
    "focus-visible:ring-4 focus-visible:ring-ring focus-visible:ring-offset-4 " +
    "focus-visible:ring-offset-background";

function CharacterCard({
    child,
    bookCount,
    index,
}: {
    child: HomeChild;
    bookCount: number;
    index: number;
}) {
    return (
        <Link
            href={`/children/${child.id}`}
            aria-label={`Open ${child.name}'s profile — ${bookCount} ${bookCount === 1 ? "book" : "books"}`}
            className={`${HOTSPOT} md:mt-[var(--lift)] md:rotate-[var(--tilt)] hover:-translate-y-1 hover:scale-[1.03] active:scale-[0.98] active:translate-y-0`}
            style={
                {
                    "--lift": LIFTS[index % LIFTS.length],
                    "--tilt": TILTS[index % TILTS.length],
                } as React.CSSProperties
            }
        >
            <div className="flex items-center gap-4 rounded-3xl border-2 border-ink bg-paper px-5 py-4 shadow-[0_6px_0_0_var(--ink)] md:w-48 md:flex-col md:gap-2 md:px-4 md:py-5">
                <CharacterPortrait
                    tone={portraitTone(child.id)}
                    aria-hidden
                    role={undefined}
                    aria-label={undefined}
                    className="size-16 shrink-0 md:size-28"
                />
                <div className="md:text-center">
                    <p className="font-display text-xl leading-tight">
                        {child.name}
                    </p>
                    <p className="text-sm text-muted-foreground">
                        {bookCount === 0
                            ? "No books yet"
                            : `${bookCount} ${bookCount === 1 ? "book" : "books"}`}
                    </p>
                </div>
            </div>
        </Link>
    );
}

function MakeAStoryBook() {
    return (
        <Link
            href="/stories/new"
            aria-label="Make a new story"
            className={`${HOTSPOT} relative w-full hover:-translate-y-1.5 hover:scale-[1.02] active:scale-[0.99]`}
        >
            <HomeOpenBook
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="hidden h-auto w-full drop-shadow-[0_10px_0_rgba(0,0,0,0.06)] md:block"
            />
            <span className="hidden md:absolute md:inset-x-0 md:bottom-[18%] md:block md:text-center md:font-display md:text-2xl md:text-ink">
                Make a new story
            </span>
            {/* Phone: the same destination as a full-width button. */}
            <span className="flex w-full items-center justify-center gap-3 rounded-3xl border-2 border-ink bg-primary px-6 py-4 font-display text-xl text-primary-foreground shadow-[0_6px_0_0_var(--ink)] md:hidden">
                <HomeOpenBook
                    aria-hidden
                    role={undefined}
                    aria-label={undefined}
                    className="h-9 w-14"
                />
                Make a new story
            </span>
        </Link>
    );
}

function LibraryShelf({ books }: { books: HomeBook[] }) {
    const count = books.length;

    return (
        <Link
            href="/library"
            aria-label={
                count === 0
                    ? "Open the Library — no books yet"
                    : `Open the Library — ${count} ${count === 1 ? "book" : "books"}`
            }
            className={`${HOTSPOT} w-full hover:-translate-y-1 active:translate-y-0`}
        >
            <HomeShelf
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="hidden h-auto w-full md:block"
            />
            <span className="flex items-center gap-3 overflow-hidden rounded-3xl border-2 border-ink bg-paper px-4 py-3 shadow-[0_6px_0_0_var(--ink)] md:mt-1 md:block md:border-0 md:bg-transparent md:px-0 md:py-0 md:text-center md:shadow-none">
                <span className="flex shrink-0 gap-1.5 md:hidden" aria-hidden>
                    {books.slice(0, 4).map((book) => (
                        <span
                            key={book.id}
                            className="h-9 w-6 rounded-sm border-2 border-ink bg-secondary"
                        />
                    ))}
                </span>
                <span className="truncate font-display text-lg">
                    The Library
                    <span className="ml-2 text-sm font-normal text-muted-foreground">
                        {count === 0
                            ? "empty for now"
                            : `${count} ${count === 1 ? "book" : "books"}`}
                    </span>
                </span>
            </span>
        </Link>
    );
}

function AccountDoor() {
    return (
        <Link
            href="/account"
            aria-label="Account and settings"
            className={`${HOTSPOT} absolute top-6 right-5 flex items-center gap-2 hover:-translate-y-0.5 active:translate-y-0 md:top-10 md:right-10`}
        >
            <span className="font-display text-sm text-muted-foreground md:text-base">
                Account
            </span>
            <HomeDoor
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="h-16 w-auto md:h-28"
            />
        </Link>
    );
}

function FirstProfileInvitation() {
    return (
        <div className="flex flex-1 flex-col items-center justify-center gap-6 text-center md:absolute md:inset-x-0 md:top-[26%]">
            <EmptyChildrenScene
                aria-hidden
                role={undefined}
                aria-label={undefined}
                className="h-auto w-full max-w-sm"
            />
            <div className="max-w-md">
                <h2 className="text-2xl">No characters yet</h2>
                <p className="mt-1 text-muted-foreground">
                    Every story starts with one child. Tell us who they are and
                    Pip will do the rest.
                </p>
            </div>
            <Link
                href="/children/new"
                className={`${HOTSPOT} rounded-3xl border-2 border-ink bg-primary px-7 py-3.5 font-display text-xl text-primary-foreground shadow-[0_6px_0_0_var(--ink)] hover:-translate-y-1 active:translate-y-0`}
            >
                Make the first profile
            </Link>
        </div>
    );
}

/* -------------------------------------------------------------------- motion */

/**
 * Gentle parallax: pointer position becomes `--px`/`--py` on the scene root,
 * and each layer leans by its own depth. Pointer-driven only — skipped for
 * reduced motion and for coarse pointers, where a phone has nothing to lean
 * towards and the scroll should stay cheap.
 */
function useParallax() {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const el = ref.current;
        if (!el) return;
        if (
            window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
            !window.matchMedia("(pointer: fine)").matches
        ) {
            return;
        }

        let frame = 0;
        const onMove = (event: PointerEvent) => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                const box = el.getBoundingClientRect();
                el.style.setProperty(
                    "--px",
                    ((event.clientX - box.left) / box.width - 0.5).toFixed(3),
                );
                el.style.setProperty(
                    "--py",
                    ((event.clientY - box.top) / box.height - 0.5).toFixed(3),
                );
            });
        };
        const onLeave = () => {
            el.style.setProperty("--px", "0");
            el.style.setProperty("--py", "0");
        };

        window.addEventListener("pointermove", onMove, { passive: true });
        el.addEventListener("pointerleave", onLeave);
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener("pointermove", onMove);
            el.removeEventListener("pointerleave", onLeave);
        };
    }, []);

    return ref;
}

/** One parallax plane. Positive depth sits behind, negative in front. */
function ParallaxLayer({
    depth,
    className,
    children,
}: {
    depth: number;
    className?: string;
    children: React.ReactNode;
}) {
    return (
        <div
            className={`motion-safe:transition-[translate] motion-safe:duration-slow motion-safe:ease-gentle ${className ?? ""}`}
            style={{
                translate: `calc(var(--px, 0) * ${depth * 18}px) calc(var(--py, 0) * ${depth * 12}px)`,
            }}
        >
            {children}
        </div>
    );
}

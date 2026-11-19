import { Wordmark } from "@/components/chrome/wordmark";
import { ThemeToggle } from "@/components/theme-toggle";

/**
 * The frame around `/login` and `/register`. Both are reachable by direct URL
 * only — nothing public links to them while the site is in waitlist mode —
 * so this is the first and often only chrome a Guardian sees.
 *
 * It used to lead with the mascot, a round fox the size of a fist. The fox
 * belongs in the Book, not on the door: a parent typing a password wants to
 * know what they are signing into, so the wordmark takes the top and the
 * drawing stays in the line weight of the card.
 */
export default function AuthShell({
    title,
    subtitle,
    children,
    footer,
}: {
    title: string;
    subtitle: string;
    children: React.ReactNode;
    footer: React.ReactNode;
}) {
    return (
        <main className="bg-background flex min-h-svh flex-col items-center justify-center px-5 py-12">
            <div className="fixed top-4 right-4">
                <ThemeToggle />
            </div>

            <div className="w-full max-w-md">
                <div className="flex flex-col items-center text-center">
                    <Wordmark className="text-2xl" />
                    <h1 className="mt-7 text-3xl">{title}</h1>
                    <p className="hand mt-1 text-lg">{subtitle}</p>
                </div>

                <div className="sketch-panel mt-7 p-6">{children}</div>

                <div className="text-muted-foreground mt-5 text-center text-sm">
                    {footer}
                </div>
            </div>
        </main>
    );
}

import { Mascot } from "@cartoon/ui/components/brand/mascot";

/**
 * The frame around `/login` and `/register`. Both are reachable by direct URL
 * only — nothing public links to them while the site is in waitlist mode (W2)
 * — so this is the first and often only chrome a Guardian sees. It is dressed
 * in the storybook language rather than the scaffold's bare form.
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
        <main className="flex min-h-svh items-center justify-center bg-cream px-5 py-12">
            <div className="w-full max-w-md">
                <div className="flex flex-col items-center text-center">
                    <Mascot aria-hidden role={undefined} aria-label={undefined} className="size-24" />
                    <h1 className="mt-2 text-3xl">{title}</h1>
                    <p className="mt-1 text-muted-foreground">{subtitle}</p>
                </div>

                <div className="mt-6 rounded-3xl border-2 border-ink bg-paper p-6 shadow-[0_8px_0_0_var(--ink)]">
                    {children}
                </div>

                <div className="mt-5 text-center text-sm text-muted-foreground">
                    {footer}
                </div>
            </div>
        </main>
    );
}

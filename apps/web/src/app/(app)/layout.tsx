import { SiteHeader } from "@/components/chrome/site-header";
import { requireSession } from "@/server/session";

/**
 * The signed-in shell.
 *
 * It does two things: it gates on a session — any route under `(app)` is
 * unreachable without one and lands on `/login` instead — and it draws the
 * one line of chrome the product has. The loud footer is not here on
 * purpose: it belongs to the pages someone arrives at (the landing page, the
 * Home), not to the reader or the story builder, where it would shout over
 * the work.
 */
export default async function AppLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    await requireSession();

    return (
        <div className="bg-background flex min-h-svh flex-col">
            <SiteHeader />
            <div className="flex flex-1 flex-col">{children}</div>
        </div>
    );
}

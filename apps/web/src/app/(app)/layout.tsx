import { AppShell } from "@/components/chrome/app-shell";
import { requireSession } from "@/server/session";

/**
 * The signed-in shell.
 *
 * It does two things: it gates on a session — any route under `(app)` is
 * unreachable without one and lands on `/login` instead — and it hands the
 * page to the workbench chrome (sidebar, topbar).
 *
 * Two things are deliberately *not* here. The loud drawn footer belongs to
 * the landing page, where someone is deciding whether to trust us; inside
 * the app it would be a 620px advert under every errand. And the reader —
 * `/library/[childId]/[bookId]` — lives in its own route group, `(read)`,
 * so the one screen a child looks at has no chrome around it at all.
 */
export default async function AppLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const session = await requireSession();

    return <AppShell email={session.user.email}>{children}</AppShell>;
}

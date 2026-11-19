import { requireSession } from "@/server/session";

/**
 * The signed-in shell. It is deliberately empty of chrome: the Home scene
 * *is* the navigation (see GLOSSARY.md, "The product surface"), so there is no
 * sidebar, no menu tree and no breadcrumb here for the inner screens to
 * inherit. All this layout contributes is the auth gate — any route under
 * `(app)` is unreachable without a session, and lands on `/login` instead.
 */
export default async function AppLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    await requireSession();

    return <div className="min-h-svh bg-background">{children}</div>;
}

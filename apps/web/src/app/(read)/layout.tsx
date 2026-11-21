import { requireSession } from "@/server/session";

/**
 * The reading room.
 *
 * Everything else a Guardian does happens inside the workbench — sidebar,
 * topbar, their own name in the corner. The Book does not. It is the one
 * screen in the product a *child* looks at, usually held in front of them by
 * someone else, and a navigation rail down the side of a picture book is
 * both a distraction and an invitation to press something.
 *
 * So this route group sits beside `(app)` rather than inside it: same gate,
 * no chrome. The page draws the whole surface itself, including its own way
 * back to the shelf.
 */
export default async function ReadLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    await requireSession();

    return children;
}

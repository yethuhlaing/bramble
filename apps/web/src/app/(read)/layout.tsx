import { Andika } from "next/font/google";

import { requireSession } from "@/server/session";

/*
 * The story's own face: the letterforms children are taught to write. It is
 * loaded here and nowhere else, so only the reader pays for it.
 */
const andika = Andika({
    variable: "--font-andika",
    weight: ["400", "700"],
    subsets: ["latin"],
    display: "swap",
});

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

    return <div className={`${andika.variable} contents`}>{children}</div>;
}

import { InkDefs } from "@bramble/ui/components/sketch/ink-defs";
import type { Metadata } from "next";
import { Andika, DM_Sans, Fredoka } from "next/font/google";

import "../index.css";
import Providers from "@/components/providers";

/*
 * Three faces, three jobs — see the header of globals.css.
 *   Fredoka    every heading, the wordmark, badges and buttons
 *   DM Sans    everything a parent reads or types, and every aside
 *   Andika     the story's own text: letterforms kids are taught to write
 *
 * It used to be five. Nunito and Caveat went because a single screen was
 * showing four of them at once, which reads as noise rather than character;
 * the voices are carried by size, weight and colour instead.
 */
const fredoka = Fredoka({
    variable: "--font-fredoka",
    subsets: ["latin"],
    display: "swap",
});

const dmSans = DM_Sans({
    variable: "--font-dmsans",
    subsets: ["latin"],
    display: "swap",
});

const andika = Andika({
    variable: "--font-andika",
    weight: ["400", "700"],
    subsets: ["latin"],
    display: "swap",
});

export const metadata: Metadata = {
    title: "Bramble",
    description: "Stories drawn for one child, by the grown-up who knows them.",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        /*
         * `suppressHydrationWarning` is required by next-themes: it writes
         * the resolved theme onto <html> before React hydrates, so the
         * server's markup and the client's first pass differ by that one
         * attribute on purpose. Without it, every page logs a hydration
         * mismatch; the suppression is scoped to this element only.
         */
        <html lang="en" suppressHydrationWarning>
            <body
                className={`${fredoka.variable} ${dmSans.variable} ${andika.variable} antialiased`}
            >
                {/* The pen's filters. Painted once, used by every drawing. */}
                <InkDefs />
                {/*
                 * No app chrome here. Each surface draws its own top line —
                 * the landing page and the signed-in app are different kinds
                 * of page and a shared header would flatten both.
                 */}
                <Providers>{children}</Providers>
            </body>
        </html>
    );
}

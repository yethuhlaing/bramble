import { InkDefs } from "@bramble/ui/components/sketch/ink-defs";
import type { Metadata } from "next";
import { Andika, Caveat, Fredoka, Nunito, Open_Sans } from "next/font/google";

import "../index.css";
import Providers from "@/components/providers";

/*
 * Five faces, five jobs — see the header of globals.css.
 *   Fredoka    hero titles, the wordmark, badges: personality in small doses
 *   Nunito     every other heading and every button: soft, rounded, polished
 *   Open Sans  everything a parent actually has to read
 *   Andika     the story's own text: letterforms kids are taught to write
 *   Caveat     the pencil in the margin: captions, asides, counts
 */
const fredoka = Fredoka({
    variable: "--font-fredoka",
    subsets: ["latin"],
    display: "swap",
});

const nunito = Nunito({
    variable: "--font-nunito",
    subsets: ["latin"],
    display: "swap",
});

const openSans = Open_Sans({
    variable: "--font-opensans",
    subsets: ["latin"],
    display: "swap",
});

const andika = Andika({
    variable: "--font-andika",
    weight: ["400", "700"],
    subsets: ["latin"],
    display: "swap",
});

const caveat = Caveat({
    variable: "--font-caveat",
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
        /* suppressHydrationWarning: next-themes writes the theme class onto
           <html> before React hydrates, so the server's markup is expected
           to differ by exactly that attribute. */
        <html lang="en" suppressHydrationWarning>
            <body
                className={`${fredoka.variable} ${nunito.variable} ${openSans.variable} ${andika.variable} ${caveat.variable} antialiased`}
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

import { InkDefs } from "@bramble/ui/components/sketch/ink-defs";
import type { Metadata } from "next";
import { Archivo_Black, Caveat, Inter } from "next/font/google";

import "../index.css";
import Providers from "@/components/providers";

/*
 * Three faces, three jobs — see the header of globals.css.
 *   Archivo Black  the stamped wordmark and every heading
 *   Inter          everything a parent actually has to read
 *   Caveat         the pencil in the margin: captions, asides, counts
 */
const archivo = Archivo_Black({
    variable: "--font-archivo",
    weight: "400",
    subsets: ["latin"],
    display: "swap",
});

const inter = Inter({
    variable: "--font-inter",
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
                className={`${archivo.variable} ${inter.variable} ${caveat.variable} antialiased`}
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

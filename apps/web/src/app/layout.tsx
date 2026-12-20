import type { Metadata } from "next";
import { Geist } from "next/font/google";

import "../index.css";
import Providers from "@/components/providers";

/*
 * One face for the interface. Andika, the story's own face, is loaded in
 * the reader's layout so the marketing and app bundles do not ship it.
 */
const geist = Geist({
    variable: "--font-geist",
    weight: ["300", "400", "500", "600"],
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
        <html lang="en">
            <body className={geist.variable}>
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

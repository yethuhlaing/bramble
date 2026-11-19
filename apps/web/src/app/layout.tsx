import type { Metadata } from "next";
import { Baloo_2, Nunito } from "next/font/google";

import "../index.css";
import Providers from "@/components/providers";

// Design language (W1): Baloo 2 is the rounded display face (headings),
// Nunito the readable body face. globals.css maps them to --font-display
// and --font-sans via these CSS variables.
const baloo = Baloo_2({
    variable: "--font-baloo",
    subsets: ["latin"],
});

const nunito = Nunito({
    variable: "--font-nunito",
    subsets: ["latin"],
});

export const metadata: Metadata = {
    title: "Bramble",
    description: "Bramble",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="en">
            <body
                className={`${baloo.variable} ${nunito.variable} antialiased`}
            >
                {/*
                 * No app chrome here. The Home scene is the navigation (W3),
                 * and the landing page (W2) deliberately links to nothing —
                 * a shared header would contradict both.
                 */}
                <Providers>{children}</Providers>
            </body>
        </html>
    );
}

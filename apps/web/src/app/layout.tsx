import type { Metadata } from "next";
import { Baloo_2, Nunito } from "next/font/google";

import "../index.css";
import Header from "@/components/header";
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
    title: "cartoon",
    description: "cartoon",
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
                <Providers>
                    <div className="grid grid-rows-[auto_1fr] h-svh">
                        <Header />
                        {children}
                    </div>
                </Providers>
            </body>
        </html>
    );
}

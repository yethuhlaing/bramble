"use client";

import { ThemeProvider as NextThemes } from "next-themes";

/**
 * Day is the default page.
 *
 * The brand is bright paper and crayon colour, so light is the brand
 * decision, not a preference we inherit (`enableSystem` stays off). A
 * Guardian who wants the dark room says so with the switch, and
 * `next-themes` remembers it. The class lands on <html> as `dark` or
 * `light`, which is exactly what globals.css keys off.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
    return (
        <NextThemes
            attribute="class"
            defaultTheme="light"
            enableSystem={false}
            disableTransitionOnChange
        >
            {children}
        </NextThemes>
    );
}

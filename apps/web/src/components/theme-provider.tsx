"use client";

import { ThemeProvider as NextThemes } from "next-themes";

/**
 * Night is the default page of the notebook.
 *
 * `enableSystem` is off on purpose: dark is a brand decision here, not a
 * preference we inherit. A Guardian who wants the light page says so with the
 * switch, and `next-themes` remembers it. The class lands on <html> as
 * `dark` or `light`, which is exactly what globals.css keys off.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
    return (
        <NextThemes
            attribute="class"
            defaultTheme="dark"
            enableSystem={false}
            disableTransitionOnChange
        >
            {children}
        </NextThemes>
    );
}

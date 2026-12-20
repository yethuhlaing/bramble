"use client";

import { Dot } from "@bramble/ui/components/tag";
import { Loader2Icon } from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

/* A toast is a small card: paper, hairline, a dot for the tone. */
const Toaster = ({ ...props }: ToasterProps) => {
    return (
        <Sonner
            theme="light"
            className="toaster group"
            icons={{
                success: <Dot tone="sage" className="size-2" />,
                info: <Dot tone="ink" className="size-2" />,
                warning: <Dot tone="warn" className="size-2" />,
                error: <Dot tone="danger" className="size-2" />,
                loading: <Loader2Icon className="size-4 animate-spin" />,
            }}
            style={
                {
                    "--normal-bg": "var(--paper)",
                    "--normal-text": "var(--ink)",
                    "--normal-border": "var(--hairline)",
                    "--border-radius": "1rem",
                } as React.CSSProperties
            }
            toastOptions={{
                classNames: {
                    toast: "text-[14px] shadow-[0_12px_40px_-20px_oklch(0.17_0.005_100/0.3)]",
                },
            }}
            {...props}
        />
    );
};

export { Toaster };

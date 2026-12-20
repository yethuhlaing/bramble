import { BrambleMark } from "@bramble/ui/components/brand/logo";
import { Card } from "@bramble/ui/components/card";

/**
 * The frame around `/login`, `/register`, `/success` and `/unsubscribe`:
 * the mark, a title, a line under it, the form on one card, and the one
 * link that belongs under it.
 *
 * The mark rather than the wordmark: a parent typing a password wants to
 * know what they are signing into, and the title says it.
 */
export default function AuthShell({
    title,
    subtitle,
    children,
    footer,
}: {
    title: string;
    subtitle?: React.ReactNode;
    children?: React.ReactNode;
    footer?: React.ReactNode;
}) {
    return (
        <main className="flex min-h-svh flex-col items-center justify-center bg-canvas px-5 py-12">
            <div className="w-full max-w-sm">
                <div className="flex flex-col items-center text-center">
                    <BrambleMark className="size-7 text-ink" />
                    <h1 className="mt-6 text-[32px] leading-[38px] tracking-[-0.025em]">
                        {title}
                    </h1>
                    {subtitle ? (
                        <p className="mt-2 text-ink-2">{subtitle}</p>
                    ) : null}
                </div>

                {children ? <Card className="mt-7">{children}</Card> : null}

                {footer ? (
                    <div className="type-small mt-5 text-center text-ink-3">
                        {footer}
                    </div>
                ) : null}
            </div>
        </main>
    );
}

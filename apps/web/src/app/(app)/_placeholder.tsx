import Link from "next/link";

/**
 * A screen the Home already points at, but whose ticket has not landed yet.
 * It exists so `typedRoutes` can check the Home's links today; W4–W7 each
 * replace their own route file with the real screen.
 */
export default function Placeholder({
    title,
    ticket,
    detail,
}: {
    title: string;
    ticket: string;
    detail?: string;
}) {
    return (
        <main className="mx-auto flex min-h-svh max-w-xl flex-col justify-center gap-4 px-6 py-16">
            <h1 className="text-3xl">{title}</h1>
            <p className="text-muted-foreground">
                Coming in {ticket}.{detail ? ` ${detail}` : ""}
            </p>
            <Link
                href="/home"
                className="font-display text-lg text-primary underline underline-offset-4"
            >
                Back to the Home
            </Link>
        </main>
    );
}

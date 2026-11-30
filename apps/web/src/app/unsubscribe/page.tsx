import UnsubscribeForm from "@/components/account/unsubscribe-form";

export const metadata = {
    title: "Stop these emails",
};

/**
 * The human end of an unsubscribe link.
 *
 * Deliberately outside both route groups, so it has no session gate: someone
 * following a link from their inbox months later is probably not signed in,
 * and "sign in to stop the emails" is the thing that makes people press the
 * spam button instead.
 *
 * It asks before it acts, because a mail client that prefetches links would
 * otherwise unsubscribe a Guardian who never clicked anything. The machine
 * path that genuinely is one click — RFC 8058's `List-Unsubscribe-Post` — is
 * `/api/unsubscribe`, and it is POST for the same reason.
 */
export default async function UnsubscribePage({
    searchParams,
}: {
    searchParams: Promise<{ token?: string }>;
}) {
    const { token } = await searchParams;

    return (
        <main className="mx-auto flex min-h-svh w-full max-w-md flex-col justify-center px-6 py-16">
            <p className="text-coral font-display text-xl font-bold">Bramble</p>
            <h1 className="mt-6 text-3xl">Stop these emails?</h1>

            {token ? (
                <>
                    <p className="text-muted-foreground mt-3 text-base">
                        We&rsquo;ll stop telling you when a story has finished
                        being drawn. Everything else stays exactly as it is —
                        your account, your children, and every book you have
                        made.
                    </p>
                    <p className="text-muted-foreground mt-3 text-base">
                        You can turn it back on any time in Settings.
                    </p>
                    <div className="mt-8">
                        <UnsubscribeForm token={token} />
                    </div>
                </>
            ) : (
                <p className="text-muted-foreground mt-3 text-base">
                    This link is missing the part that says who it is for, so
                    there is nothing we can turn off from here. Sign in and
                    open Settings instead — the same switch is there.
                </p>
            )}
        </main>
    );
}

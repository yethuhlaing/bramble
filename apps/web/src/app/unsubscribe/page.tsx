import UnsubscribeForm from "@/components/account/unsubscribe-form";
import AuthShell from "@/components/auth-shell";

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

    if (!token) {
        return (
            <AuthShell
                title="Stop these emails?"
                subtitle="This link is missing the part that says who it is for, so there is nothing we can turn off from here. Sign in and open Settings instead — the same switch is there."
            />
        );
    }

    return (
        <AuthShell
            title="Stop these emails?"
            subtitle="We’ll stop telling you when a story has finished being drawn. Everything else stays exactly as it is — your account, your children, and every book you have made."
            footer="You can turn it back on any time in Settings."
        >
            <UnsubscribeForm token={token} />
        </AuthShell>
    );
}

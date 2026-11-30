/**
 * The mail seam.
 *
 * Like every other platform package here, this exports an interface rather
 * than a client, so the API and the job functions take `Email` and the test
 * harness hands them a fake. Nothing downstream imports a vendor.
 */

/** One message, already rendered. Templates produce this; senders take it. */
export type EmailMessage = {
    to: string;
    subject: string;
    /** Always present. A text-only client must get a readable message. */
    text: string;
    html: string;
    /**
     * RFC 8058 one-click unsubscribe. When set, the sender adds both
     * `List-Unsubscribe` and `List-Unsubscribe-Post`, which is what stops a
     * mail client showing its own "this looks like spam" affordance instead
     * of ours — and what keeps us out of a bulk folder.
     *
     * Omitted for transactional mail that has no list to leave.
     */
    unsubscribeUrl?: string;
};

export type SendResult =
    | { sent: true; id: string | null }
    /**
     * A send that did not happen. Never thrown: no email this product sends
     * is worth failing the work that triggered it, and a Guardian who does
     * not get a "your story is ready" message still has the story.
     */
    | { sent: false; reason: string };

export type Email = {
    send(message: EmailMessage): Promise<SendResult>;
    /**
     * Whether a real provider is configured. False means every `send` is a
     * recorded no-op, which is the local-development default — the screen
     * that offers these emails says so rather than promising mail nobody
     * will receive.
     */
    readonly enabled: boolean;
};

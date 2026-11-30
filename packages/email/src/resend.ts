import type { EmailConfig } from "./config";
import { createDisabledEmail } from "./fake";
import type { Email, EmailMessage, SendResult } from "./types";

const ENDPOINT = "https://api.resend.com/emails";

/**
 * The real sender, over Resend's HTTP API.
 *
 * Deliberately `fetch` rather than the SDK: one POST with a JSON body is the
 * whole integration, and a vendor SDK in a package that every job function
 * bundles is weight for nothing.
 *
 * No configuration means no mail (see EmailConfig). A key without a from
 * address is the same half-configured mistake the Google OAuth pair guards
 * against, and is treated the same way — off, not guessed.
 */
export function createEmail(env: EmailConfig): Email {
    if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
        return createDisabledEmail(
            "No mail provider is configured, so nothing was sent.",
        );
    }

    const apiKey = env.RESEND_API_KEY;
    const from = env.EMAIL_FROM;

    return {
        enabled: true,
        async send(message: EmailMessage): Promise<SendResult> {
            try {
                const response = await fetch(ENDPOINT, {
                    method: "POST",
                    headers: {
                        Authorization: `Bearer ${apiKey}`,
                        "Content-Type": "application/json",
                    },
                    body: JSON.stringify({
                        from,
                        to: [message.to],
                        subject: message.subject,
                        text: message.text,
                        html: message.html,
                        ...(message.unsubscribeUrl
                            ? {
                                  headers: {
                                      // RFC 8058: both headers, or a mail
                                      // client ignores the pair.
                                      "List-Unsubscribe": `<${message.unsubscribeUrl}>`,
                                      "List-Unsubscribe-Post":
                                          "List-Unsubscribe=One-Click",
                                  },
                              }
                            : {}),
                    }),
                });

                if (!response.ok) {
                    // The provider's own words go no further than here; the
                    // caller gets something it can log.
                    return {
                        sent: false,
                        reason: `Mail provider refused the message (${response.status}).`,
                    };
                }

                const body = (await response.json().catch(() => null)) as {
                    id?: string;
                } | null;

                return { sent: true, id: body?.id ?? null };
            } catch {
                return {
                    sent: false,
                    reason: "Could not reach the mail provider.",
                };
            }
        },
    };
}

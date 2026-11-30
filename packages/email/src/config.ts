/**
 * What the mail sender needs. Supplied by the application's single
 * composition point, never read from `process.env` here.
 *
 * `RESEND_API_KEY` is optional, and optional means off: with no key the
 * factory returns a sender that records and drops, exactly as a missing
 * Sentry DSN disables that sink. Local development needs no mail account,
 * and no half-configured deployment silently sends from the wrong address.
 */
export type EmailConfig = {
    RESEND_API_KEY?: string | undefined;
    /** `Bramble <hello@example.com>` — display name included. */
    EMAIL_FROM?: string | undefined;
    /** Where links in an email point. The app's own base URL. */
    BETTER_AUTH_URL: string;
};

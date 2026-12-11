import type { EmailMessage } from "./types";

/**
 * The messages this product sends, as plain functions from data to an
 * `EmailMessage`. No React, no MJML, no build step: there are a handful of
 * them and each is a greeting, a sentence or two and a button.
 *
 * Every one carries its unsubscribe link, including the "your story is ready"
 * message. It is arguably transactional — it is the result of something the
 * Guardian asked for — but it is also an email that arrives unprompted
 * minutes later, and anything that arrives unprompted gets a way out of it.
 */

function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

/** Where a one-click unsubscribe for `list` points, for this Guardian. */
export function unsubscribeUrl(
    baseUrl: string,
    token: string,
    list: "story_ready",
): string {
    const url = new URL("/unsubscribe", baseUrl);
    url.searchParams.set("token", token);
    url.searchParams.set("list", list);
    return url.toString();
}

/**
 * The shell every message is poured into: cream paper, cocoa ink, one coral
 * button. Inline styles only — a mail client will not load a stylesheet, and
 * half of them strip `<style>`.
 */
function layout(options: {
    heading: string;
    body: string[];
    action?: { label: string; url: string };
    footer: string;
    unsubscribeUrl: string;
}): string {
    const paragraphs = options.body
        .map(
            (line) =>
                `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#3b2a20;">${line}</p>`,
        )
        .join("");

    const button = options.action
        ? `<p style="margin:28px 0;">
             <a href="${escapeHtml(options.action.url)}"
                style="display:inline-block;background:#e46a39;color:#ffffff;text-decoration:none;padding:14px 26px;border-radius:999px;font-weight:600;font-size:16px;">
               ${escapeHtml(options.action.label)}
             </a>
           </p>`
        : "";

    return `<!doctype html>
<html lang="en"><body style="margin:0;padding:0;background:#f7f2e8;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f2e8;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fffdf8;border-radius:24px;padding:32px;">
        <tr><td>
          <p style="margin:0 0 24px;font-size:20px;font-weight:700;color:#e46a39;">Bramble</p>
          <h1 style="margin:0 0 16px;font-size:26px;line-height:1.25;color:#3b2a20;font-weight:700;">${escapeHtml(options.heading)}</h1>
          ${paragraphs}
          ${button}
          <p style="margin:24px 0 0;font-size:13px;line-height:1.6;color:#7a6457;">${options.footer}</p>
          <p style="margin:16px 0 0;font-size:13px;line-height:1.6;color:#7a6457;">
            <a href="${escapeHtml(options.unsubscribeUrl)}" style="color:#7a6457;">Stop these emails</a>
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
}

/**
 * "Your story is ready."
 *
 * Deliberately says nothing about what is in the story. A Guardian's inbox is
 * read over a shoulder on a train; the fact that they made a book is fine,
 * the fact that it is about a hospital stay is theirs. The child's name is
 * the one personal detail, because without it an account with three children
 * cannot tell which message this is.
 */
export function storyReadyEmail(input: {
    to: string;
    childName: string;
    storyTitle: string | null;
    storyUrl: string;
    unsubscribeUrl: string;
}): EmailMessage {
    const title = input.storyTitle?.trim() || "a new story";
    const subject = `${title} is ready to look over`;

    const text = [
        `${title} — the story you started for ${input.childName} — has finished drawing.`,
        "",
        "Have a look before anyone reads it. Nothing is final until you say so, and you can change any page or send one back to be drawn again.",
        "",
        input.storyUrl,
        "",
        "You are getting this because you asked to be told when a story finishes. Turn it off in Settings:",
        input.unsubscribeUrl,
    ].join("\n");

    return {
        to: input.to,
        subject,
        text,
        html: layout({
            heading: `${title} is ready`,
            body: [
                `The story you started for <strong>${escapeHtml(input.childName)}</strong> has finished drawing.`,
                "Have a look before anyone reads it. Nothing is final until you say so — you can change any page, or send one back to be drawn again.",
            ],
            action: { label: "Look it over", url: input.storyUrl },
            footer: "You are getting this because you asked to be told when a story finishes.",
            unsubscribeUrl: input.unsubscribeUrl,
        }),
        unsubscribeUrl: input.unsubscribeUrl,
    };
}

/**
 * "Your film is ready." Same discretion as the Book's: the child's name and
 * the title, nothing about what it is about. Unlike a Book there is nothing
 * to look over — a Film is made blind (ADR 0013) — so the button plays it.
 */
export function filmReadyEmail(input: {
    to: string;
    childName: string;
    filmTitle: string | null;
    filmUrl: string;
    unsubscribeUrl: string;
}): EmailMessage {
    const title = input.filmTitle?.trim() || "A new film";
    const subject = `${title} is ready to watch`;

    const text = [
        `${title} — the film you made for ${input.childName} — is finished and on the shelf.`,
        "",
        "Watch it together, or download it to send to someone.",
        "",
        input.filmUrl,
        "",
        "You are getting this because you asked to be told when something you made is ready. Turn it off in Settings:",
        input.unsubscribeUrl,
    ].join("\n");

    return {
        to: input.to,
        subject,
        text,
        html: layout({
            heading: `${title} is ready`,
            body: [
                `The film you made for <strong>${escapeHtml(input.childName)}</strong> is finished and on the shelf.`,
                "Watch it together, or download it to send to someone.",
            ],
            action: { label: "Watch it", url: input.filmUrl },
            footer: "You are getting this because you asked to be told when something you made is ready.",
            unsubscribeUrl: input.unsubscribeUrl,
        }),
        unsubscribeUrl: input.unsubscribeUrl,
    };
}

/**
 * "Your film did not come out." A Film fails whole (ADR 0013): nothing
 * half-made is shown and nothing is used up, and trying again starts from
 * the plan the Guardian already confirmed. The reason given is the one the
 * Film's own page shows, already written for a Guardian.
 */
export function filmFailedEmail(input: {
    to: string;
    childName: string;
    filmTitle: string | null;
    reason: string | null;
    /**
     * False when a safety check stopped it: the same plan gets the same
     * answer, so the message promises no second try (as the page offers
     * none) and the button only shows why.
     */
    canRetry: boolean;
    /** The Film's page: its reason, and "Try again" when there is one. */
    retryUrl: string;
    unsubscribeUrl: string;
}): EmailMessage {
    const title = input.filmTitle?.trim() || "The film";
    const subject = `${title} did not come out`;
    const reason =
        input.reason?.trim() || "Something went wrong while making it.";
    const reassurance = input.canRetry
        ? "Nothing was shown to a child and nothing was used up. Trying again starts from the plan you confirmed — no need to tell it twice."
        : "Nothing was shown to a child and nothing was used up.";
    const actionLabel = input.canRetry ? "Try again" : "See why";

    const text = [
        `${title} — the film you started for ${input.childName} — did not come out.`,
        "",
        reason,
        "",
        reassurance,
        "",
        input.retryUrl,
        "",
        "You are getting this because you asked to be told when something you made is ready. Turn it off in Settings:",
        input.unsubscribeUrl,
    ].join("\n");

    return {
        to: input.to,
        subject,
        text,
        html: layout({
            heading: `${title} did not come out`,
            body: [
                `The film you started for <strong>${escapeHtml(input.childName)}</strong> did not come out.`,
                escapeHtml(reason),
                reassurance,
            ],
            action: { label: actionLabel, url: input.retryUrl },
            footer: "You are getting this because you asked to be told when something you made is ready.",
            unsubscribeUrl: input.unsubscribeUrl,
        }),
        unsubscribeUrl: input.unsubscribeUrl,
    };
}

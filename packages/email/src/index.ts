export type { EmailConfig } from "./config";
export { createEmail } from "./resend";
export { createDisabledEmail, createFakeEmail, type FakeEmail } from "./fake";
export type { Email, EmailMessage, SendResult } from "./types";
export {
    filmFailedEmail,
    filmReadyEmail,
    storyReadyEmail,
    unsubscribeUrl,
} from "./templates";

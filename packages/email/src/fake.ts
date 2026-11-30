import type { Email, EmailMessage, SendResult } from "./types";

export type FakeEmail = Email & {
    /** Everything handed to `send`, in order. */
    readonly sent: EmailMessage[];
    /** The last message sent to an address, or undefined. */
    lastTo(address: string): EmailMessage | undefined;
    clear(): void;
};

/**
 * The test double, and the local-development sender.
 *
 * It keeps every message so a test can assert on the subject, the body and
 * the unsubscribe link without a network call or a vendor account. `enabled`
 * is true: a fake that claimed to be disabled would send the screens down a
 * different path than production takes.
 */
export function createFakeEmail(
    options: { onSend?: (message: EmailMessage) => void } = {},
): FakeEmail {
    const sent: EmailMessage[] = [];

    return {
        enabled: true,
        sent,
        async send(message: EmailMessage): Promise<SendResult> {
            sent.push(message);
            options.onSend?.(message);
            return { sent: true, id: `fake-${sent.length}` };
        },
        lastTo(address: string) {
            return [...sent].reverse().find((m) => m.to === address);
        },
        clear() {
            sent.length = 0;
        },
    };
}

/**
 * A sender with nowhere to send. Returned when no provider is configured, so
 * the call sites stay identical and the only difference is that nothing
 * leaves the building.
 */
export function createDisabledEmail(reason: string): Email {
    return {
        enabled: false,
        async send(): Promise<SendResult> {
            return { sent: false, reason };
        },
    };
}

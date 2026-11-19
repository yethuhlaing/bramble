/**
 * Combines the caller's abort signal with a per-attempt timeout.
 *
 * A timeout is a transient failure; `classify` maps the resulting abort onto
 * `"timeout"`, so it is retried rather than surfaced.
 */
export function withTimeout(
    timeoutMs: number,
    signal: AbortSignal | undefined,
): AbortSignal {
    const timeout = AbortSignal.timeout(timeoutMs);
    return signal ? AbortSignal.any([signal, timeout]) : timeout;
}

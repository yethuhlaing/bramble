import type { AppRouter } from "@bramble/api/routers/index";
import type { inferProcedureOutput } from "@trpc/server";

import { SettingsRow } from "@/components/settings/settings-layout";
import { EXPIRY_RULES, PRICE_LIST } from "@/lib/pricing";

/**
 * What a Guardian has in Credits and where it went (SM13): the balance,
 * the soonest expiry, what things cost and how Credits last, and the
 * ledger history in their own terms. Rendered on the server from
 * `account.summary`, so it is what the ledger says at the moment the page
 * is opened.
 */

export type Credits = inferProcedureOutput<
    AppRouter["account"]["summary"]
>["credits"];

/** Day precision in UTC: the server does not know the Guardian's clock. */
const DAY = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
});

const plural = (n: number) => `${n} ${n === 1 ? "Credit" : "Credits"}`;

export function Balance({ credits }: { credits: Credits }) {
    const { balance, soonestExpiry } = credits;
    return (
        <SettingsRow
            label={<span className="type-h3">{plural(balance)}</span>}
            description={
                soonestExpiry
                    ? `${plural(soonestExpiry.credits)} expire on ${DAY.format(soonestExpiry.at)}.`
                    : "None of these expire."
            }
        />
    );
}

export function PriceList() {
    return (
        <SettingsRow label="What things cost">
            <dl className="grid grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 text-[14px]">
                {PRICE_LIST.map((item) => (
                    <div key={item.thing} className="contents">
                        <dt className="text-ink-2">{item.thing}</dt>
                        <dd className="text-right text-ink tabular-nums">
                            {item.credits} Credits
                        </dd>
                    </div>
                ))}
            </dl>
            <ul className="type-small space-y-1 text-ink-3">
                {EXPIRY_RULES.map((rule) => (
                    <li key={rule}>{rule}</li>
                ))}
            </ul>
        </SettingsRow>
    );
}

const KIND: Record<Credits["history"][number]["kind"], string> = {
    granted: "Added",
    spent: "Spent",
    refunded: "Refunded",
    expired: "Expired",
};

export function History({ credits }: { credits: Credits }) {
    return (
        <SettingsRow label="History">
            <ol className="divide-y divide-hairline">
                {credits.history.map((entry) => {
                    const sign = entry.kind === "granted" ||
                        entry.kind === "refunded"
                        ? "+"
                        : "−";
                    return (
                        <li
                            key={entry.id}
                            className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0"
                        >
                            <div className="min-w-0">
                                <p className="text-[14px] text-ink">
                                    {entry.label}
                                </p>
                                <p className="type-small text-ink-3">
                                    {KIND[entry.kind]} · {DAY.format(entry.at)}
                                    {entry.kind === "granted" && entry.expiresAt
                                        ? ` · lasts until ${DAY.format(entry.expiresAt)}`
                                        : ""}
                                </p>
                            </div>
                            <span className="shrink-0 text-[14px] text-ink tabular-nums">
                                {sign}
                                {entry.credits}
                            </span>
                        </li>
                    );
                })}
            </ol>
        </SettingsRow>
    );
}

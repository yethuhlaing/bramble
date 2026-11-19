"use client";

import { useEffect, useRef } from "react";

import { useTRPCClient } from "@/utils/trpc";

/**
 * Counts one re-read when a Book is opened (`library.recordReread`, S13).
 *
 * It fires from the browser, once per mount, rather than from the server
 * render: a dynamic route can be rendered again by a prefetch or a refresh,
 * and the retention number this feeds is only worth anything if a tally means
 * a Child actually opened the Book. The ref guard keeps React's development
 * double-mount from counting twice.
 *
 * Failure is silent on purpose — a Guardian reading a bedtime story should
 * never see a toast about instrumentation.
 */
export default function RecordReread({
    childId,
    bookId,
}: {
    childId: string;
    bookId: string;
}) {
    const trpc = useTRPCClient();
    const counted = useRef(false);

    useEffect(() => {
        if (counted.current) return;
        counted.current = true;
        void trpc.library.recordReread.mutate({ childId, bookId }).catch(() => {
            // Instrumentation, not the story: swallow it.
        });
    }, [trpc, childId, bookId]);

    return null;
}

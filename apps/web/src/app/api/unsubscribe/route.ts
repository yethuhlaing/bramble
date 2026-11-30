import { userPreferences } from "@bramble/db/schema/preferences";
import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";

import { db } from "@/services";

/**
 * One-click unsubscribe (RFC 8058).
 *
 * Mail clients POST here with no cookies, no session and no interaction, so
 * the token in the URL is the whole authorisation — which is exactly what the
 * specification asks for and why the token is a capability that buys nothing
 * except turning these emails off.
 *
 * `POST` only. A `GET` that unsubscribed would fire the moment a mail client
 * prefetched the link, and plenty of them do; the human-facing link goes to
 * `/unsubscribe`, which asks first.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
    const token = request.nextUrl.searchParams.get("token");

    if (!token) {
        return NextResponse.json({ ok: false }, { status: 400 });
    }

    await db
        .update(userPreferences)
        .set({ notifyStoryReady: false })
        .where(eq(userPreferences.unsubscribeToken, token));

    // Deliberately 200 whether or not the token matched. A different answer
    // for a real token than for a made-up one turns this endpoint into a way
    // to test whether a token is live.
    return NextResponse.json({ ok: true });
}

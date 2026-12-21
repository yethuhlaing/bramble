import { PaymentSignatureError } from "@bramble/auth";
import { receivePayment } from "@bramble/api/payments";

import { db, payments } from "../../../../services";

/**
 * Where Polar delivers its events (SM11). Everything it means is decided
 * by `receivePayment`, the same entry point the tests deliver through: a
 * paid order grants Credits, a refund closes what that order granted, and
 * a repeat delivery writes nothing.
 *
 * A delivery that does not verify as Polar's is refused. Every verified
 * one is acknowledged, a rejected one included — it is recorded, and
 * delivering it again would not change the answer.
 */
export async function POST(request: Request): Promise<Response> {
    const body = await request.text();
    const headers = Object.fromEntries(request.headers.entries());
    try {
        const result = await receivePayment({ db, payments }, { body, headers });
        return Response.json(result, { status: 202 });
    } catch (error) {
        if (error instanceof PaymentSignatureError) {
            return new Response("The signature does not verify", {
                status: 403,
            });
        }
        throw error;
    }
}

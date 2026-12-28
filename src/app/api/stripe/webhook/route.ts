import { NextResponse } from "next/server";
import { onlinePaymentsEnabled, readWebhook, recordCheckout } from "@/lib/payments";
import { revalidateBilling } from "@/lib/revalidate";
import { reportFailure } from "@/lib/report-failure";

/**
 * Stripe calls this when a payment completes. The signature is what proves it
 * is Stripe, so nothing in the body is read until that checks out.
 *
 * Any answer other than 2xx makes Stripe try again later, which is what we
 * want when saving fails.
 */
export async function POST(request: Request) {
  if (!onlinePaymentsEnabled()) return new NextResponse("Online payments are off", { status: 404 });

  let event;
  try {
    event = readWebhook(await request.text(), request.headers.get("stripe-signature") ?? "");
  } catch {
    return new NextResponse("Bad signature", { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    try {
      await recordCheckout(event.data.object);
      revalidateBilling();
    } catch (error) {
      reportFailure("Stripe webhook", error);
      return new NextResponse("Could not record the payment", { status: 500 });
    }
  }
  return NextResponse.json({ received: true });
}

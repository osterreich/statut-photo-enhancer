import Stripe from "stripe";

import { logger } from "@/lib/logger";
import {
  markOrderExpired,
  markOrderFailed,
  markOrderPaid,
} from "@/lib/order-repository";
import { getStripeClient } from "@/lib/stripe-client";
import { getStripeConfig } from "@/lib/stripe-config";

function getOrderMetadata(session: Stripe.Checkout.Session): {
  jobId: string;
  orderId: string;
} | null {
  const jobId = session.metadata?.jobId;
  const orderId = session.metadata?.orderId;

  if (!jobId || !orderId) {
    return null;
  }

  return { jobId, orderId };
}

function getPaymentIntentId(
  paymentIntent: string | Stripe.PaymentIntent | null,
): string | undefined {
  return typeof paymentIntent === "string" ? paymentIntent : paymentIntent?.id;
}

async function handlePaidSession(
  session: Stripe.Checkout.Session,
  stripeEventId: string,
): Promise<void> {
  const metadata = getOrderMetadata(session);
  const context = { stripeEventId, stripeSessionId: session.id };

  if (!metadata) {
    logger.error("STRIPE", "Stripe session has no order metadata", context);
    return;
  }

  await markOrderPaid({
    customerEmail: session.customer_details?.email ?? undefined,
    jobId: metadata.jobId,
    orderId: metadata.orderId,
    stripePaymentIntentId: getPaymentIntentId(session.payment_intent),
  });
  logger.info("STRIPE", "Stripe payment confirmed", { ...context, ...metadata });
}

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");

  if (!signature) {
    logger.error("STRIPE", "Stripe webhook signature missing");
    return Response.json(
      { message: "Missing Stripe signature" },
      { status: 400 },
    );
  }

  let event: Stripe.Event;

  try {
    const body = await request.text();
    event = getStripeClient().webhooks.constructEvent(
      body,
      signature,
      getStripeConfig().webhookSecret,
    );
  } catch {
    logger.error("STRIPE", "Stripe webhook signature verification failed");
    return Response.json({ message: "Invalid Stripe webhook" }, { status: 400 });
  }

  const webhook = { stripeEventId: event.id, eventType: event.type };
  logger.info("STRIPE", "Stripe webhook received", webhook);

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;

        if (
          session.payment_status === "paid" ||
          session.payment_status === "no_payment_required"
        ) {
          await handlePaidSession(session, event.id);
        }
        break;
      }
      case "checkout.session.async_payment_succeeded":
        await handlePaidSession(event.data.object as Stripe.Checkout.Session, event.id);
        break;
      case "checkout.session.async_payment_failed": {
        const metadata = getOrderMetadata(
          event.data.object as Stripe.Checkout.Session,
        );

        if (metadata) {
          await markOrderFailed(metadata.jobId, metadata.orderId);
          logger.info("STRIPE", "Stripe payment failed", { ...webhook, ...metadata });
        }
        break;
      }
      case "checkout.session.expired": {
        const metadata = getOrderMetadata(
          event.data.object as Stripe.Checkout.Session,
        );

        if (metadata) {
          await markOrderExpired(metadata.jobId, metadata.orderId);
          logger.info("STRIPE", "Stripe Checkout session expired", { ...webhook, ...metadata });
        }
        break;
      }
      default:
        break;
    }
  } catch (error) {
    logger.error("STRIPE", "Stripe webhook processing failed", { ...webhook, error });
    return Response.json(
      { message: "Webhook processing failed" },
      { status: 500 },
    );
  }

  return Response.json({ received: true });
}

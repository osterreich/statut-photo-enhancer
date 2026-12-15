import Stripe from "stripe";

import { logger } from "@/server/helpers/logger";
import { finishOrder, getOrderForJob } from "@/server/repositories/order";
import { ORDER_STATUSES } from "@/shared/constants/order";
import type { OrderStatus } from "@/shared/types/order";
import { getStripeClient } from "@/server/services/stripe-client";
import { getStripeConfig } from "@/server/config/stripe";

async function updateOrder(session: Stripe.Checkout.Session, status: Exclude<OrderStatus, "pending">) {
  const { jobId, orderId } = session.metadata ?? {};
  if (!jobId || !orderId) {
    logger.error("STRIPE", "Stripe session has no order metadata", { stripeSessionId: session.id });
    return;
  }
  const order = await getOrderForJob(jobId);
  if (order?.orderId === orderId) await finishOrder(order, status, session);
}

export async function handleStripeWebhook(request: Request) {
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
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const session = event.data.object;
        if (session.payment_status === "paid" || session.payment_status === "no_payment_required") {
          await updateOrder(session, ORDER_STATUSES.PAID);
        }
        break;
      }
      case "checkout.session.async_payment_failed":
        await updateOrder(event.data.object, ORDER_STATUSES.FAILED);
        break;
      case "checkout.session.expired":
        await updateOrder(event.data.object, ORDER_STATUSES.EXPIRED);
        break;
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

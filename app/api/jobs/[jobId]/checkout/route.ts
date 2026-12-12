import { randomUUID } from "node:crypto";

import Stripe from "stripe";

import { logger } from "@/lib/logger";
import {
  createOrder,
  getOrderForJob,
  markOrderPaid,
  resetOrderForCheckout,
  setCheckoutSession,
} from "@/lib/order-repository";
import { isFreeBetaEnabled } from "@/lib/feature-flags";
import { getJobForOwner } from "@/lib/job-repository";
import { areJobPhotosComplete } from "@/lib/job-types";
import { ORDER_STATUSES } from "@/lib/order-types";
import { getStripeClient } from "@/lib/stripe-client";
import { getStripeConfig } from "@/lib/stripe-config";
import { getRequestIdentity } from "@/lib/session";

const ORDER_RETENTION_SECONDS = 30 * 24 * 60 * 60;

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const owner = await getRequestIdentity();
  const result = await getJobForOwner(jobId, owner);

  if (!result) {
    return Response.json({ message: "Job not found" }, { status: 404 });
  }

  if (!areJobPhotosComplete(result)) {
    return Response.json(
      { message: "The job is not ready for purchase" },
      { status: 409 },
    );
  }

  let order = await getOrderForJob(jobId);

  if (order?.status === ORDER_STATUSES.PAID) {
    return Response.json({ orderStatus: ORDER_STATUSES.PAID }, { status: 200 });
  }

  if (isFreeBetaEnabled()) {
    if (!order) {
      order = await createOrder({
        amount: 0,
        currency: "usd",
        expiresAt: Math.floor(Date.now() / 1000) + ORDER_RETENTION_SECONDS,
        jobId,
        orderId: randomUUID(),
        ownerId: owner.ownerId,
        ownerType: owner.ownerType,
      });
    }

    await markOrderPaid({ jobId, orderId: order.orderId });

    return Response.json({
      freeBeta: true,
      orderStatus: ORDER_STATUSES.PAID,
    });
  }

  const stripe = getStripeClient();
  const stripeConfig = getStripeConfig();
  const logStripeCheckoutError = (error: unknown): never => {
    const stripeError =
      error instanceof Stripe.errors.StripeError ? error : undefined;
    logger.error("STRIPE", "Stripe Checkout request failed", {
      jobId,
      orderId: order?.orderId,
      errorName: error instanceof Error ? error.constructor.name : undefined,
      stripeRequestId: stripeError?.requestId,
      statusCode: stripeError?.statusCode,
    });
    throw error;
  };

  if (order?.status === ORDER_STATUSES.PENDING && order.checkoutUrl) {
    if (order.stripeCheckoutSessionId) {
      const existingSession = await stripe.checkout.sessions
        .retrieve(order.stripeCheckoutSessionId)
        .catch(logStripeCheckoutError);

      if (existingSession.status === "open") {
        logger.info("STRIPE", "Stripe Checkout session reused", {
          jobId,
          orderId: order.orderId,
          stripeSessionId: existingSession.id,
        });
        return Response.json({
          checkoutUrl: order.checkoutUrl,
          orderId: order.orderId,
          orderStatus: order.status,
        });
      }

      if (existingSession.status === "complete") {
        return Response.json(
          { message: "The payment is being confirmed" },
          { status: 409 },
        );
      }
    }

    await resetOrderForCheckout(
      jobId,
      Math.floor(Date.now() / 1000) + ORDER_RETENTION_SECONDS,
    );
    order = await getOrderForJob(jobId);
  } else if (
    order?.status === ORDER_STATUSES.EXPIRED ||
    order?.status === ORDER_STATUSES.FAILED
  ) {
    await resetOrderForCheckout(
      jobId,
      Math.floor(Date.now() / 1000) + ORDER_RETENTION_SECONDS,
    );
    order = await getOrderForJob(jobId);
  }

  if (!order) {
    const price = await stripe.prices
      .retrieve(stripeConfig.priceId)
      .catch(logStripeCheckoutError);

    if (
      !price.active ||
      price.type !== "one_time" ||
      price.unit_amount === null
    ) {
      return Response.json(
        { message: "The Stripe price is not configured for one-time payment" },
        { status: 500 },
      );
    }

    order = await createOrder({
      amount: price.unit_amount,
      currency: price.currency,
      expiresAt: Math.floor(Date.now() / 1000) + ORDER_RETENTION_SECONDS,
      jobId,
      orderId: randomUUID(),
      ownerId: owner.ownerId,
      ownerType: owner.ownerType,
    });
  }

  const checkoutSession = await stripe.checkout.sessions
    .create({
      allow_promotion_codes: true,
      cancel_url: `${stripeConfig.appUrl}/?payment=cancelled&job_id=${encodeURIComponent(jobId)}`,
      client_reference_id: order.orderId,
      line_items: [{ price: stripeConfig.priceId, quantity: 1 }],
      metadata: {
        jobId,
        orderId: order.orderId,
      },
      mode: "payment",
      success_url: `${stripeConfig.appUrl}/?payment=success&job_id=${encodeURIComponent(jobId)}`,
    })
    .catch(logStripeCheckoutError);
  const checkout = {
    jobId,
    orderId: order.orderId,
    stripeSessionId: checkoutSession.id,
  };

  if (!checkoutSession.url) {
    logger.error("STRIPE", "Stripe Checkout session has no URL", checkout);
    return Response.json(
      { message: "Stripe did not return a checkout URL" },
      { status: 502 },
    );
  }

  await setCheckoutSession(jobId, checkoutSession.id, checkoutSession.url);
  logger.info("STRIPE", "Stripe Checkout session created", checkout);

  return Response.json({
    checkoutUrl: checkoutSession.url,
    orderId: order.orderId,
    orderStatus: ORDER_STATUSES.PENDING,
  });
}

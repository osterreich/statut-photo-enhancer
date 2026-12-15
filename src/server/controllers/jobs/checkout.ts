import { randomUUID } from "node:crypto";
import { after } from "next/server";

import { deleteJobPhotos } from "@/server/services/job-cleanup";
import { getJobForOwner } from "@/server/repositories/job";
import { canDeleteJobPhotos } from "@/server/helpers/job-photos";
import { PHOTO_STATUSES } from "@/shared/constants/job";
import { logger } from "@/server/helpers/logger";
import { createOrder, finishOrder, getFreePhoto, getOrderForJob, restartOrder, saveCheckoutSession } from "@/server/repositories/order";
import { ORDER_STATUSES } from "@/shared/constants/order";
import type { OrderRecord } from "@/shared/types/order";
import { getRequestIdentity } from "@/server/services/session";
import { getPhotoPrice, getStripeClient } from "@/server/services/stripe-client";
import { getStripeConfig } from "@/server/config/stripe";
import { MAX_PHOTOS_PER_JOB } from "@/shared/constants/upload";

const ORDER_RETENTION_SECONDS = 30 * 24 * 60 * 60;
const READY = { orderStatus: ORDER_STATUSES.PAID };

function error(message: string, status = 409) {
  return Response.json({ message }, { status });
}

async function stripeCheckout(order: OrderRecord, productId?: string) {
  const stripe = getStripeClient();
  if (order.stripeCheckoutSessionId) return stripe.checkout.sessions.retrieve(order.stripeCheckoutSessionId);

  const { appUrl, priceId } = getStripeConfig();
  const returnUrl = `${appUrl}/?job_id=${encodeURIComponent(order.jobId)}`;
  const { quantity } = order;
  if (!productId) {
    const { product } = await stripe.prices.retrieve(priceId);
    productId = typeof product === "string" ? product : product.id;
  }
  const session = await stripe.checkout.sessions.create({
    allow_promotion_codes: true,
    cancel_url: `${returnUrl}&payment=cancelled`,
    client_reference_id: order.orderId,
    line_items: [{
      price_data: { product: productId, currency: order.currency, unit_amount: order.amount / quantity },
      quantity,
    }],
    metadata: { jobId: order.jobId, orderId: order.orderId },
    mode: "payment",
    success_url: `${returnUrl}&payment=success`,
  }, { idempotencyKey: order.orderId });
  if (session.status === "open" && session.url) await saveCheckoutSession(order, session.id);
  return session;
}

async function openCheckout(order: OrderRecord, productId?: string) {
  const session = await stripeCheckout(order, productId);
  if (session.status === "complete" && (session.payment_status === "paid" || session.payment_status === "no_payment_required")) {
    await finishOrder(order, ORDER_STATUSES.PAID, session);
    return Response.json(READY);
  }
  if (session.status === "expired") {
    await finishOrder(order, ORDER_STATUSES.EXPIRED, session);
    return error("Sesja płatności wygasła. Spróbuj ponownie.");
  }
  if (session.status === "open" && session.url) return Response.json({ checkoutUrl: session.url });
  return error("Czekamy na potwierdzenie płatności.");
}

export async function checkoutJob(request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await params;
  const owner = await getRequestIdentity();
  const existing = await getOrderForJob(jobId);
  const result = await getJobForOwner(jobId, owner);
  if (!result) return error("Nie znaleziono zadania.", 404);

  const body: { photoIds?: unknown; total?: unknown } | null = await request.json().catch(() => null);
  const { photoIds, total } = body ?? {};
  if (photoIds !== undefined && (!Array.isArray(photoIds) || !photoIds.length || photoIds.length > MAX_PHOTOS_PER_JOB ||
    photoIds.some((id) => typeof id !== "string") || new Set(photoIds).size !== photoIds.length)) {
    return error("Wybierz prawidłowe zdjęcia.", 400);
  }
  const selected = photoIds as string[] | undefined;
  const { photos } = result;
  const ready = photos.filter(({ status, resultKey }) => status === PHOTO_STATUSES.COMPLETED && resultKey);
  if (!canDeleteJobPhotos(photos)) return error("Wybrane zdjęcia nie są gotowe do pobrania.");

  if (existing) {
    const confirmed = ready.map(({ photoId }) => photoId);
    if (selected && (selected.length !== confirmed.length || !selected.every((id) => confirmed.includes(id)))) {
      return error("Wybór zdjęć został już potwierdzony.");
    }
    if (existing.status === ORDER_STATUSES.PAID) return Response.json(READY);
    if (existing.status === ORDER_STATUSES.PENDING) return openCheckout(existing);
    const attemptId = randomUUID();
    if (!await restartOrder(existing, attemptId)) return error("Zamówienie zostało zaktualizowane. Spróbuj ponownie.");
    return openCheckout({ ...existing, orderId: attemptId, status: ORDER_STATUSES.PENDING, stripeCheckoutSessionId: undefined });
  }

  if (!selected?.every((id) => ready.some(({ photoId }) => photoId === id))) {
    return error("Wybierz zdjęcia gotowe do pobrania.", 400);
  }
  const { available: useFreePhoto } = await getFreePhoto(owner);
  const quantity = selected.length - Number(useFreePhoto);
  const price = quantity > 0 ? await getPhotoPrice() : null;
  if (quantity > 0 && !price) return error("Cena jest chwilowo niedostępna. Spróbuj ponownie później.", 503);
  const amount = quantity * (price?.unitAmount ?? 0);
  if (total !== amount) return error("Cena uległa zmianie. Odśwież stronę i sprawdź podsumowanie.");

  const now = new Date();
  const timestamp = now.toISOString();
  const order: OrderRecord = {
    ...owner, jobId, orderId: randomUUID(), quantity,
    amount, currency: "pln", status: amount ? ORDER_STATUSES.PENDING : ORDER_STATUSES.PAID,
    createdAt: timestamp, updatedAt: timestamp, ...(!amount && { paidAt: timestamp }),
    expiresAt: Math.floor(now.getTime() / 1000) + ORDER_RETENTION_SECONDS,
  };
  const discarded = photos.filter(({ photoId }) => !selected.includes(photoId));
  if (!await createOrder(order, discarded.map(({ photoId }) => photoId), useFreePhoto)) {
    return error("Zadanie zostało zaktualizowane. Sprawdź zdjęcia i spróbuj ponownie.");
  }
  if (discarded.length) {
    after(async () => {
      try {
        await deleteJobPhotos(jobId, discarded);
      } catch (error) {
        logger.error("JOB", "Discarded photo cleanup failed", { jobId, error });
      }
    });
  }
  return amount ? openCheckout(order, price?.productId) : Response.json(READY);
}

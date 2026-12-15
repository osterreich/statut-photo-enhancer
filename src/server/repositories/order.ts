import { and, eq, gt, inArray, isNull, or } from "drizzle-orm";
import type Stripe from "stripe";

import { databaseErrorCode, isUuid, ownerFromColumns } from "@/server/db/helpers";
import { getDatabase } from "@/server/db/client";
import { accounts, guestSessions, jobs, orders, photos } from "@/server/db/schema";
import { JOB_OWNER_TYPES, PHOTO_STATUSES } from "@/shared/constants/job";
import type { JobOwner } from "@/shared/types/job";
import { ORDER_STATUSES } from "@/shared/constants/order";
import type { OrderRecord, OrderStatus } from "@/shared/types/order";

export async function getOrderForJob(jobId: string): Promise<OrderRecord | null> {
  if (!isUuid(jobId)) return null;
  const [row] = await getDatabase().select().from(orders)
    .where(and(eq(orders.jobId, jobId), gt(orders.expiresAt, new Date())));
  if (!row) return null;

  return {
    ...ownerFromColumns(row.accountId, row.guestSessionId),
    jobId: row.jobId,
    orderId: row.checkoutAttemptId,
    status: row.status,
    amount: row.amount,
    currency: row.currency,
    quantity: row.quantity,
    stripeCheckoutSessionId: row.stripeCheckoutSessionId ?? undefined,
    stripePaymentIntentId: row.stripePaymentIntentId ?? undefined,
    customerEmail: row.customerEmail ?? undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    paidAt: row.paidAt?.toISOString(),
    expiresAt: Math.floor(row.expiresAt.getTime() / 1000),
  };
}

export async function getFreePhoto(owner: JobOwner) {
  const db = getDatabase();
  if (owner.ownerType === JOB_OWNER_TYPES.USER) {
    const [account] = await db.select({ freePhotoUsed: accounts.freePhotoUsed })
      .from(accounts).where(eq(accounts.id, owner.ownerId));
    return { available: !account?.freePhotoUsed };
  }

  const [session] = await db.select({ freePhotoUsed: guestSessions.freePhotoUsed, accountId: guestSessions.accountId })
    .from(guestSessions).where(eq(guestSessions.id, owner.ownerId));
  return { available: !session?.freePhotoUsed && !session?.accountId };
}

export async function createOrder(order: OrderRecord, discardedIds: string[], useFreePhoto: boolean) {
  const signedIn = order.ownerType === JOB_OWNER_TYPES.USER;
  try {
    return await getDatabase().transaction(async (tx) => {
      // Deletion and checkout both adjudicate on the job row, even before an order exists.
      const [job] = await tx.select({ id: jobs.id }).from(jobs)
        .where(and(eq(jobs.id, order.jobId), isNull(jobs.deletedAt), gt(jobs.expiresAt, new Date())))
        .for("update");
      if (!job) return false;

      if (useFreePhoto) {
        const [claim] = signedIn
          ? await tx.update(accounts).set({ freePhotoUsed: true })
            .where(and(eq(accounts.id, order.ownerId), eq(accounts.freePhotoUsed, false)))
            .returning({ id: accounts.id })
          : await tx.update(guestSessions).set({ freePhotoUsed: true })
            .where(and(eq(guestSessions.id, order.ownerId), isNull(guestSessions.accountId),
              eq(guestSessions.freePhotoUsed, false)))
            .returning({ id: guestSessions.id });
        if (!claim) return false;
      }

      await tx.insert(orders).values({
        jobId: order.jobId,
        checkoutAttemptId: order.orderId,
        accountId: signedIn ? order.ownerId : null,
        guestSessionId: signedIn ? null : order.ownerId,
        status: order.status,
        amount: order.amount,
        currency: order.currency,
        quantity: order.quantity,
        createdAt: new Date(order.createdAt),
        updatedAt: new Date(order.updatedAt),
        paidAt: order.paidAt ? new Date(order.paidAt) : null,
        expiresAt: new Date(order.expiresAt * 1000),
      });

      if (discardedIds.length) {
        await tx.update(photos).set({ status: PHOTO_STATUSES.DISCARDED })
          .where(and(eq(photos.jobId, order.jobId), inArray(photos.id, discardedIds)));
      }
      return true;
    });
  } catch (error) {
    const code = databaseErrorCode(error);
    if (code === "23505" || code === "40001") return false;
    throw error;
  }
}

export async function restartOrder(order: OrderRecord, attemptId: string) {
  try {
    return await getDatabase().transaction(async (tx) => {
      const now = new Date();
      const [job] = await tx.select({ id: jobs.id }).from(jobs)
        .where(and(eq(jobs.id, order.jobId), isNull(jobs.deletedAt), gt(jobs.expiresAt, now)))
        .for("update");
      if (!job) return false;

      const [updated] = await tx.update(orders).set({
        checkoutAttemptId: attemptId,
        status: ORDER_STATUSES.PENDING,
        updatedAt: now,
        stripeCheckoutSessionId: null,
      }).where(and(
        eq(orders.jobId, order.jobId),
        eq(orders.checkoutAttemptId, order.orderId),
        inArray(orders.status, [ORDER_STATUSES.FAILED, ORDER_STATUSES.EXPIRED]),
      )).returning({ jobId: orders.jobId });
      return Boolean(updated);
    });
  } catch (error) {
    if (databaseErrorCode(error) === "40001") return false;
    throw error;
  }
}

export async function saveCheckoutSession(order: OrderRecord, sessionId: string) {
  await getDatabase().update(orders).set({ stripeCheckoutSessionId: sessionId }).where(and(
    eq(orders.jobId, order.jobId),
    eq(orders.checkoutAttemptId, order.orderId),
    eq(orders.status, ORDER_STATUSES.PENDING),
  ));
}

export async function finishOrder(order: OrderRecord, status: Exclude<OrderStatus, "pending">, session: Stripe.Checkout.Session) {
  if (order.status !== ORDER_STATUSES.PENDING) return;

  const time = new Date();
  const paid = status === ORDER_STATUSES.PAID;
  const intent = paid ? session.payment_intent : null;
  await getDatabase().update(orders).set({
    status,
    updatedAt: time,
    stripeCheckoutSessionId: session.id,
    paidAt: paid ? time : undefined,
    stripePaymentIntentId: intent ? (typeof intent === "string" ? intent : intent.id) : undefined,
    customerEmail: paid ? session.customer_details?.email ?? undefined : undefined,
  }).where(and(
    eq(orders.jobId, order.jobId),
    eq(orders.checkoutAttemptId, order.orderId),
    eq(orders.status, ORDER_STATUSES.PENDING),
    or(isNull(orders.stripeCheckoutSessionId), eq(orders.stripeCheckoutSessionId, session.id)),
  ));
}

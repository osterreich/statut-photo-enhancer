import { ConditionalCheckFailedException, TransactionCanceledException } from "@aws-sdk/client-dynamodb";
import { GetCommand, TransactWriteCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";

import type Stripe from "stripe";

import { getDynamoDbConfig } from "@/lib/dynamodb-config";
import { getDynamoDbDocumentClient } from "@/lib/dynamodb-client";
import { accountLinksKey, guestSessionKey, listClaimedGuestSessions } from "@/lib/guest-session-repository";
import { photoKey } from "@/lib/job-repository";
import { JOB_OWNER_TYPES, PHOTO_STATUSES, type JobOwner } from "@/lib/job-types";
import { ORDER_STATUSES, type OrderRecord, type OrderStatus } from "@/lib/order-types";

function orderKey(jobId: string) {
  return { PK: `JOB#${jobId}`, SK: "ORDER" };
}

function freePhotoKey({ ownerId, ownerType }: JobOwner) {
  return { PK: `OWNER#${ownerType}#${ownerId}`, SK: "FREE_PHOTO" };
}

export async function getOrderForJob(jobId: string): Promise<OrderRecord | null> {
  const { Item } = await getDynamoDbDocumentClient().send(new GetCommand({
    TableName: getDynamoDbConfig().tableName,
    Key: orderKey(jobId),
    ConsistentRead: true,
  }));
  return Item?.entityType === "order" && typeof Item.quantity === "number" ? Item as OrderRecord : null;
}

export async function getFreePhoto(owner: JobOwner) {
  const db = getDynamoDbDocumentClient();
  const TableName = getDynamoDbConfig().tableName;
  const signedIn = owner.ownerType === JOB_OWNER_TYPES.USER;
  // Read the revision first so a concurrent sign-in invalidates the reservation.
  const links = signedIn
    ? await db.send(new GetCommand({ TableName, Key: accountLinksKey(owner.ownerId), ConsistentRead: true }))
    : null;
  const sessions = signedIn ? await listClaimedGuestSessions(owner.ownerId) : [];
  const keys = [freePhotoKey(owner), ...sessions.map((ownerId) =>
    freePhotoKey({ ownerId, ownerType: JOB_OWNER_TYPES.SESSION }))];
  const claims = await Promise.all(keys.map((Key) =>
    db.send(new GetCommand({ TableName, Key, ConsistentRead: true }))));
  return { available: claims.every(({ Item }) => !Item), revision: links?.Item?.revision as number | undefined };
}

export async function createOrder(order: OrderRecord, discardedIds: string[], freePhoto?: { revision?: number }) {
  const TableName = getDynamoDbConfig().tableName;
  const Key = orderKey(order.jobId);
  const revision = freePhoto?.revision;
  const identity = order.ownerType === JOB_OWNER_TYPES.USER
    ? { Key: accountLinksKey(order.ownerId), ConditionExpression: revision === undefined ? "attribute_not_exists(revision)" : "revision = :revision",
        ...(revision === undefined ? {} : { ExpressionAttributeValues: { ":revision": revision } }) }
    : { Key: guestSessionKey(order.ownerId), ConditionExpression: "attribute_not_exists(PK)" };

  try {
    await getDynamoDbDocumentClient().send(new TransactWriteCommand({
      TransactItems: [
        { ConditionCheck: {
          TableName, Key: { ...Key, SK: "JOB" },
          ConditionExpression: "attribute_exists(PK) AND attribute_not_exists(deletedAt)",
        } },
        { Put: {
          TableName, Item: { ...order, ...Key, entityType: "order" },
          ConditionExpression: "attribute_not_exists(PK)",
        } },
        ...discardedIds.map((photoId) => ({ Update: {
          TableName, Key: photoKey(order.jobId, photoId),
          UpdateExpression: "SET #status = :discarded",
          ExpressionAttributeNames: { "#status": "status" },
          ExpressionAttributeValues: { ":discarded": PHOTO_STATUSES.DISCARDED },
        } })),
        ...(freePhoto ? [
          { ConditionCheck: { TableName, ...identity } },
          { Put: {
            TableName, ConditionExpression: "attribute_not_exists(PK)",
            Item: freePhotoKey(order),
          } },
        ] : []),
      ],
    }));
    return true;
  } catch (error) {
    if (error instanceof TransactionCanceledException && error.CancellationReasons?.some(({ Code }) =>
      Code === "ConditionalCheckFailed" || Code === "TransactionConflict")) return false;
    throw error;
  }
}

export async function restartOrder(order: OrderRecord, attemptId: string) {
  const TableName = getDynamoDbConfig().tableName;
  const Key = orderKey(order.jobId);
  try {
    await getDynamoDbDocumentClient().send(new TransactWriteCommand({ TransactItems: [
      { ConditionCheck: {
        TableName, Key: { ...Key, SK: "JOB" },
        ConditionExpression: "attribute_exists(PK) AND attribute_not_exists(deletedAt)",
      } },
      { Update: {
        TableName, Key,
        ConditionExpression: "orderId = :previousId AND #status IN (:failed, :expired)",
        UpdateExpression: "SET orderId = :attemptId, #status = :pending, updatedAt = :now REMOVE stripeCheckoutSessionId",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: {
          ":previousId": order.orderId, ":attemptId": attemptId, ":now": new Date().toISOString(),
          ":pending": ORDER_STATUSES.PENDING, ":failed": ORDER_STATUSES.FAILED, ":expired": ORDER_STATUSES.EXPIRED,
        },
      } },
    ] }));
    return true;
  } catch (error) {
    if (error instanceof TransactionCanceledException && error.CancellationReasons?.some(({ Code }) =>
      Code === "ConditionalCheckFailed" || Code === "TransactionConflict")) return false;
    throw error;
  }
}

export async function saveCheckoutSession(order: OrderRecord, sessionId: string) {
  try {
    await getDynamoDbDocumentClient().send(new UpdateCommand({
      TableName: getDynamoDbConfig().tableName,
      Key: orderKey(order.jobId),
      UpdateExpression: "SET stripeCheckoutSessionId = :sessionId",
      ConditionExpression: "orderId = :orderId AND #status = :pending",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: { ":orderId": order.orderId, ":sessionId": sessionId, ":pending": ORDER_STATUSES.PENDING },
    }));
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
  }
}

export async function finishOrder(order: OrderRecord, status: Exclude<OrderStatus, "pending">, session: Stripe.Checkout.Session) {
  if (order.status !== ORDER_STATUSES.PENDING) return;

  const TableName = getDynamoDbConfig().tableName;
  const time = new Date().toISOString();
  const values: Record<string, unknown> = {
    ":orderId": order.orderId, ":pending": ORDER_STATUSES.PENDING, ":status": status, ":now": time, ":sessionId": session.id,
  };
  const assignments = ["#status = :status", "updatedAt = :now", "stripeCheckoutSessionId = :sessionId"];
  const paid = status === ORDER_STATUSES.PAID;
  if (paid) {
    assignments.push("paidAt = :now");
    const intent = session.payment_intent;
    if (intent) {
      assignments.push("stripePaymentIntentId = :intent");
      values[":intent"] = typeof intent === "string" ? intent : intent.id;
    }
    if (session.customer_details?.email) {
      assignments.push("customerEmail = :email");
      values[":email"] = session.customer_details.email;
    }
  }
  try {
    await getDynamoDbDocumentClient().send(new UpdateCommand({
      TableName, Key: orderKey(order.jobId),
      ConditionExpression: "orderId = :orderId AND #status = :pending AND (attribute_not_exists(stripeCheckoutSessionId) OR stripeCheckoutSessionId = :sessionId)",
      UpdateExpression: `SET ${assignments.join(", ")}`,
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: values,
    }));
  } catch (error) {
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
  }
}

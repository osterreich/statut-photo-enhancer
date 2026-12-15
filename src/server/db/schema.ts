import { sql } from "drizzle-orm";
import { boolean, check, index, integer, pgTable, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { PHOTO_STATUSES } from "@/shared/constants/job";
import type { PhotoStatus } from "@/shared/types/job";
import { ORDER_STATUSES } from "@/shared/constants/order";
import type { OrderStatus } from "@/shared/types/order";

const timestamps = { withTimezone: true, mode: "date" } as const;
const photoStatuses = sql.join(Object.values(PHOTO_STATUSES).map((value) => sql.raw(`'${value}'`)), sql`, `);
const orderStatuses = sql.join(Object.values(ORDER_STATUSES).map((value) => sql.raw(`'${value}'`)), sql`, `);

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  freePhotoUsed: boolean("free_photo_used").notNull().default(false),
});

export const guestSessions = pgTable("guest_sessions", {
  id: text("id").primaryKey(),
  accountId: text("account_id").references(() => accounts.id),
  freePhotoUsed: boolean("free_photo_used").notNull().default(false),
}, (table) => [index("guest_sessions_account_idx").on(table.accountId)]);

export const jobs = pgTable("jobs", {
  id: uuid("id").primaryKey(),
  accountId: text("account_id").references(() => accounts.id),
  guestSessionId: text("guest_session_id").references(() => guestSessions.id),
  additionalPrompt: text("additional_prompt"),
  removeConstructionDebris: boolean("remove_construction_debris").notNull().default(false),
  createdAt: timestamp("created_at", timestamps).notNull(),
  updatedAt: timestamp("updated_at", timestamps).notNull(),
  deletedAt: timestamp("deleted_at", timestamps),
  expiresAt: timestamp("expires_at", timestamps).notNull(),
}, (table) => [
  check("jobs_one_owner", sql`(${table.accountId} is null) <> (${table.guestSessionId} is null)`),
  index("jobs_account_created_idx").on(table.accountId, table.createdAt),
  index("jobs_guest_session_created_idx").on(table.guestSessionId, table.createdAt),
  index("jobs_expires_idx").on(table.expiresAt),
]);

export const photos = pgTable("photos", {
  jobId: uuid("job_id").notNull().references(() => jobs.id, { onDelete: "cascade" }),
  id: uuid("id").notNull(),
  status: text("status").$type<PhotoStatus>().notNull(),
  originalKey: text("original_key").notNull(),
  previewKey: text("preview_key"),
  resultKey: text("result_key"),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  responseId: text("response_id"),
  createdAt: timestamp("created_at", timestamps).notNull(),
  updatedAt: timestamp("updated_at", timestamps).notNull(),
}, (table) => [
  primaryKey({ columns: [table.jobId, table.id] }),
  check("photos_status_check", sql`${table.status} in (${photoStatuses})`),
]);

export const orders = pgTable("orders", {
  // Orders must remain available to Stripe after the job expires.
  jobId: uuid("job_id").primaryKey(),
  checkoutAttemptId: uuid("checkout_attempt_id").notNull(),
  accountId: text("account_id").references(() => accounts.id),
  guestSessionId: text("guest_session_id").references(() => guestSessions.id),
  status: text("status").$type<OrderStatus>().notNull(),
  amount: integer("amount").notNull(),
  currency: text("currency").notNull(),
  quantity: integer("quantity").notNull(),
  stripeCheckoutSessionId: text("stripe_checkout_session_id"),
  stripePaymentIntentId: text("stripe_payment_intent_id"),
  customerEmail: text("customer_email"),
  createdAt: timestamp("created_at", timestamps).notNull(),
  updatedAt: timestamp("updated_at", timestamps).notNull(),
  paidAt: timestamp("paid_at", timestamps),
  expiresAt: timestamp("expires_at", timestamps).notNull(),
}, (table) => [
  check("orders_one_owner", sql`(${table.accountId} is null) <> (${table.guestSessionId} is null)`),
  check("orders_status_check", sql`${table.status} in (${orderStatuses})`),
  index("orders_expires_idx").on(table.expiresAt),
]);

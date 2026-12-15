import { and, desc, eq, gt, inArray, ne, or } from "drizzle-orm";

import { databaseErrorCode, isUuid, ownerFromColumns } from "@/server/db/helpers";
import { getDatabase } from "@/server/db/client";
import { accounts, guestSessions, jobs, orders, photos } from "@/server/db/schema";
import { getGuestSessionAccount } from "@/server/repositories/guest-session";
import { JOB_OWNER_TYPES, PHOTO_STATUSES } from "@/shared/constants/job";
import type { JobOwner, JobRecord, JobWithPhotos, PhotoRecord } from "@/shared/types/job";
import { ORDER_STATUSES } from "@/shared/constants/order";

type CreateJobInput = JobOwner & Pick<JobRecord, "jobId" | "additionalPrompt" | "removeConstructionDebris" | "expiresAt">;
type CreatePhotoInput = Pick<PhotoRecord, "jobId" | "photoId" | "originalKey" | "contentType" | "size">;

function toJobRecord(row: typeof jobs.$inferSelect): JobRecord {
  return {
    ...ownerFromColumns(row.accountId, row.guestSessionId),
    jobId: row.id,
    additionalPrompt: row.additionalPrompt ?? undefined,
    removeConstructionDebris: row.removeConstructionDebris || undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt?.toISOString(),
    expiresAt: Math.floor(row.expiresAt.getTime() / 1000),
  };
}

function toPhotoRecord(row: typeof photos.$inferSelect): PhotoRecord {
  return {
    jobId: row.jobId,
    photoId: row.id,
    status: row.status,
    originalKey: row.originalKey,
    previewKey: row.previewKey ?? undefined,
    contentType: row.contentType,
    size: row.size,
    resultKey: row.resultKey ?? undefined,
    responseId: row.responseId ?? undefined,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function createJob(input: CreateJobInput): Promise<JobRecord> {
  const accountId = input.ownerType === JOB_OWNER_TYPES.USER ? input.ownerId : null;
  const guestSessionId = input.ownerType === JOB_OWNER_TYPES.SESSION ? input.ownerId : null;
  const now = new Date();
  const row = await getDatabase().transaction(async (tx) => {
    if (accountId !== null) {
      await tx.insert(accounts).values({ id: accountId }).onConflictDoNothing({ target: accounts.id });
    }
    if (guestSessionId !== null) {
      await tx.insert(guestSessions).values({ id: guestSessionId }).onConflictDoNothing({ target: guestSessions.id });
      const [session] = await tx.select({ accountId: guestSessions.accountId })
        .from(guestSessions).where(eq(guestSessions.id, guestSessionId)).for("update");
      if (session.accountId !== null) throw new Error("Guest session is already linked");
    }
    const [job] = await tx.insert(jobs).values({
      id: input.jobId,
      accountId,
      guestSessionId,
      additionalPrompt: input.additionalPrompt,
      removeConstructionDebris: input.removeConstructionDebris,
      expiresAt: new Date(input.expiresAt * 1000),
      createdAt: now,
      updatedAt: now,
    }).returning();
    return job;
  });
  return toJobRecord(row);
}

export async function createPhoto({ photoId, ...input }: CreatePhotoInput): Promise<PhotoRecord> {
  const now = new Date();
  const [photo] = await getDatabase().insert(photos).values({
    ...input,
    id: photoId,
    status: PHOTO_STATUSES.PENDING_UPLOAD,
    createdAt: now,
    updatedAt: now,
  }).returning();
  return toPhotoRecord(photo);
}

export async function markPhotoDraft(jobId: string, photoId: string) {
  const [photo] = await getDatabase().update(photos)
    .set({ status: PHOTO_STATUSES.DRAFT, updatedAt: new Date() })
    .where(and(eq(photos.jobId, jobId), eq(photos.id, photoId),
      inArray(photos.status, [PHOTO_STATUSES.PENDING_UPLOAD, PHOTO_STATUSES.DRAFT])))
    .returning({ id: photos.id });
  if (!photo) throw new Error("Photo is not awaiting upload");
}

export async function startJob(jobId: string, jobPhotos: PhotoRecord[]) {
  const now = new Date();
  await getDatabase().transaction(async (tx) => {
    const [job] = await tx.update(jobs).set({ updatedAt: now })
      .where(and(eq(jobs.id, jobId), gt(jobs.expiresAt, now)))
      .returning({ id: jobs.id });
    if (!job) throw new Error("Job is unavailable");

    const updated = await tx.update(photos).set({ status: PHOTO_STATUSES.PROCESSING, updatedAt: now })
      .where(and(eq(photos.jobId, jobId), inArray(photos.id, jobPhotos.map((photo) => photo.photoId)),
        eq(photos.status, PHOTO_STATUSES.DRAFT)))
      .returning({ id: photos.id });
    if (updated.length !== jobPhotos.length) throw new Error("Job is not ready to start");
  });
}

export async function savePhotoResponseId(jobId: string, photoId: string, responseId: string) {
  const [photo] = await getDatabase().update(photos).set({ responseId })
    .where(and(eq(photos.jobId, jobId), eq(photos.id, photoId)))
    .returning({ id: photos.id });
  if (!photo) throw new Error("Photo is unavailable");
}

export async function markPhotoSaving(jobId: string, photoId: string) {
  const [photo] = await getDatabase().update(photos).set({ status: PHOTO_STATUSES.SAVING, updatedAt: new Date() })
    .where(and(eq(photos.jobId, jobId), eq(photos.id, photoId), eq(photos.status, PHOTO_STATUSES.PROCESSING)))
    .returning({ id: photos.id });
  return Boolean(photo);
}

export async function markPhotoCompleted(jobId: string, photoId: string, previewKey: string, resultKey: string) {
  const [photo] = await getDatabase().update(photos)
    .set({ status: PHOTO_STATUSES.COMPLETED, previewKey, resultKey, updatedAt: new Date() })
    .where(and(eq(photos.jobId, jobId), eq(photos.id, photoId), eq(photos.status, PHOTO_STATUSES.SAVING)))
    .returning({ id: photos.id });
  if (!photo) throw new Error("Photo is not being saved");
}

export async function getJob(jobId: string, { includeDiscarded = false } = {}): Promise<JobWithPhotos | null> {
  if (!isUuid(jobId)) return null;
  return getDatabase().transaction(async (tx) => {
    const [job] = await tx.select().from(jobs)
      .where(and(eq(jobs.id, jobId), gt(jobs.expiresAt, new Date())));
    if (!job) return null;

    const records = await tx.select().from(photos)
      .where(and(eq(photos.jobId, jobId), includeDiscarded ? undefined : ne(photos.status, PHOTO_STATUSES.DISCARDED)))
      .orderBy(photos.id);
    return { job: toJobRecord(job), photos: records.map(toPhotoRecord) };
  });
}

export async function getJobForOwner(
  jobId: string,
  owner: JobOwner,
  { includeDeleted = false, includeDiscarded = false } = {},
): Promise<JobWithPhotos | null> {
  const result = await getJob(jobId, { includeDiscarded });
  if (!result || (result.job.deletedAt && !includeDeleted)) return null;

  const { ownerId, ownerType } = result.job;
  if (ownerId === owner.ownerId && ownerType === owner.ownerType) return result;
  if (
    owner.ownerType === JOB_OWNER_TYPES.USER &&
    ownerType === JOB_OWNER_TYPES.SESSION &&
    (await getGuestSessionAccount(ownerId)) === owner.ownerId
  ) return result;
  return null;
}

export async function markJobDeleted(jobId: string): Promise<boolean> {
  try {
    return await getDatabase().transaction(async (tx) => {
      const now = new Date();
      const [job] = await tx.select({ deletedAt: jobs.deletedAt }).from(jobs)
        .where(and(eq(jobs.id, jobId), gt(jobs.expiresAt, now))).for("update");
      if (!job) return false;

      const [pending] = await tx.select({ jobId: orders.jobId }).from(orders)
        .where(and(eq(orders.jobId, jobId), eq(orders.status, ORDER_STATUSES.PENDING)));
      if (pending) return false;

      if (!job.deletedAt) {
        await tx.update(jobs).set({ deletedAt: now }).where(eq(jobs.id, jobId));
      }
      return true;
    });
  } catch (error) {
    if (databaseErrorCode(error) === "40001") return false;
    throw error;
  }
}

export async function deletePhotoRecords(jobId: string, jobPhotos: PhotoRecord[]) {
  await getDatabase().delete(photos)
    .where(and(eq(photos.jobId, jobId), inArray(photos.id, jobPhotos.map(({ photoId }) => photoId))));
}

export async function listJobsForOwner(owner: JobOwner): Promise<JobRecord[]> {
  const db = getDatabase();
  const owned = owner.ownerType === JOB_OWNER_TYPES.USER
    ? or(eq(jobs.accountId, owner.ownerId), inArray(jobs.guestSessionId,
      db.select({ id: guestSessions.id }).from(guestSessions).where(eq(guestSessions.accountId, owner.ownerId))))
    : eq(jobs.guestSessionId, owner.ownerId);
  const records = await db.select().from(jobs)
    .where(and(owned, gt(jobs.expiresAt, new Date())))
    .orderBy(desc(jobs.createdAt), desc(jobs.id));
  return records.map(toJobRecord);
}

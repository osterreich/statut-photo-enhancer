import {
  ConditionalCheckFailedException,
  TransactionCanceledException,
} from "@aws-sdk/client-dynamodb";
import {
  paginateQuery,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

import { getDynamoDbConfig } from "@/lib/dynamodb-config";
import { getGuestSessionAccount, listClaimedGuestSessions } from "@/lib/guest-session-repository";
import {
  JOB_OWNER_TYPES,
  PHOTO_STATUSES,
  type JobOwner,
  type JobRecord,
  type JobWithPhotos,
  type PhotoRecord,
} from "@/lib/job-types";
import { getDynamoDbDocumentClient } from "@/lib/dynamodb-client";
import { ORDER_STATUSES } from "@/lib/order-types";

const DAILY_PHOTO_LIMIT = 10;

type JobItem = JobRecord & {
  GSI1PK: string;
  GSI1SK: string;
  PK: string;
  SK: "JOB";
  entityType: "job";
};

type PhotoItem = PhotoRecord & {
  PK: string;
  SK: string;
  entityType: "photo";
};

type CreateJobInput = {
  additionalPrompt?: string;
  expiresAt: number;
  jobId: string;
  ownerId: string;
  ownerType: JobOwner["ownerType"];
  removeConstructionDebris?: boolean;
};

type CreatePhotoInput = {
  contentType: string;
  jobId: string;
  originalKey: string;
  photoId: string;
  size: number;
};

function jobKey(jobId: string) {
  return {
    PK: `JOB#${jobId}`,
    SK: "JOB" as const,
  };
}

export function photoKey(jobId: string, photoId: string) {
  return {
    PK: `JOB#${jobId}`,
    SK: `PHOTO#${photoId}`,
  };
}

function ownerIndexKey(owner: JobOwner): string {
  return `OWNER#${owner.ownerType}#${owner.ownerId}`;
}

function now(): string {
  return new Date().toISOString();
}

function getTableName(): string {
  return getDynamoDbConfig().tableName;
}

function isJobItem(item: unknown): item is JobItem {
  return Boolean(item && typeof item === "object" && "jobId" in item);
}

function isPhotoItem(item: unknown): item is PhotoItem {
  return Boolean(item && typeof item === "object" && "photoId" in item);
}

function withoutStorageKeys<T extends object>(
  item: T,
): Omit<T, "PK" | "SK" | "GSI1PK" | "GSI1SK" | "entityType"> {
  return Object.fromEntries(
    Object.entries(item).filter(
      ([key]) =>
        key !== "PK" &&
        key !== "SK" &&
        key !== "GSI1PK" &&
        key !== "GSI1SK" &&
        key !== "entityType",
    ),
  ) as Omit<T, "PK" | "SK" | "GSI1PK" | "GSI1SK" | "entityType">;
}

function toJobRecord(item: JobItem): JobRecord {
  return withoutStorageKeys(item);
}

function toPhotoRecord(item: PhotoItem): PhotoRecord {
  return withoutStorageKeys(item);
}

export async function createJob({
  additionalPrompt,
  expiresAt,
  jobId,
  ownerId,
  ownerType,
  removeConstructionDebris,
}: CreateJobInput): Promise<JobRecord> {
  if (!ownerId.trim()) {
    throw new Error("A job owner is required");
  }

  if (!Object.values(JOB_OWNER_TYPES).includes(ownerType)) {
    throw new Error("Unsupported job owner type");
  }

  const timestamp = now();
  const item: JobItem = {
    ...jobKey(jobId),
    createdAt: timestamp,
    entityType: "job",
    expiresAt,
    GSI1PK: ownerIndexKey({ ownerId, ownerType }),
    GSI1SK: `${timestamp}#${jobId}`,
    ...(additionalPrompt ? { additionalPrompt } : {}),
    ...(removeConstructionDebris ? { removeConstructionDebris: true } : {}),
    jobId,
    ownerId,
    ownerType,
    updatedAt: timestamp,
  };

  await getDynamoDbDocumentClient().send(
    new PutCommand({
      ConditionExpression: "attribute_not_exists(PK)",
      Item: item,
      TableName: getTableName(),
    }),
  );

  return toJobRecord(item);
}

export async function createPhoto({
  contentType,
  jobId,
  originalKey,
  photoId,
  size,
}: CreatePhotoInput): Promise<PhotoRecord> {
  const timestamp = now();
  const item: PhotoItem = {
    ...photoKey(jobId, photoId),
    contentType,
    createdAt: timestamp,
    entityType: "photo",
    jobId,
    originalKey,
    photoId,
    size,
    status: PHOTO_STATUSES.PENDING_UPLOAD,
    updatedAt: timestamp,
  };

  await getDynamoDbDocumentClient().send(
    new PutCommand({
      ConditionExpression: "attribute_not_exists(PK)",
      Item: item,
      TableName: getTableName(),
    }),
  );

  return toPhotoRecord(item);
}

export async function markPhotoDraft(jobId: string, photoId: string) {
  await getDynamoDbDocumentClient().send(
    new UpdateCommand({
      ConditionExpression: "#status IN (:pending, :draft)",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: {
        ":pending": PHOTO_STATUSES.PENDING_UPLOAD,
        ":draft": PHOTO_STATUSES.DRAFT,
        ":now": now(),
      },
      Key: photoKey(jobId, photoId),
      TableName: getTableName(),
      UpdateExpression: "SET #status = :draft, updatedAt = :now",
    }),
  );
}

export function getPhotoQuota(jobs: JobRecord[], timeZone: string | null) {
  let date: Intl.DateTimeFormat;
  try {
    date = new Intl.DateTimeFormat(undefined, { timeZone: timeZone || "UTC" });
  } catch {
    date = new Intl.DateTimeFormat(undefined, { timeZone: "UTC" });
  }
  const today = date.format(Date.now());
  let used = 0;
  for (const { startedAt, photoCount } of jobs) {
    if (startedAt && date.format(Date.parse(startedAt)) === today) {
      used += photoCount ?? 0;
    }
  }

  return {
    limit: DAILY_PHOTO_LIMIT,
    remaining: Math.max(0, DAILY_PHOTO_LIMIT - used),
  };
}

export async function startJob(jobId: string, photos: PhotoRecord[]) {
  const timestamp = now();
  const tableName = getTableName();
  const jobUpdate = {
    Update: {
      ConditionExpression: "attribute_exists(PK)",
      ExpressionAttributeValues: {
        ":count": photos.length,
        ":now": timestamp,
      },
      Key: jobKey(jobId),
      TableName: tableName,
      UpdateExpression: "SET startedAt = :now, photoCount = :count, updatedAt = :now",
    },
  };
  const updates = photos.map(({ photoId }) => ({
    Update: {
      ConditionExpression: "#status = :draft",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: {
        ":draft": PHOTO_STATUSES.DRAFT,
        ":processing": PHOTO_STATUSES.PROCESSING,
        ":now": timestamp,
      },
      Key: photoKey(jobId, photoId),
      TableName: tableName,
      UpdateExpression: "SET #status = :processing, updatedAt = :now",
    },
  }));

  await getDynamoDbDocumentClient().send(
    new TransactWriteCommand({ TransactItems: [jobUpdate, ...updates] }),
  );
}

export async function savePhotoResponseId(
  jobId: string,
  photoId: string,
  responseId: string,
) {
  await getDynamoDbDocumentClient().send(
    new UpdateCommand({
      ConditionExpression: "attribute_exists(PK)",
      ExpressionAttributeValues: { ":responseId": responseId },
      Key: photoKey(jobId, photoId),
      TableName: getTableName(),
      UpdateExpression: "SET responseId = :responseId",
    }),
  );
}

export async function markPhotoSaving(jobId: string, photoId: string) {
  try {
    await getDynamoDbDocumentClient().send(
      new UpdateCommand({
        ConditionExpression: "#status = :processing",
        ExpressionAttributeNames: { "#status": "status" },
        ExpressionAttributeValues: {
          ":processing": PHOTO_STATUSES.PROCESSING,
          ":saving": PHOTO_STATUSES.SAVING,
          ":now": now(),
        },
        Key: photoKey(jobId, photoId),
        TableName: getTableName(),
        UpdateExpression: "SET #status = :saving, updatedAt = :now",
      }),
    );

    return true;
  } catch (error) {
    if (error instanceof ConditionalCheckFailedException) {
      return false;
    }

    throw error;
  }
}

export async function markPhotoCompleted(
  jobId: string,
  photoId: string,
  previewKey: string,
  resultKey: string,
) {
  await getDynamoDbDocumentClient().send(
    new UpdateCommand({
      ConditionExpression: "#status = :saving",
      ExpressionAttributeNames: { "#status": "status" },
      ExpressionAttributeValues: {
        ":saving": PHOTO_STATUSES.SAVING,
        ":completed": PHOTO_STATUSES.COMPLETED,
        ":previewKey": previewKey,
        ":resultKey": resultKey,
        ":now": now(),
      },
      Key: photoKey(jobId, photoId),
      TableName: getTableName(),
      UpdateExpression:
        "SET #status = :completed, previewKey = :previewKey, resultKey = :resultKey, updatedAt = :now",
    }),
  );
}

export async function getJob(jobId: string, { includeDiscarded = false } = {}): Promise<JobWithPhotos | null> {
  const result = await getDynamoDbDocumentClient().send(
    new QueryCommand({
      ConsistentRead: true,
      ExpressionAttributeValues: {
        ":pk": `JOB#${jobId}`,
      },
      KeyConditionExpression: "PK = :pk",
      TableName: getTableName(),
    }),
  );

  const jobItem = result.Items?.find(
    (item): item is JobItem => isJobItem(item) && item.SK === "JOB",
  );

  if (!jobItem) {
    return null;
  }

  const photos = (result.Items ?? [])
    .filter((item): item is PhotoItem => isPhotoItem(item) && item.SK !== "JOB" &&
      (includeDiscarded || item.status !== PHOTO_STATUSES.DISCARDED))
    .map(toPhotoRecord);

  return {
    job: toJobRecord(jobItem),
    photos,
  };
}

export async function getJobForOwner(
  jobId: string,
  owner: JobOwner,
  { includeDeleted = false, includeDiscarded = false } = {},
): Promise<JobWithPhotos | null> {
  const result = await getJob(jobId, { includeDiscarded });
  if (!result || (result.job.deletedAt && !includeDeleted)) return null;

  const { ownerId, ownerType } = result.job;
  if (ownerId === owner.ownerId && ownerType === owner.ownerType) {
    return result;
  }
  if (
    owner.ownerType === JOB_OWNER_TYPES.USER &&
    ownerType === JOB_OWNER_TYPES.SESSION &&
    (await getGuestSessionAccount(ownerId)) === owner.ownerId
  ) {
    return result;
  }
  return null;
}

export async function markJobDeleted(jobId: string): Promise<boolean> {
  const key = jobKey(jobId);
  const tableName = getTableName();
  try {
    await getDynamoDbDocumentClient().send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              ConditionExpression: "attribute_exists(PK)",
              ExpressionAttributeValues: { ":now": now() },
              Key: key,
              TableName: tableName,
              UpdateExpression: "SET deletedAt = if_not_exists(deletedAt, :now)",
            },
          },
          {
            ConditionCheck: {
              ConditionExpression: "attribute_not_exists(PK) OR #status <> :pending",
              ExpressionAttributeNames: { "#status": "status" },
              ExpressionAttributeValues: { ":pending": ORDER_STATUSES.PENDING },
              Key: { ...key, SK: "ORDER" },
              TableName: tableName,
            },
          },
        ],
      }),
    );
    return true;
  } catch (error) {
    if (
      error instanceof TransactionCanceledException &&
      error.CancellationReasons?.[1]?.Code === "ConditionalCheckFailed"
    ) {
      return false;
    }
    throw error;
  }
}

export async function deletePhotoRecords(jobId: string, photos: PhotoRecord[]) {
  const tableName = getTableName();
  await getDynamoDbDocumentClient().send(
    new TransactWriteCommand({
      TransactItems: photos.map(({ photoId }) => ({
        Delete: { Key: photoKey(jobId, photoId), TableName: tableName },
      })),
    }),
  );
}

async function queryJobsForOwner(owner: JobOwner): Promise<JobRecord[]> {
  const pages = paginateQuery(
    { client: getDynamoDbDocumentClient() },
    {
      ExpressionAttributeValues: {
        ":ownerKey": ownerIndexKey(owner),
      },
      IndexName: "OwnerIndex",
      KeyConditionExpression: "GSI1PK = :ownerKey",
      ScanIndexForward: false,
      TableName: getTableName(),
    },
  );

  const jobs: JobRecord[] = [];
  for await (const { Items } of pages) {
    jobs.push(...(Items ?? []).filter(isJobItem).map(toJobRecord));
  }
  return jobs;
}

export async function listJobsForOwner(owner: JobOwner): Promise<JobRecord[]> {
  if (owner.ownerType === JOB_OWNER_TYPES.SESSION) return queryJobsForOwner(owner);

  const claimedSessionIds = await listClaimedGuestSessions(owner.ownerId);
  const jobLists = await Promise.all([
    queryJobsForOwner(owner),
    ...claimedSessionIds.map((ownerId) =>
      queryJobsForOwner({ ownerId, ownerType: JOB_OWNER_TYPES.SESSION }),
    ),
  ]);
  return jobLists.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

import { randomUUID } from "node:crypto";

import { cognito } from "@/lib/cognito";
import { isFreeBetaEnabled } from "@/lib/feature-flags";
import {
  createJob,
  createPhoto,
  getJob,
  getPhotoQuota,
  listJobsForOwner,
} from "@/lib/job-repository";
import { canDeleteJobPhotos, JOB_OWNER_TYPES, PHOTO_STATUSES } from "@/lib/job-types";
import { logger } from "@/lib/logger";
import { getFreePhoto, getOrderForJob } from "@/lib/order-repository";
import { ORDER_STATUSES } from "@/lib/order-types";
import { getRequestIdentity } from "@/lib/session";
import { getUploadConfig } from "@/lib/upload-config";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_PHOTOS_PER_JOB,
  MAX_UPLOAD_SIZE_BYTES,
} from "@/lib/upload-constants";
import {
  createPhotoUploadKey,
  createPresignedUpload,
} from "@/lib/s3-upload-service";

type CreateJobPhotoRequest = {
  contentType?: unknown;
  fileName?: unknown;
  size?: unknown;
};

type CreateJobRequest = {
  additionalPrompt?: unknown;
  photos?: unknown;
  removeConstructionDebris?: unknown;
};

const JOB_RETENTION_SECONDS = 3 * 24 * 60 * 60;
const MAX_ADDITIONAL_PROMPT_LENGTH = 1_000;
const MAX_LISTED_JOBS = 20;

class JobRequestError extends Error {}

export async function GET(request: Request) {
  try {
    const owner = await getRequestIdentity();
    const freeBeta = isFreeBetaEnabled();
    const [jobs, eligibility] = await Promise.all([
      listJobsForOwner(owner),
      freeBeta ? null : getFreePhoto(owner),
    ]);
    const quota = getPhotoQuota(jobs, request.headers.get("X-Time-Zone"));

    const listedJobs = jobs.filter(({ deletedAt }) => !deletedAt).slice(0, MAX_LISTED_JOBS);
    const summaries = await Promise.all(
      listedJobs.map(async (job) => {
        const order = await getOrderForJob(job.jobId);
        const jobWithPhotos = await getJob(job.jobId);
        if (!jobWithPhotos || jobWithPhotos.job.deletedAt) return null;

        const records = jobWithPhotos.photos;
        const totalPhotos = records.length;
        const photos = records
          .filter(
            (photo) => photo.previewKey || photo.status === PHOTO_STATUSES.DRAFT,
          )
          .map((photo) => {
            // Keep this URL stable between polling requests. The route checks
            // ownership and creates the short-lived S3 URL only when the
            // browser actually requests the preview.
            const previewUrl = `/api/jobs/${job.jobId}/photos/${photo.photoId}/preview`;
            const originalUrl = `${previewUrl}?original=1`;

            return {
              photoId: photo.photoId,
              previewUrl: photo.status === PHOTO_STATUSES.DRAFT ? originalUrl : previewUrl,
              originalUrl: photo.status === PHOTO_STATUSES.COMPLETED ? originalUrl : undefined,
            };
          });
        const completedPhotos = records.filter(
          (photo) => photo.status === PHOTO_STATUSES.COMPLETED,
        ).length;
        const failedPhotos = records.filter(
          (photo) => photo.status === PHOTO_STATUSES.FAILED,
        ).length;
        const uploadedPhotos = records.filter(
          (photo) => photo.status !== PHOTO_STATUSES.PENDING_UPLOAD,
        ).length;

        let status = "uploading";
        if (totalPhotos > 0 && completedPhotos === totalPhotos) {
          status = "completed";
        } else if (
          totalPhotos > 0 &&
          completedPhotos + failedPhotos === totalPhotos
        ) {
          status = "partially_failed";
        } else if (records.some((photo) => photo.status === PHOTO_STATUSES.SAVING)) {
          status = "saving";
        } else if (records.some((photo) => photo.status === PHOTO_STATUSES.PROCESSING)) {
          status = "processing";
        } else if (records.some((photo) => photo.status === PHOTO_STATUSES.QUEUED)) {
          status = "queued";
        } else if (
          totalPhotos > 0 &&
          records.every((photo) => photo.status === PHOTO_STATUSES.DRAFT)
        ) {
          status = "draft";
        }

        const checkout = order ? { status: order.status, total: order.amount / 100 } : null;
        return {
          completedPhotos,
          checkout,
          createdAt: job.createdAt,
          failedPhotos,
          jobId: job.jobId,
          canDelete: order?.status !== ORDER_STATUSES.PENDING && canDeleteJobPhotos(records),
          photos,
          status,
          totalPhotos,
          uploadedPhotos,
        };
      }),
    );

    return Response.json({
      jobs: summaries.filter((job) => job !== null),
      freeBeta,
      freeAvailable: eligibility?.available ?? false,
      quota,
      auth: {
        enabled: Boolean(cognito),
        signedIn: owner.ownerType === JOB_OWNER_TYPES.USER,
      },
    });
  } catch (error) {
    logger.error("JOB", "Jobs listing failed", { error });

    return Response.json(
      { message: "The jobs could not be loaded" },
      { status: 500 },
    );
  }
}

function isPhotoRequest(value: unknown): value is CreateJobPhotoRequest {
  return Boolean(value && typeof value === "object");
}

export async function POST(request: Request) {
  try {
    const config = getUploadConfig();
    let payload: CreateJobRequest;

    try {
      payload = (await request.json()) as CreateJobRequest;
    } catch {
      return Response.json({ message: "Invalid JSON body" }, { status: 400 });
    }

    if (
      !payload ||
      typeof payload !== "object" ||
      !Array.isArray(payload.photos) ||
      payload.photos.length === 0
    ) {
      return Response.json(
        { message: "At least one photo is required" },
        { status: 400 },
      );
    }

    if (payload.photos.length > MAX_PHOTOS_PER_JOB) {
      return Response.json(
        {
          message: `A job can contain at most ${MAX_PHOTOS_PER_JOB} photos`,
        },
        { status: 400 },
      );
    }

    const additionalPrompt =
      typeof payload.additionalPrompt === "string"
        ? payload.additionalPrompt.trim()
        : "";
    const removeConstructionDebris =
      payload.removeConstructionDebris === true;

    if (additionalPrompt.length > MAX_ADDITIONAL_PROMPT_LENGTH) {
      return Response.json(
        {
          message: `Additional instructions must be ${MAX_ADDITIONAL_PROMPT_LENGTH} characters or fewer`,
        },
        { status: 400 },
      );
    }

    const photos = payload.photos.map((value, index) => {
      if (!isPhotoRequest(value)) {
        throw new JobRequestError(`Invalid photo at index ${index}`);
      }

      const fileName =
        typeof value.fileName === "string" ? value.fileName.trim() : "";
      const contentType =
        typeof value.contentType === "string"
          ? value.contentType.toLowerCase()
          : "";
      const size = typeof value.size === "number" ? value.size : 0;

      if (!fileName || !ALLOWED_IMAGE_TYPES.includes(contentType)) {
        throw new JobRequestError(
          `Photo ${index + 1} has an unsupported format`,
        );
      }

      if (!Number.isSafeInteger(size) || size <= 0) {
        throw new JobRequestError(`Photo ${index + 1} is empty`);
      }

      if (size > MAX_UPLOAD_SIZE_BYTES) {
        throw new JobRequestError(
          `Photo ${index + 1} must be ${config.maxUploadSizeBytes / 1024 / 1024} MB or smaller`,
        );
      }

      return { contentType, fileName, size };
    });

    const jobId = randomUUID();
    const owner = await getRequestIdentity();

    await createJob({
      additionalPrompt: additionalPrompt || undefined,
      expiresAt: Math.floor(Date.now() / 1000) + JOB_RETENTION_SECONDS,
      jobId,
      ownerId: owner.ownerId,
      ownerType: owner.ownerType,
      removeConstructionDebris,
    });

    const uploads = [];

    for (const photo of photos) {
      const photoId = randomUUID();
      const key = createPhotoUploadKey({
        fileName: photo.fileName,
        jobId,
        photoId,
      });
      const upload = await createPresignedUpload({
        contentType: photo.contentType,
        key,
        size: photo.size,
      });

      await createPhoto({
        contentType: photo.contentType,
        jobId,
        originalKey: key,
        photoId,
        size: photo.size,
      });

      uploads.push({
        contentType: upload.contentType,
        fields: upload.fields,
        fileName: photo.fileName,
        key: upload.key,
        photoId,
        size: upload.size,
        url: upload.url,
      });
    }

    return Response.json(
      {
        jobId,
        uploads,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof JobRequestError) {
      return Response.json({ message: error.message }, { status: 400 });
    }

    logger.error("JOB", "Job creation failed", { error });

    return Response.json(
      { message: "The job could not be created" },
      { status: 500 },
    );
  }
}

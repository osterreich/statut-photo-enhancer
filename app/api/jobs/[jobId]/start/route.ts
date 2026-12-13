import { isAIProcessingEnabled } from "@/lib/feature-flags";
import {
  getJobForOwner,
  getPhotoQuota,
  listJobsForOwner,
  savePhotoResponseId,
  startJob,
} from "@/lib/job-repository";
import { PHOTO_STATUSES } from "@/lib/job-types";
import { logger } from "@/lib/logger";
import {
  getOpenAIErrorContext,
  startOpenAIPhotoEdit,
} from "@/lib/openai-image-service";
import { processOriginalPhoto } from "@/lib/photo-processor";
import { createS3DownloadUrl } from "@/lib/s3-storage-service";
import { getRequestIdentity } from "@/lib/session";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const owner = await getRequestIdentity();
  const result = await getJobForOwner(jobId, owner);

  if (!result) {
    return Response.json({ message: "Job not found" }, { status: 404 });
  }

  const { job, photos } = result;
  if (
    photos.length === 0 ||
    photos.some((photo) => photo.status !== PHOTO_STATUSES.DRAFT)
  ) {
    return Response.json(
      { message: "This job is not ready to start" },
      { status: 409 },
    );
  }

  const jobs = await listJobsForOwner(owner);
  const { remaining } = getPhotoQuota(jobs, request.headers.get("X-Time-Zone"));
  if (photos.length > remaining) {
    return Response.json(
      { message: "This job exceeds your remaining daily photo limit." },
      { status: 429 },
    );
  }
  await startJob(jobId, photos);

  if (isAIProcessingEnabled()) {
    const submissions = await Promise.allSettled(
      photos.map(async (photo) => {
        const { photoId } = photo;
        try {
          const imageUrl = await createS3DownloadUrl(photo.originalKey);
          const responseId = await startOpenAIPhotoEdit(job, photo, imageUrl);
          logger.info("OPENAI", "OpenAI photo edit submitted", { jobId, photoId, responseId });
          await savePhotoResponseId(jobId, photoId, responseId);
        } catch (error) {
          logger.error("OPENAI", "OpenAI photo submission failed", {
            jobId,
            photoId,
            ...getOpenAIErrorContext(error),
          });
          throw error;
        }
      }),
    );
    const failure = submissions.find(
      (submission) => submission.status === "rejected",
    );
    if (failure) {
      throw failure.reason;
    }
  } else {
    const results = await Promise.allSettled(photos.map(processOriginalPhoto));
    const failure = results.find((result) => result.status === "rejected");
    if (failure) {
      throw failure.reason;
    }
  }

  return Response.json({ jobId }, { status: 202 });
}

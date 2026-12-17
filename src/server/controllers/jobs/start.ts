import { t } from "@/shared/i18n";
import { isAIProcessingEnabled } from "@/server/config/feature-flags";
import {
  getJobForOwner,
  savePhotoResponseId,
  startJob,
} from "@/server/repositories/job";
import { PHOTO_STATUSES } from "@/shared/constants/job";
import { logger } from "@/server/helpers/logger";
import {
  getOpenAIErrorContext,
  startOpenAIPhotoEdit,
} from "@/server/services/openai-image";
import { processOriginalPhoto } from "@/server/services/photo-processor";
import { createS3DownloadUrl } from "@/server/services/s3-storage";
import { getRequestIdentity } from "@/server/services/session";

export async function startJobProcessing(
  _request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const owner = await getRequestIdentity();
  const result = await getJobForOwner(jobId, owner);

  if (!result) {
    return Response.json({ message: t("api.jobs.details.notFound") }, { status: 404 });
  }

  const { job, photos } = result;
  if (
    photos.length === 0 ||
    photos.some((photo) => photo.status !== PHOTO_STATUSES.DRAFT)
  ) {
    return Response.json(
      { message: t("api.jobs.start.notReady") },
      { status: 409 },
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

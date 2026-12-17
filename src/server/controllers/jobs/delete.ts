import { t } from "@/shared/i18n";
import { deleteJobPhotos } from "@/server/services/job-cleanup";
import { getJobForOwner, markJobDeleted } from "@/server/repositories/job";
import { canDeleteJobPhotos } from "@/server/helpers/job-photos";
import { logger } from "@/server/helpers/logger";
import { getRequestIdentity } from "@/server/services/session";

export async function deleteJob(
  _request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;

  try {
    const owner = await getRequestIdentity();
    const result = await getJobForOwner(jobId, owner, { includeDeleted: true, includeDiscarded: true });
    if (!result) {
      return Response.json({ message: t("api.jobs.details.notFound") }, { status: 404 });
    }

    const { job, photos } = result;
    if (!job.deletedAt) {
      if (!canDeleteJobPhotos(photos)) {
        return Response.json(
          { message: t("api.jobs.delete.processing") },
          { status: 409 },
        );
      }
      if (!(await markJobDeleted(jobId))) {
        return Response.json(
          { message: t("api.jobs.delete.pendingPayment") },
          { status: 409 },
        );
      }
    }

    await deleteJobPhotos(jobId, photos);
    return new Response(null, { status: 204 });
  } catch (error) {
    logger.error("JOB", "Job deletion failed", { jobId, error });
    return Response.json({ message: t("api.jobs.delete.error") }, { status: 500 });
  }
}

import { deleteJobPhotos } from "@/lib/job-cleanup";
import { getJobForOwner, markJobDeleted } from "@/lib/job-repository";
import { canDeleteJobPhotos } from "@/lib/job-types";
import { logger } from "@/lib/logger";
import { getRequestIdentity } from "@/lib/session";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;

  try {
    const owner = await getRequestIdentity();
    const result = await getJobForOwner(jobId, owner, { includeDeleted: true, includeDiscarded: true });
    if (!result) {
      return Response.json({ message: "Job not found" }, { status: 404 });
    }

    const { job, photos } = result;
    if (!job.deletedAt) {
      if (!canDeleteJobPhotos(photos)) {
        return Response.json(
          { message: "This job can be deleted after processing ends" },
          { status: 409 },
        );
      }
      if (!(await markJobDeleted(jobId))) {
        return Response.json(
          { message: "This job cannot be deleted while payment is pending" },
          { status: 409 },
        );
      }
    }

    await deleteJobPhotos(jobId, photos);
    return new Response(null, { status: 204 });
  } catch (error) {
    logger.error("JOB", "Job deletion failed", { jobId, error });
    return Response.json({ message: "The job could not be deleted" }, { status: 500 });
  }
}

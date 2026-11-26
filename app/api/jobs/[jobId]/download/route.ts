import { getOrderForJob } from "@/lib/order-repository";
import { ORDER_STATUSES } from "@/lib/order-types";
import { getJobForOwner } from "@/lib/job-repository";
import { createS3DownloadUrl } from "@/lib/s3-storage-service";
import { getSessionOwner } from "@/lib/session";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const owner = await getSessionOwner();
  const result = await getJobForOwner(jobId, owner);

  if (!result) {
    return Response.json({ message: "Job not found" }, { status: 404 });
  }

  if (
    result.job.status !== "completed" ||
    result.job.completedPhotos !== result.job.totalPhotos
  ) {
    return Response.json(
      { message: "The job is not ready for download" },
      { status: 409 },
    );
  }

  const order = await getOrderForJob(jobId);

  if (order?.status !== ORDER_STATUSES.PAID) {
    return Response.json(
      { message: "Payment is required before download" },
      { status: 402 },
    );
  }

  const downloads = await Promise.all(
    result.photos
      .filter((photo) => photo.resultKey)
      .map(async (photo, index) => ({
        fileName: `photo-${index + 1}.png`,
        photoId: photo.photoId,
        url: await createS3DownloadUrl(
          photo.resultKey!,
          900,
          `photo-${index + 1}.png`,
        ),
      })),
  );

  return Response.json({ downloads });
}

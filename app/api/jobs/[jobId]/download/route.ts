import { getOrderForJob } from "@/lib/order-repository";
import { ORDER_STATUSES } from "@/lib/order-types";
import { getJobForOwner } from "@/lib/job-repository";
import { areJobPhotosComplete } from "@/lib/job-types";
import { createS3DownloadUrl } from "@/lib/s3-storage-service";
import { getRequestIdentity } from "@/lib/session";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ jobId: string }> },
) {
  const { jobId } = await params;
  const owner = await getRequestIdentity();
  const result = await getJobForOwner(jobId, owner);

  if (!result) {
    return Response.json({ message: "Job not found" }, { status: 404 });
  }

  if (!areJobPhotosComplete(result)) {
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
      .map(async (photo, index) => {
        const key = photo.resultKey!;
        const extension = key.endsWith(".jpg") ? "jpg" : "png";
        const fileName = `photo-${index + 1}.${extension}`;
        return {
          fileName,
          photoId: photo.photoId,
          url: await createS3DownloadUrl(key, 900, fileName),
        };
      }),
  );

  return Response.json({ downloads });
}

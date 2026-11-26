import { getJobForOwner } from "@/lib/job-repository";
import { getSessionOwner } from "@/lib/session";
import { createS3DownloadUrl } from "@/lib/s3-storage-service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ jobId: string; photoId: string }> },
) {
  const { jobId, photoId } = await params;
  const owner = await getSessionOwner();
  const result = await getJobForOwner(jobId, owner);
  const photo = result?.photos.find((item) => item.photoId === photoId);

  if (!photo?.previewKey) {
    return Response.json({ message: "Preview not found" }, { status: 404 });
  }

  const previewUrl = await createS3DownloadUrl(photo.previewKey);

  return new Response(null, {
    headers: {
      // The URL is stable, but the signed S3 URL behind it is short-lived.
      "Cache-Control": "private, max-age=300",
      Location: previewUrl,
    },
    status: 307,
  });
}

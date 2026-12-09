import { getJobForOwner } from "@/lib/job-repository";
import { PHOTO_STATUSES } from "@/lib/job-types";
import { getSessionOwner } from "@/lib/session";
import { createS3DownloadUrl } from "@/lib/s3-storage-service";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ jobId: string; photoId: string }> },
) {
  const { jobId, photoId } = await params;
  const owner = await getSessionOwner();
  const result = await getJobForOwner(jobId, owner);
  const photo = result?.photos.find((item) => item.photoId === photoId);
  const original = new URL(request.url).searchParams.has("original");
  const key = original
    ? photo?.status === PHOTO_STATUSES.DRAFT
      ? photo.originalKey
      : undefined
    : photo?.previewKey;

  if (!key) {
    return Response.json({ message: "Preview not found" }, { status: 404 });
  }

  const previewUrl = await createS3DownloadUrl(key);

  return new Response(null, {
    headers: {
      // The URL is stable, but the signed S3 URL behind it is short-lived.
      "Cache-Control": "private, max-age=300",
      Location: previewUrl,
    },
    status: 307,
  });
}

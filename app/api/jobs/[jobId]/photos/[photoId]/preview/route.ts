import { getJobForOwner } from "@/lib/job-repository";
import { PHOTO_STATUSES } from "@/lib/job-types";
import { getRequestIdentity } from "@/lib/session";
import { createS3DownloadUrl } from "@/lib/s3-storage-service";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ jobId: string; photoId: string }> },
) {
  const { jobId, photoId } = await params;
  const owner = await getRequestIdentity();
  const result = await getJobForOwner(jobId, owner);
  const photo = result?.photos.find((item) => item.photoId === photoId);
  const canViewOriginal =
    photo?.status === PHOTO_STATUSES.DRAFT ||
    (photo?.status === PHOTO_STATUSES.COMPLETED && Boolean(photo.previewKey));
  const original = new URL(request.url).searchParams.has("original");
  const key = original
    ? canViewOriginal && photo?.originalKey
    : photo?.previewKey;

  if (!key) {
    return Response.json({ message: "Preview not found" }, { status: 404 });
  }

  const previewUrl = await createS3DownloadUrl(key);

  return new Response(null, {
    headers: {
      "Cache-Control": "private, no-store",
      Location: previewUrl,
    },
    status: 307,
  });
}

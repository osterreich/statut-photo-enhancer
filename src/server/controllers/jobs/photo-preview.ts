import { t } from "@/shared/i18n";
import { getJobForOwner } from "@/server/repositories/job";
import { PHOTO_STATUSES } from "@/shared/constants/job";
import { getRequestIdentity } from "@/server/services/session";
import { createS3DownloadUrl } from "@/server/services/s3-storage";

export async function getPhotoPreview(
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
    return Response.json({ message: t("api.photos.preview.notFound") }, { status: 404 });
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

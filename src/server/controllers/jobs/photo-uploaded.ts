import { t } from "@/shared/i18n";
import { getJobForOwner, markPhotoDraft } from "@/server/repositories/job";
import { PHOTO_STATUSES } from "@/shared/constants/job";
import { confirmS3Upload } from "@/server/services/s3-storage";
import { getRequestIdentity } from "@/server/services/session";

export async function confirmPhotoUpload(
  _request: Request,
  { params }: { params: Promise<{ jobId: string; photoId: string }> },
) {
  const { jobId, photoId } = await params;
  const owner = await getRequestIdentity();
  const result = await getJobForOwner(jobId, owner);
  const photo = result?.photos.find((item) => item.photoId === photoId);

  if (!photo) {
    return Response.json({ message: t("api.photos.upload.notFound") }, { status: 404 });
  }

  if (photo.status === PHOTO_STATUSES.PENDING_UPLOAD) {
    await confirmS3Upload(photo.originalKey);
    await markPhotoDraft(jobId, photoId);
  }

  return new Response(null, { status: 204 });
}

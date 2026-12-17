import { getRequestTranslator } from "@/server/services/locale";
import { getOrderForJob } from "@/server/repositories/order";
import { ORDER_STATUSES } from "@/shared/constants/order";
import { getJobForOwner } from "@/server/repositories/job";
import { canDeleteJobPhotos } from "@/server/helpers/job-photos";
import { PHOTO_STATUSES } from "@/shared/constants/job";
import { createS3DownloadUrl } from "@/server/services/s3-storage";
import { getRequestIdentity } from "@/server/services/session";

export async function downloadJob(_request: Request, { params }: { params: Promise<{ jobId: string }> }) {
  const t = await getRequestTranslator();
  const { jobId } = await params;
  const owner = await getRequestIdentity();
  // A paid order must be read before the photos it made final.
  const order = await getOrderForJob(jobId);
  const result = await getJobForOwner(jobId, owner);
  if (!result) return Response.json({ message: t("jobs.details.notFound") }, { status: 404 });
  if (!canDeleteJobPhotos(result.photos)) {
    return Response.json({ message: t("gallery.download.notReady") }, { status: 409 });
  }

  if (order?.status !== ORDER_STATUSES.PAID) {
    return Response.json({ message: t("gallery.download.orderRequired") }, { status: 402 });
  }
  const selected = result.photos.filter(({ status, resultKey }) => status === PHOTO_STATUSES.COMPLETED && resultKey);
  if (!selected.length) {
    return Response.json({ message: t("gallery.download.orderPhotosUnavailable") }, { status: 409 });
  }

  const downloads = await Promise.all(selected.map(async (photo) => {
    const key = photo.resultKey!;
    const extension = key.endsWith(".jpg") ? "jpg" : "png";
    const fileName = `photo-${result.photos.indexOf(photo) + 1}.${extension}`;
    return { fileName, photoId: photo.photoId, url: await createS3DownloadUrl(key, 900, fileName) };
  }));
  return Response.json({ downloads });
}

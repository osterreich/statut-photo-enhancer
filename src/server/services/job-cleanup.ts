import { deletePhotoRecords } from "@/server/repositories/job";
import type { PhotoRecord } from "@/shared/types/job";
import { deleteS3Objects } from "@/server/services/s3-storage";

export async function deleteJobPhotos(jobId: string, photos: PhotoRecord[]) {
  if (!photos.length) return;

  const keys = photos
    .flatMap(({ originalKey, previewKey, resultKey }) => [originalKey, previewKey, resultKey])
    .filter((key): key is string => Boolean(key));

  await deleteS3Objects(keys);
  await deletePhotoRecords(jobId, photos);
}

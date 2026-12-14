import { deletePhotoRecords } from "@/lib/job-repository";
import type { PhotoRecord } from "@/lib/job-types";
import { deleteS3Objects } from "@/lib/s3-storage-service";

export async function deleteJobPhotos(jobId: string, photos: PhotoRecord[]) {
  if (!photos.length) return;

  const keys = photos
    .flatMap(({ originalKey, previewKey, resultKey }) => [originalKey, previewKey, resultKey])
    .filter((key): key is string => Boolean(key));

  await deleteS3Objects(keys);
  await deletePhotoRecords(jobId, photos);
}

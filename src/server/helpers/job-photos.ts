import { PHOTO_STATUSES } from "@/shared/constants/job";
import type { JobWithPhotos, PhotoRecord } from "@/shared/types/job";

export function areJobPhotosComplete({ photos }: JobWithPhotos): boolean {
  return (
    photos.length > 0 &&
    photos.every((photo) => photo.status === PHOTO_STATUSES.COMPLETED)
  );
}

export function canDeleteJobPhotos(photos: PhotoRecord[]): boolean {
  return (
    photos.length > 0 &&
    photos.every(
      ({ status }) => status === PHOTO_STATUSES.COMPLETED ||
        status === PHOTO_STATUSES.FAILED || status === PHOTO_STATUSES.DISCARDED,
    )
  );
}

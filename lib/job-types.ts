export const JOB_OWNER_TYPES = {
  SESSION: "session",
  USER: "user",
} as const;

export type JobOwnerType =
  (typeof JOB_OWNER_TYPES)[keyof typeof JOB_OWNER_TYPES];

export type JobOwner = {
  ownerId: string;
  ownerType: JobOwnerType;
};

export const PHOTO_STATUSES = {
  PENDING_UPLOAD: "pending_upload",
  DRAFT: "draft",
  QUEUED: "queued",
  PROCESSING: "processing",
  SAVING: "saving",
  COMPLETED: "completed",
  FAILED: "failed",
  DISCARDED: "discarded",
} as const;

export type PhotoStatus =
  (typeof PHOTO_STATUSES)[keyof typeof PHOTO_STATUSES];

export type JobRecord = {
  jobId: string;
  ownerId: string;
  ownerType: JobOwnerType;
  additionalPrompt?: string;
  removeConstructionDebris?: boolean;
  createdAt: string;
  deletedAt?: string;
  startedAt?: string;
  photoCount?: number;
  updatedAt: string;
  expiresAt: number;
};

export type PhotoRecord = {
  jobId: string;
  photoId: string;
  status: PhotoStatus;
  originalKey: string;
  previewKey?: string;
  contentType: string;
  size: number;
  resultKey?: string;
  responseId?: string;
  createdAt: string;
  updatedAt: string;
};

export type JobWithPhotos = {
  job: JobRecord;
  photos: PhotoRecord[];
};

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

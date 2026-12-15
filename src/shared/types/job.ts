import type { JOB_OWNER_TYPES, PHOTO_STATUSES } from "@/shared/constants/job";

export type JobOwnerType =
  (typeof JOB_OWNER_TYPES)[keyof typeof JOB_OWNER_TYPES];

export type JobOwner = {
  ownerId: string;
  ownerType: JobOwnerType;
};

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

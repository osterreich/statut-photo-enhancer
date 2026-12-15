export const JOB_OWNER_TYPES = {
  SESSION: "session",
  USER: "user",
} as const;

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

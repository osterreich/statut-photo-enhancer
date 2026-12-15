import { JOB_OWNER_TYPES } from "@/shared/constants/job";
import type { JobOwner } from "@/shared/types/job";

export function ownerFromColumns(accountId: string | null, guestSessionId: string | null): JobOwner {
  if (accountId !== null) return { ownerId: accountId, ownerType: JOB_OWNER_TYPES.USER };
  if (guestSessionId !== null) return { ownerId: guestSessionId, ownerType: JOB_OWNER_TYPES.SESSION };
  throw new Error("Database record has no owner");
}

export function isUuid(id: string) {
  return /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id);
}

export function databaseErrorCode(error: unknown): string | undefined {
  if (error instanceof Error && "code" in error && typeof error.code === "string") return error.code;
  if (error instanceof Error && error.cause) return databaseErrorCode(error.cause);
}

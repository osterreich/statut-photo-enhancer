import { createHash, randomBytes } from "node:crypto";

import { cookies } from "next/headers";

import { getAuthenticatedUserId } from "@/server/services/cognito";
import { getGuestSessionAccount } from "@/server/repositories/guest-session";
import { JOB_OWNER_TYPES } from "@/shared/constants/job";
import type { JobOwner } from "@/shared/types/job";

export const PHOTO_SESSION_COOKIE = "photo_session";

const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 365;
const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function hashSessionId(sessionId: string): string {
  return createHash("sha256").update(sessionId).digest("hex");
}

export function getPhotoSessionHash(cookieValue: string | undefined): string | null {
  if (!cookieValue || !SESSION_ID_PATTERN.test(cookieValue)) return null;
  return hashSessionId(cookieValue);
}

export async function getRequestIdentity(): Promise<JobOwner> {
  const userId = await getAuthenticatedUserId();
  if (userId) {
    return { ownerId: userId, ownerType: JOB_OWNER_TYPES.USER };
  }

  const cookieStore = await cookies();
  let guestId = getPhotoSessionHash(cookieStore.get(PHOTO_SESSION_COOKIE)?.value);
  if (!guestId || (await getGuestSessionAccount(guestId))) {
    const sessionId = randomBytes(32).toString("base64url");
    guestId = hashSessionId(sessionId);
    cookieStore.set({
      httpOnly: true,
      maxAge: SESSION_MAX_AGE_SECONDS,
      name: PHOTO_SESSION_COOKIE,
      path: "/",
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      value: sessionId,
    });
  }

  return { ownerId: guestId, ownerType: JOB_OWNER_TYPES.SESSION };
}

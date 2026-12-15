import { eq, isNull, or } from "drizzle-orm";

import { getDatabase } from "@/server/db/client";
import { accounts, guestSessions } from "@/server/db/schema";

export async function claimGuestSession(sessionId: string, userId: string) {
  await getDatabase().transaction(async (tx) => {
    await tx.insert(accounts).values({ id: userId }).onConflictDoNothing({ target: accounts.id });
    const [session] = await tx.insert(guestSessions).values({ id: sessionId, accountId: userId })
      .onConflictDoUpdate({
        target: guestSessions.id,
        set: { accountId: userId },
        setWhere: or(isNull(guestSessions.accountId), eq(guestSessions.accountId, userId)),
      })
      .returning({ freePhotoUsed: guestSessions.freePhotoUsed });
    if (!session) throw new Error("Guest session is already linked to another account");

    if (session.freePhotoUsed) {
      await tx.update(accounts).set({ freePhotoUsed: true }).where(eq(accounts.id, userId));
    }
  });
}

export async function getGuestSessionAccount(sessionId: string): Promise<string | undefined> {
  const [session] = await getDatabase().select({ accountId: guestSessions.accountId })
    .from(guestSessions).where(eq(guestSessions.id, sessionId));
  return session?.accountId ?? undefined;
}

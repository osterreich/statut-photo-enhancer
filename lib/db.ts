import { drizzle } from "@aws/aurora-dsql-drizzle";

import { JOB_OWNER_TYPES, type JobOwner } from "./job-types";

export function createDatabase(user: string) {
  const host = process.env.DSQL_HOST?.trim();
  if (!host) throw new Error("Missing required environment variable: DSQL_HOST");
  return drizzle({ connection: { host, user } });
}

let database: ReturnType<typeof createDatabase> | undefined;

export function getDatabase() {
  if (!database) {
    const user = process.env.DSQL_USER?.trim();
    if (!user || user === "admin") throw new Error("DSQL_USER must be a non-admin database role");
    database = createDatabase(user);
  }
  return database;
}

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

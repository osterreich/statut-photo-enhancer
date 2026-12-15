import { drizzle } from "@aws/aurora-dsql-drizzle";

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

import { migrate } from "@aws/aurora-dsql-drizzle";

import { createDatabase } from "../lib/db";

async function main() {
  const user = process.env.DSQL_MIGRATION_USER?.trim();
  if (!user) throw new Error("Missing required environment variable: DSQL_MIGRATION_USER");
  const db = createDatabase(user);
  try {
    const result = await migrate(db, { migrationsFolder: "./migrations" });
    if (!result.success) {
      const { migrationName, statementIndex, message } = result.error;
      throw new Error(`Migration ${migrationName}, statement ${statementIndex + 1}: ${message}`);
    }
    console.log("Aurora DSQL migrations are up to date.");
  } finally {
    await db.$client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

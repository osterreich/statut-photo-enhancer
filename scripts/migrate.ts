import { migrate } from "@aws/aurora-dsql-drizzle";

import { createDatabase } from "../src/server/db/client";

async function main() {
  const db = createDatabase("admin");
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

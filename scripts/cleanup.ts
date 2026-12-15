import { inArray, lte } from "drizzle-orm";

import { getDatabase } from "../src/server/db/client";
import { jobs, orders } from "../src/server/db/schema";

async function main() {
  const db = getDatabase();
  const cutoff = new Date();
  const batchSize = 100;
  try {
    while (true) {
      const expiredJobs = db.select({ id: jobs.id }).from(jobs)
        .where(lte(jobs.expiresAt, cutoff)).orderBy(jobs.expiresAt).limit(batchSize);
      const expiredOrders = db.select({ id: orders.jobId }).from(orders)
        .where(lte(orders.expiresAt, cutoff)).orderBy(orders.expiresAt).limit(batchSize);

      const deletedJobs = await db.delete(jobs).where(inArray(jobs.id, expiredJobs));
      const deletedOrders = await db.delete(orders).where(inArray(orders.jobId, expiredOrders));
      if (deletedJobs.rowCount !== batchSize && deletedOrders.rowCount !== batchSize) break;
    }
  } finally {
    await db.$client.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

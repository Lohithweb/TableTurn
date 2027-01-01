import { Worker } from "bullmq";
import { MENU_LOAD_QUEUE_NAME, getRedisConnectionOptions } from "./config";
import { createPrismaMenuLoader } from "./loader";
import { processMenuLoadJob } from "./processor";
import type { MenuLoadJobData, MenuLoadReport } from "./types";

export function startMenuLoadWorker() {
  const loader = createPrismaMenuLoader();
  const worker = new Worker<MenuLoadJobData, MenuLoadReport>(
    MENU_LOAD_QUEUE_NAME,
    async (job) => {
      const jobId = String(job.id ?? "unknown");
      return processMenuLoadJob({
        jobId,
        data: job.data,
        loader,
      });
    },
    {
      connection: getRedisConnectionOptions(),
      concurrency: 1,
    },
  );

  worker.on("ready", () => {
    console.log(
      `TableTurn menu-load worker listening on queue '${MENU_LOAD_QUEUE_NAME}'`,
    );
  });

  worker.on("completed", (job) => {
    console.log(`[menu-load:${job.id}] completed`);
  });

  worker.on("failed", (job, err) => {
    console.error(
      `[menu-load:${job?.id ?? "unknown"}] failed: ${err.message}`,
    );
  });

  worker.on("error", (err) => {
    console.error("Menu-load worker error:", err.message);
  });

  const shutdown = async () => {
    await worker.close();
    await loader.disconnect();
  };

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () => {
      void shutdown().finally(() => process.exit(0));
    });
  }

  return { worker, shutdown };
}

if (require.main === module) {
  startMenuLoadWorker();
}

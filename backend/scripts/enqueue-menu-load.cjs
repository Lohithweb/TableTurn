// CLI helper to enqueue a menu-load BullMQ background job onto Redis.
// Usage:
//   node scripts/enqueue-menu-load.cjs fixtures/sample-menu.csv --dry-run
//   node scripts/enqueue-menu-load.cjs dishes.csv --bases bases.csv --wait
const path = require("node:path");
const {
  resolveApprovedMenuFilePath,
  toSafeDisplayPath,
} = require("../dist/menu-load/parser");
const { createMenuLoadQueue } = require("../dist/menu-load/queue");

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const waitForCompletion = args.includes("--wait");

  const basesIdx = args.indexOf("--bases");
  const basesArg = basesIdx >= 0 ? args[basesIdx + 1] : undefined;
  if (basesIdx >= 0 && (!basesArg || basesArg.startsWith("--"))) {
    console.error("Missing file path after --bases.");
    process.exitCode = 1;
    return;
  }

  const fileArg = args.find(
    (a, idx) => !a.startsWith("--") && (basesIdx < 0 || idx !== basesIdx + 1),
  );
  if (!fileArg) {
    console.error(
      "Usage: node scripts/enqueue-menu-load.cjs <menu-file.csv|.json> [--bases <base-preps.csv|.json>] [--dry-run] [--wait]",
    );
    process.exitCode = 1;
    return;
  }

  const resolvedFile = resolveApprovedMenuFilePath(path.resolve(fileArg));
  const resolvedBases = basesArg
    ? resolveApprovedMenuFilePath(path.resolve(basesArg))
    : undefined;
  const filePath = toSafeDisplayPath(resolvedFile);
  const basePrepsFilePath = resolvedBases
    ? toSafeDisplayPath(resolvedBases)
    : undefined;
  const queue = createMenuLoadQueue();

  try {
    const queued = await queue.enqueue({
      filePath,
      ...(basePrepsFilePath ? { basePrepsFilePath } : {}),
      dryRun,
    });
    console.log(JSON.stringify(queued, null, 2));

    if (waitForCompletion) {
      for (let i = 0; i < 60; i += 1) {
        const status = await queue.getJobStatus(queued.jobId);
        if (status && (status.status === "completed" || status.status === "failed")) {
          console.log(JSON.stringify(status, null, 2));
          if (status.status === "failed") {
            process.exitCode = 1;
          }
          return;
        }
        await sleep(500);
      }
      console.error(`Timed out waiting for job ${queued.jobId}. Ensure worker is running.`);
      process.exitCode = 1;
    }
  } finally {
    await queue.close();
  }
}

main().catch((err) => {
  console.error("Failed to enqueue menu load job:", err.message);
  process.exitCode = 1;
});

import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import {
  DEFAULT_COMPANY_ID,
  DEFAULT_MENU_LOAD_PORT,
  MENU_LOAD_QUEUE_NAME,
} from "./config";
import { resolveMenuFilePath } from "./parser";
import { createMenuLoadQueue, type MenuLoadQueueClient } from "./queue";

class Problem extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export function createMenuLoadApp(queue: MenuLoadQueueClient) {
  const app = express();
  app.disable("x-powered-by");

  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  app.use(cors({ origin: true }), express.json({ limit: "32kb" }));

  app.get("/health", async (_req, res) => {
    await queue.ping();
    res.json({
      status: "ok",
      queue: MENU_LOAD_QUEUE_NAME,
      redis: "ok",
    });
  });

  const handleEnqueue: express.RequestHandler = async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Problem(400, "INVALID_REQUEST", "Expected a JSON object.");
    }
    const {
      filePath,
      basePrepsFilePath,
      companyId,
      dryRun = false,
    } = body as Record<string, unknown>;
    if (typeof filePath !== "string" || filePath.trim().length === 0) {
      throw new Problem(400, "INVALID_REQUEST", "Provide a non-empty filePath string.");
    }
    if (
      basePrepsFilePath !== undefined &&
      (typeof basePrepsFilePath !== "string" || basePrepsFilePath.trim().length === 0)
    ) {
      throw new Problem(
        400,
        "INVALID_REQUEST",
        "basePrepsFilePath must be a non-empty string.",
      );
    }
    if (
      companyId !== undefined &&
      (typeof companyId !== "string" || companyId.trim().length === 0)
    ) {
      throw new Problem(400, "INVALID_REQUEST", "companyId must be a non-empty string.");
    }
    if (typeof dryRun !== "boolean") {
      throw new Problem(400, "INVALID_REQUEST", "dryRun must be a boolean.");
    }

    const resolvedPath = resolveMenuFilePath(filePath);
    const resolvedBasesPath =
      typeof basePrepsFilePath === "string"
        ? resolveMenuFilePath(basePrepsFilePath)
        : undefined;
    const queued = await queue.enqueue({
      filePath: resolvedPath,
      ...(resolvedBasesPath ? { basePrepsFilePath: resolvedBasesPath } : {}),
      companyId: (companyId as string | undefined)?.trim() || DEFAULT_COMPANY_ID,
      dryRun,
    });

    const locationPrefix = req.path.startsWith("/api/v1/imports/menu")
      ? "/api/v1/imports/menu"
      : "/api/menu-loads";
    res
      .status(202)
      .location(`${locationPrefix}/${queued.jobId}`)
      .json(queued);
  };

  const handleGetStatus: express.RequestHandler = async (req, res) => {
    const jobId = String(req.params.jobId).trim();
    const status = await queue.getJobStatus(jobId);
    if (!status) {
      throw new Problem(404, "JOB_NOT_FOUND", `Menu load job '${jobId}' not found.`);
    }
    res.json(status);
  };

  // Existing route + BRD Annexure A.3 fixed address
  app.post("/api/menu-loads", handleEnqueue);
  app.get("/api/menu-loads/:jobId", handleGetStatus);
  app.post("/api/v1/imports/menu", handleEnqueue);
  app.get("/api/v1/imports/menu/:jobId", handleGetStatus);

  app.use((_req, _res, next) =>
    next(new Problem(404, "NOT_FOUND", "Unknown route.")),
  );

  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof Problem) {
      res.status(err.status).json({ code: err.code, message: err.message });
      return;
    }
    if (err.status === 400 || err.status === 413 || err.status === 415) {
      res.status(err.status).json({
        code: "INVALID_BODY",
        message: "Check JSON format, encoding and request size.",
      });
      return;
    }
    console.error("Menu-load request failed:", err.message || err.code || err.name);
    res.status(500).json({
      code: "INTERNAL_ERROR",
      message: "Could not complete the request. Check Redis and API logs.",
    });
  };
  app.use(errors);

  return app;
}

if (require.main === module) {
  const queue = createMenuLoadQueue();
  const app = createMenuLoadApp(queue);
  const port = DEFAULT_MENU_LOAD_PORT;
  const host = process.env.HOST || "127.0.0.1";

  const server = app.listen(port, host, (err) => {
    if (err) {
      const code = (err as NodeJS.ErrnoException).code;
      console.error(
        code === "EADDRINUSE"
          ? `Port ${port} is already in use. Stop the existing process or set MENU_LOAD_PORT.`
          : `Failed to listen on port ${port}: ${err.message}`,
      );
      void queue.close().finally(() => process.exit(1));
      return;
    }
    console.log(`TableTurn menu-load API ready on port ${port}`);
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () =>
      server.close(() => {
        void queue.close();
      }),
    );
  }
}

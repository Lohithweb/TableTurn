import { timingSafeEqual } from "node:crypto";
import express, { type ErrorRequestHandler, type Request } from "express";
import cors from "cors";
import {
  DEFAULT_COMPANY_ID,
  DEFAULT_MENU_LOAD_PORT,
  MENU_LOAD_QUEUE_NAME,
  getAllowedOrigins,
  getApprovedImportDir,
} from "./config";
import {
  ImportPathError,
  resolveApprovedMenuFilePath,
  toSafeDisplayPath,
} from "./parser";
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

export interface MenuLoadAuthContext {
  companyId: string;
  role: string;
}

export interface CreateMenuLoadAppOptions {
  approvedRoot?: string;
  allowedOrigins?: Set<string>;
  authenticate?: (req: Request) => MenuLoadAuthContext | null;
}

declare global {
  namespace Express {
    interface Request {
      menuLoadAuth?: MenuLoadAuthContext;
    }
  }
}

function tokenMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf-8");
  const b = Buffer.from(expected, "utf-8");
  return a.length === b.length && timingSafeEqual(a, b);
}

function defaultAuthenticate(req: Request): MenuLoadAuthContext | null {
  const expectedToken = process.env.MENU_IMPORT_API_TOKEN?.trim();
  if (!expectedToken) {
    throw new Problem(
      503,
      "AUTH_NOT_CONFIGURED",
      "Menu import authentication is not configured (set MENU_IMPORT_API_TOKEN).",
    );
  }
  const header = req.get("authorization") || "";
  if (!header.startsWith("Bearer ")) {
    return null;
  }
  const provided = header.slice("Bearer ".length).trim();
  if (!provided || !tokenMatches(provided, expectedToken)) {
    return null;
  }
  return {
    companyId: DEFAULT_COMPANY_ID,
    role: process.env.MENU_IMPORT_TOKEN_ROLE?.trim() || "ADMINISTRATOR",
  };
}

export function createMenuLoadApp(
  queue: MenuLoadQueueClient,
  options: CreateMenuLoadAppOptions = {},
) {
  const app = express();
  const approvedRoot = options.approvedRoot || getApprovedImportDir();
  const allowedOrigins = options.allowedOrigins || getAllowedOrigins();
  const authenticate = options.authenticate || defaultAuthenticate;

  app.disable("x-powered-by");

  app.use((req, res, next) => {
    const origin = req.get("origin");
    if (origin && !allowedOrigins.has(origin)) {
      return next(new Problem(403, "ORIGIN", "Origin not allowed."));
    }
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

  const requireAdmin: express.RequestHandler = (req, _res, next) => {
    const auth = authenticate(req);
    if (!auth) {
      return next(new Problem(401, "UNAUTHORIZED", "Valid authentication is required."));
    }
    if (auth.role.toUpperCase() !== "ADMINISTRATOR") {
      return next(
        new Problem(403, "FORBIDDEN", "Only ADMINISTRATOR may manage menu imports."),
      );
    }
    req.menuLoadAuth = auth;
    next();
  };

  const handleEnqueue: express.RequestHandler = async (req, res) => {
    const auth = req.menuLoadAuth!;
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
    if (companyId !== undefined && companyId.trim() !== auth.companyId) {
      // BRD Annexure A.2: requests targeting another company return "not found".
      throw new Problem(404, "COMPANY_NOT_FOUND", "Company not found.");
    }
    if (typeof dryRun !== "boolean") {
      throw new Problem(400, "INVALID_REQUEST", "dryRun must be a boolean.");
    }

    const resolvedPath = resolveApprovedMenuFilePath(filePath, approvedRoot);
    const resolvedBasesPath =
      typeof basePrepsFilePath === "string"
        ? resolveApprovedMenuFilePath(basePrepsFilePath, approvedRoot)
        : undefined;
    const safeFilePath = toSafeDisplayPath(resolvedPath, approvedRoot);
    const safeBasesPath = resolvedBasesPath
      ? toSafeDisplayPath(resolvedBasesPath, approvedRoot)
      : undefined;

    const queued = await queue.enqueue({
      filePath: safeFilePath,
      ...(safeBasesPath ? { basePrepsFilePath: safeBasesPath } : {}),
      companyId: auth.companyId,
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
    const auth = req.menuLoadAuth!;
    const jobId = String(req.params.jobId).trim();
    const status = await queue.getJobStatus(jobId);
    if (!status || status.companyId !== auth.companyId) {
      throw new Problem(404, "JOB_NOT_FOUND", `Menu load job '${jobId}' not found.`);
    }
    res.json(status);
  };

  // Existing route + BRD Annexure A.3 fixed address (both protected by requireAdmin)
  app.post("/api/menu-loads", requireAdmin, handleEnqueue);
  app.get("/api/menu-loads/:jobId", requireAdmin, handleGetStatus);
  app.post("/api/v1/imports/menu", requireAdmin, handleEnqueue);
  app.get("/api/v1/imports/menu/:jobId", requireAdmin, handleGetStatus);

  app.use((_req, _res, next) =>
    next(new Problem(404, "NOT_FOUND", "Unknown route.")),
  );

  const errors: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof Problem) {
      res.status(err.status).json({ code: err.code, message: err.message });
      return;
    }
    if (err instanceof ImportPathError) {
      res.status(400).json({ code: "INVALID_FILE_PATH", message: err.message });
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

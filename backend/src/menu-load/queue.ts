import { Queue, type JobsOptions } from "bullmq";
import {
  DEFAULT_COMPANY_ID,
  MENU_LOAD_JOB_NAME,
  MENU_LOAD_QUEUE_NAME,
  getRedisConnectionOptions,
} from "./config";
import type {
  MenuLoadJobData,
  MenuLoadJobStatusResponse,
  MenuLoadReport,
} from "./types";

export interface MenuLoadQueueClient {
  enqueue(data: MenuLoadJobData, options?: JobsOptions): Promise<{
    jobId: string;
    queue: string;
    status: "queued";
    companyId: string;
    dryRun: boolean;
    filePath: string;
    basePrepsFilePath?: string;
  }>;
  getJobStatus(jobId: string): Promise<MenuLoadJobStatusResponse | null>;
  ping(): Promise<string>;
  close(): Promise<void>;
}

export function createMenuLoadQueue(
  queueName: string = MENU_LOAD_QUEUE_NAME,
): MenuLoadQueueClient {
  const queue = new Queue<MenuLoadJobData, MenuLoadReport>(queueName, {
    connection: getRedisConnectionOptions(),
    defaultJobOptions: {
      attempts: 1,
      removeOnComplete: false,
      removeOnFail: false,
    },
  });

  return {
    async enqueue(data: MenuLoadJobData, options?: JobsOptions) {
      const payload: MenuLoadJobData = {
        filePath: data.filePath,
        ...(data.basePrepsFilePath ? { basePrepsFilePath: data.basePrepsFilePath } : {}),
        companyId: data.companyId || DEFAULT_COMPANY_ID,
        dryRun: Boolean(data.dryRun),
      };
      const job = await queue.add(MENU_LOAD_JOB_NAME, payload, options);
      if (!job.id) {
        throw new Error("BullMQ did not return a job ID.");
      }
      return {
        jobId: String(job.id),
        queue: queueName,
        status: "queued" as const,
        companyId: payload.companyId || DEFAULT_COMPANY_ID,
        dryRun: Boolean(payload.dryRun),
        filePath: payload.filePath,
        ...(payload.basePrepsFilePath
          ? { basePrepsFilePath: payload.basePrepsFilePath }
          : {}),
      };
    },

    async getJobStatus(jobId: string): Promise<MenuLoadJobStatusResponse | null> {
      const job = await queue.getJob(jobId);
      if (!job) {
        return null;
      }
      const state = await job.getState();
      return {
        jobId: String(job.id),
        queue: queueName,
        status: state,
        companyId: job.data.companyId || DEFAULT_COMPANY_ID,
        dryRun: Boolean(job.data.dryRun),
        filePath: job.data.filePath,
        ...(job.data.basePrepsFilePath
          ? { basePrepsFilePath: job.data.basePrepsFilePath }
          : {}),
        createdAt: job.timestamp ? new Date(job.timestamp).toISOString() : null,
        finishedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : null,
        ...(job.failedReason ? { failedReason: job.failedReason } : {}),
        ...(state === "completed" && job.returnvalue
          ? { report: job.returnvalue }
          : {}),
      };
    },

    async ping(): Promise<string> {
      await queue.waitUntilReady();
      await queue.getJobCounts("wait");
      return "PONG";
    },

    async close(): Promise<void> {
      await queue.close();
    },
  };
}

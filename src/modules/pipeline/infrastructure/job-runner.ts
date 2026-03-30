import { logger } from "@/src/lib/logger";
import { processDocumentPipeline } from "@/src/modules/pipeline/application/process-document";

const activeJobs = new Map<string, Promise<void>>();

export function startProcessingJob(documentId: string, pipelineRunId: string): void {
  const key = `${documentId}:${pipelineRunId}`;
  if (activeJobs.has(key)) {
    return;
  }

  const job = processDocumentPipeline(documentId, pipelineRunId)
    .catch((error) => {
      logger.error("Background processing job failed", {
        documentId,
        pipelineRunId,
        error: error instanceof Error ? error.message : "unknown_error",
      });
    })
    .finally(() => {
      activeJobs.delete(key);
    });

  activeJobs.set(key, job);
}

export function isProcessingJobRunning(documentId: string, pipelineRunId: string): boolean {
  return activeJobs.has(`${documentId}:${pipelineRunId}`);
}

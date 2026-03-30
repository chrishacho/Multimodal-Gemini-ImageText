import { AppError } from "@/src/lib/errors";
import { createPipelineRun } from "@/src/modules/pipeline/infrastructure/pipeline-tracker";
import { startProcessingJob } from "@/src/modules/pipeline/infrastructure/job-runner";
import { requireDocumentByPublicId } from "@/src/modules/document/application/document-queries";
import { prisma } from "@/src/server/prisma";

export async function startDocumentProcessing(publicId: string): Promise<{
  documentId: string;
  pipelineRunId: string;
  status: string;
}> {
  const document = await requireDocumentByPublicId(publicId);
  const latestRun = await prisma.pipelineRun.findFirst({
    where: { documentId: document.id },
    orderBy: { createdAt: "desc" },
  });

  if (latestRun?.status === "RUNNING") {
    throw new AppError("CONFLICT", "Document is already being processed", 409);
  }

  const run = await createPipelineRun(document.id);
  startProcessingJob(document.id, run.id);

  return {
    documentId: document.publicId,
    pipelineRunId: run.id,
    status: run.status,
  };
}

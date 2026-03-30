import { AppError } from "@/src/lib/errors";
import { DocumentRepository } from "@/src/modules/document/infrastructure/document-repository";
import { prisma } from "@/src/server/prisma";

export async function requireDocumentByPublicId(publicId: string) {
  const repository = new DocumentRepository();
  const document = await repository.findByPublicId(publicId);
  if (!document) {
    throw new AppError("NOT_FOUND", `Document "${publicId}" not found`, 404);
  }
  return document;
}

export async function getDocumentStatus(publicId: string) {
  const document = await requireDocumentByPublicId(publicId);
  const latestRun = await prisma.pipelineRun.findFirst({
    where: { documentId: document.id },
    include: { steps: { orderBy: { createdAt: "asc" } } },
    orderBy: { createdAt: "desc" },
  });

  return {
    documentId: document.publicId,
    originalName: document.originalName,
    status: document.status,
    pageCount: document.pageCount,
    chunkCount: document.chunkCount,
    latestRun: latestRun
      ? {
          runId: latestRun.id,
          status: latestRun.status,
          startedAt: latestRun.startedAt?.toISOString() ?? null,
          finishedAt: latestRun.finishedAt?.toISOString() ?? null,
          durationMs: latestRun.durationMs ?? null,
          errorCode: latestRun.errorCode,
          errorMessage: latestRun.errorMessage,
          steps: latestRun.steps.map((step) => ({
            phase: step.phase,
            status: step.status,
            startedAt: step.startedAt?.toISOString() ?? null,
            finishedAt: step.finishedAt?.toISOString() ?? null,
            durationMs: step.durationMs ?? null,
            metadata: step.metadata,
            errorMessage: step.errorMessage,
          })),
        }
      : null,
  };
}

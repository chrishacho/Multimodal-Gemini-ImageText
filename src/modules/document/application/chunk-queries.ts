import { prisma } from "@/src/server/prisma";
import { requireDocumentByPublicId } from "@/src/modules/document/application/document-queries";

export async function listDocumentChunks(
  publicId: string,
  input: { page?: number; limit: number; cursor?: string },
) {
  const document = await requireDocumentByPublicId(publicId);
  const pageFilter =
    input.page !== undefined
      ? {
          OR: [{ pageStart: input.page }, { pageEnd: input.page }],
        }
      : undefined;

  const chunks = await prisma.chunk.findMany({
    where: { documentId: document.id, ...(pageFilter ?? {}) },
    include: {
      embedding: true,
      visualLinks: {
        include: { visualAsset: true },
      },
    },
    orderBy: [{ order: "asc" }],
    take: input.limit,
    ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
  });

  return {
    documentId: document.publicId,
    chunks: chunks.map((chunk) => ({
      id: chunk.id,
      order: chunk.order,
      text: chunk.textContent,
      pageStart: chunk.pageStart,
      pageEnd: chunk.pageEnd,
      section: chunk.sectionTitle,
      tokenCount: chunk.tokenCount,
      embeddingStatus: chunk.embeddingStatus,
      embedding: chunk.embedding
        ? {
            id: chunk.embedding.id,
            model: chunk.embedding.model,
            dimension: chunk.embedding.dimension,
            version: chunk.embedding.version,
            createdAt: chunk.embedding.createdAt.toISOString(),
          }
        : null,
      relatedImages: chunk.visualLinks.map((link) => ({
        imageId: link.visualAsset.id,
        page: link.visualAsset.pageNumber,
        path: link.visualAsset.storagePath,
        type: link.visualAsset.type,
        score: link.score,
        reason: link.reason,
      })),
      metadata: chunk.positionHint,
    })),
    nextCursor: chunks.length === input.limit ? chunks[chunks.length - 1].id : null,
  };
}

export async function getDocumentDebug(publicId: string) {
  const document = await requireDocumentByPublicId(publicId);
  const [latestRun, pages, chunkSample, lastQuestion] = await Promise.all([
    prisma.pipelineRun.findFirst({
      where: { documentId: document.id },
      include: { steps: { orderBy: { createdAt: "asc" } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.page.findMany({
      where: { documentId: document.id },
      orderBy: { pageNumber: "asc" },
    }),
    prisma.chunk.findMany({
      where: { documentId: document.id },
      include: {
        embedding: true,
        visualLinks: {
          include: { visualAsset: true },
        },
      },
      orderBy: { order: "asc" },
      take: 20,
    }),
    prisma.question.findFirst({
      where: { documentId: document.id },
      include: {
        retrievalHits: {
          include: { chunk: true },
          orderBy: { rank: "asc" },
        },
        groundedAnswer: {
          include: { evidences: { include: { chunk: true, visualAsset: true } } },
        },
      },
      orderBy: { askedAt: "desc" },
    }),
  ]);

  return {
    document: {
      id: document.publicId,
      status: document.status,
      originalName: document.originalName,
      pageCount: document.pageCount,
      chunkCount: document.chunkCount,
      createdAt: document.createdAt.toISOString(),
      updatedAt: document.updatedAt.toISOString(),
    },
    pipelineRun: latestRun
      ? {
          id: latestRun.id,
          status: latestRun.status,
          startedAt: latestRun.startedAt?.toISOString() ?? null,
          finishedAt: latestRun.finishedAt?.toISOString() ?? null,
          durationMs: latestRun.durationMs,
          errorCode: latestRun.errorCode,
          errorMessage: latestRun.errorMessage,
          steps: latestRun.steps.map((step) => ({
            phase: step.phase,
            status: step.status,
            startedAt: step.startedAt?.toISOString() ?? null,
            finishedAt: step.finishedAt?.toISOString() ?? null,
            durationMs: step.durationMs,
            metadata: step.metadata,
            errorMessage: step.errorMessage,
          })),
        }
      : null,
    pages: pages.map((page) => ({
      pageNumber: page.pageNumber,
      charCount: page.charCount,
      tokenEstimate: page.tokenEstimate,
      metadata: page.metadata,
    })),
    chunkSample: chunkSample.map((chunk) => ({
      id: chunk.id,
      order: chunk.order,
      pageStart: chunk.pageStart,
      pageEnd: chunk.pageEnd,
      section: chunk.sectionTitle,
      tokenCount: chunk.tokenCount,
      embeddingStatus: chunk.embeddingStatus,
      embeddingModel: chunk.embedding?.model ?? null,
      embeddingDimension: chunk.embedding?.dimension ?? null,
      visualLinks: chunk.visualLinks.map((link) => ({
        visualAssetId: link.visualAssetId,
        page: link.visualAsset.pageNumber,
        reason: link.reason,
        score: link.score,
      })),
    })),
    lastQuestion: lastQuestion
      ? {
          id: lastQuestion.id,
          questionText: lastQuestion.questionText,
          askedAt: lastQuestion.askedAt.toISOString(),
          topK: lastQuestion.topK,
          minScore: lastQuestion.minScore,
          retrievalHits: lastQuestion.retrievalHits.map((hit) => ({
            rank: hit.rank,
            chunkId: hit.chunkId,
            vectorScore: hit.vectorScore,
            lexicalScore: hit.lexicalScore,
            finalScore: hit.finalScore,
            chunkPreview: hit.chunk.textContent.slice(0, 220),
          })),
          groundedAnswer: lastQuestion.groundedAnswer
            ? {
                answerText: lastQuestion.groundedAnswer.answerText,
                confidence: lastQuestion.groundedAnswer.confidence,
                notFoundInDocument: lastQuestion.groundedAnswer.notFoundInDocument,
                model: lastQuestion.groundedAnswer.model,
                promptVersion: lastQuestion.groundedAnswer.promptVersion,
                rawJson: lastQuestion.groundedAnswer.rawJson,
                evidence: lastQuestion.groundedAnswer.evidences.map((e) => ({
                  chunkId: e.chunkId,
                  page: e.page,
                  quote: e.quote,
                  score: e.score,
                  visualAssetId: e.visualAssetId,
                  imagePath: e.visualAsset?.storagePath ?? null,
                })),
              }
            : null,
        }
      : null,
  };
}

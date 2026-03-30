import path from "node:path";
import { AppError, ensureError } from "@/src/lib/errors";
import { logger } from "@/src/lib/logger";
import { embeddingConfig, buildEmbeddingVersionTag } from "@/src/config/embedding";
import { ChunkerService } from "@/src/modules/pipeline/infrastructure/chunker";
import { replaceParsedDocumentContent, saveChunksWithVisualLinks } from "@/src/modules/pipeline/infrastructure/document-persistence";
import { PdfParserService } from "@/src/modules/pipeline/infrastructure/pdf-parser";
import {
  completePipelineRun,
  completePipelineStep,
  failPipelineStep,
  startPipelineStep,
} from "@/src/modules/pipeline/infrastructure/pipeline-tracker";
import { embedAndIndexDocumentChunks } from "@/src/modules/pipeline/application/embed-and-index";
import { prisma } from "@/src/server/prisma";

export async function processDocumentPipeline(documentId: string, pipelineRunId: string): Promise<void> {
  const parser = new PdfParserService();
  const chunker = new ChunkerService();

  try {
    await prisma.document.update({
      where: { id: documentId },
      data: { status: "PROCESSING" },
    });

    await startPipelineStep(pipelineRunId, "PARSE");
    const document = await prisma.document.findUnique({
      where: { id: documentId },
    });
    if (!document) {
      throw new AppError("NOT_FOUND", `Document ${documentId} not found during processing`, 404);
    }
    const filePath = path.resolve(/* turbopackIgnore: true */ process.cwd(), document.storagePath);
    const parsed = await parser.parseFile(filePath);
    await replaceParsedDocumentContent(documentId, parsed.pages);
    await completePipelineStep(pipelineRunId, "PARSE", {
      pageCount: parsed.pageCount,
      nonEmptyPages: parsed.pages.filter((page) => page.charCount > 0).length,
      visualReferences: parsed.pages.reduce((acc, page) => acc + page.visualAssets.length, 0),
    });

    await startPipelineStep(pipelineRunId, "CHUNK");
    const chunks = chunker.createChunks(parsed.pages);
    await saveChunksWithVisualLinks(documentId, chunks);
    await completePipelineStep(pipelineRunId, "CHUNK", {
      chunkCount: chunks.length,
      avgChunkTokens:
        chunks.length > 0
          ? Math.round(chunks.reduce((sum, chunk) => sum + chunk.tokenCount, 0) / chunks.length)
          : 0,
    });

    await startPipelineStep(pipelineRunId, "EMBED");
    const embeddingSummary = await embedAndIndexDocumentChunks(documentId);
    await completePipelineStep(pipelineRunId, "EMBED", {
      embeddedChunks: embeddingSummary.embeddedChunks,
      embeddedVisualAssets: embeddingSummary.embeddedVisualAssets,
      model: embeddingConfig.model,
      outputDimensionality: embeddingConfig.outputDimensionality,
      embeddingVersion: buildEmbeddingVersionTag(),
    });

    await startPipelineStep(pipelineRunId, "INDEX");
    await completePipelineStep(pipelineRunId, "INDEX", {
      sqliteVecIndexed: embeddingSummary.indexedWithSqliteVec,
      fallbackIndexed: embeddingSummary.fallbackIndexed,
    });

    await startPipelineStep(pipelineRunId, "READY");
    await prisma.document.update({
      where: { id: documentId },
      data: { status: "READY" },
    });
    await completePipelineStep(pipelineRunId, "READY", {
      status: "ready_for_qa",
    });

    await completePipelineRun(pipelineRunId, "COMPLETED");

    logger.info("Document processing completed", {
      documentId,
      pipelineRunId,
      chunks: embeddingSummary.embeddedChunks,
    });
  } catch (error) {
    const normalized = ensureError(error);
    logger.error("Document processing failed", {
      documentId,
      pipelineRunId,
      error: normalized.message,
    });

    const run = await prisma.pipelineRun.findUnique({
      where: { id: pipelineRunId },
      include: { steps: true },
    });
    if (run) {
      const running = run.steps.find((step) => step.status === "RUNNING");
      if (running) {
        await failPipelineStep(pipelineRunId, running.phase, normalized.message);
      }
    }

    await prisma.document.update({
      where: { id: documentId },
      data: { status: "FAILED" },
    });
    await completePipelineRun(pipelineRunId, "FAILED", {
      code: "PROCESSING_ERROR",
      message: normalized.message,
    });
  }
}

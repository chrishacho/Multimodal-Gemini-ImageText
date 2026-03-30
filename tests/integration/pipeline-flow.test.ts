import { beforeEach, describe, expect, it } from "vitest";
import { buildEmbeddingVersionTag, embeddingConfig } from "@/src/config/embedding";
import { UploadDocumentUseCase } from "@/src/modules/document/application/upload-document";
import { startDocumentProcessing } from "@/src/modules/pipeline/application/start-processing";
import { askDocumentQuestion } from "@/src/modules/qa/application/ask-document";
import { prisma } from "@/src/server/prisma";
import { resetDatabase } from "@/tests/helpers/db";
import { createSamplePdf } from "@/tests/fixtures/create-sample-pdf";

async function waitForPipeline(documentDbId: string, timeoutMs = 30000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const run = await prisma.pipelineRun.findFirst({
      where: { documentId: documentDbId },
      orderBy: { createdAt: "desc" },
    });
    if (run?.status === "COMPLETED") {
      return;
    }
    if (run?.status === "FAILED") {
      throw new Error(`Pipeline failed: ${run.errorMessage ?? "unknown error"}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error("Timed out waiting for pipeline completion");
}

describe("Main pipeline integration", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("runs upload -> process -> ask and persists evidence", async () => {
    const bytes = await createSamplePdf();
    const blob = new Blob([Buffer.from(bytes)]);
    const file = new File([blob], "integration-sample.pdf", {
      type: "application/pdf",
    });

    const upload = new UploadDocumentUseCase();
    const uploaded = await upload.execute({ file });
    expect(uploaded.documentId).toBeTruthy();

    const start = await startDocumentProcessing(uploaded.documentId);
    expect(start.pipelineRunId).toBeTruthy();

    const document = await prisma.document.findUniqueOrThrow({
      where: { publicId: uploaded.documentId },
    });
    await waitForPipeline(document.id);

    const readyDocument = await prisma.document.findUniqueOrThrow({
      where: { id: document.id },
    });
    expect(readyDocument.status).toBe("READY");
    expect(readyDocument.pageCount).toBeGreaterThan(0);
    expect(readyDocument.chunkCount).toBeGreaterThan(0);

    const storedEmbedding = await prisma.chunkEmbedding.findFirst({
      where: { chunk: { documentId: document.id } },
      orderBy: { createdAt: "desc" },
    });
    expect(storedEmbedding).not.toBeNull();
    expect(storedEmbedding?.model).toBe(embeddingConfig.model);
    expect(storedEmbedding?.dimension).toBe(embeddingConfig.outputDimensionality);
    expect(storedEmbedding?.version).toBe(buildEmbeddingVersionTag());

    const response = await askDocumentQuestion({
      publicDocumentId: uploaded.documentId,
      question: "What does the report say about revenue?",
      topK: 4,
    });

    expect(response.answer.length).toBeGreaterThan(0);
    expect(response.notFoundInDocument).toBeTypeOf("boolean");

    const historyCount = await prisma.question.count({
      where: { documentId: document.id },
    });
    expect(historyCount).toBe(1);
  }, 90000);
});

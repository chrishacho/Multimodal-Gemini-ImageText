import { beforeEach, describe, expect, it } from "vitest";
import { buildEmbeddingVersionTag, embeddingConfig } from "@/src/config/embedding";
import { prisma } from "@/src/server/prisma";
import { retrieveRelevantChunks } from "@/src/modules/retrieval/application/retrieve-chunks";
import { l2Norm } from "@/src/modules/retrieval/domain/vector";
import { resetDatabase } from "@/tests/helpers/db";

describe("Retrieval ranking", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("ranks relevant chunks by score", async () => {
    const document = await prisma.document.create({
      data: {
        publicId: "doc_retrieval_test",
        originalName: "sample.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1000,
        sha256: "hash",
        storagePath: "storage/documents/sample.pdf",
        status: "READY",
        pageCount: 1,
        chunkCount: 2,
      },
    });

    const chunkA = await prisma.chunk.create({
      data: {
        documentId: document.id,
        order: 0,
        pageStart: 1,
        pageEnd: 1,
        textContent: "Revenue increased by 18 percent in Q4.",
        tokenCount: 20,
        embeddingStatus: "COMPLETED",
      },
    });

    const chunkB = await prisma.chunk.create({
      data: {
        documentId: document.id,
        order: 1,
        pageStart: 1,
        pageEnd: 1,
        textContent: "Supplier concentration is a risk.",
        tokenCount: 20,
        embeddingStatus: "COMPLETED",
      },
    });

    const vectorA = Array.from({ length: embeddingConfig.outputDimensionality }, (_, index) =>
      index === 0 ? 0.99 : index === 1 ? 0.1 : 0,
    );
    const vectorB = Array.from({ length: embeddingConfig.outputDimensionality }, (_, index) =>
      index === 0 ? 0.1 : index === 1 ? 0.99 : 0,
    );

    await prisma.chunkEmbedding.create({
      data: {
        chunkId: chunkA.id,
        model: embeddingConfig.model,
        dimension: embeddingConfig.outputDimensionality,
        vectorJson: vectorA,
        norm: l2Norm(vectorA),
        version: buildEmbeddingVersionTag(),
      },
    });

    await prisma.chunkEmbedding.create({
      data: {
        chunkId: chunkB.id,
        model: embeddingConfig.model,
        dimension: embeddingConfig.outputDimensionality,
        vectorJson: vectorB,
        norm: l2Norm(vectorB),
        version: buildEmbeddingVersionTag(),
      },
    });

    const hits = await retrieveRelevantChunks({
      documentDbId: document.id,
      question: "What does it say about revenue?",
      queryEmbedding: Array.from({ length: embeddingConfig.outputDimensionality }, (_, index) =>
        index === 0 ? 1 : 0,
      ),
      topK: 2,
      minScore: 0,
    });

    expect(hits.length).toBe(2);
    expect(hits[0].chunkId).toBe(chunkA.id);
    expect(hits[0].finalScore).toBeGreaterThan(hits[1].finalScore);
  });
});

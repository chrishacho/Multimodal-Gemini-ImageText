import { beforeEach, describe, expect, it } from "vitest";
import { buildEmbeddingVersionTag, embeddingConfig } from "@/src/config/embedding";
import { rerankVisualEvidence, isLikelyVisualQuestion } from "@/src/modules/retrieval/application/visual-rerank";
import { l2Norm } from "@/src/modules/retrieval/domain/vector";
import { prisma } from "@/src/server/prisma";
import { resetDatabase } from "@/tests/helpers/db";

function vectorWith(length: number, first: number, second: number): number[] {
  return Array.from({ length }, (_, index) => (index === 0 ? first : index === 1 ? second : 0));
}

describe("Visual reranking", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("detects visual intent questions", () => {
    expect(isLikelyVisualQuestion("¿Dónde está el botón de encendido en el mando?")).toBe(true);
    expect(isLikelyVisualQuestion("Resume las conclusiones del capítulo 2")).toBe(false);
  });

  it("prioritizes the most visually relevant image", async () => {
    const document = await prisma.document.create({
      data: {
        publicId: "doc_visual_rerank",
        originalName: "manual.pdf",
        mimeType: "application/pdf",
        sizeBytes: 1000,
        sha256: "hash",
        storagePath: "storage/documents/manual.pdf",
        status: "READY",
      },
    });

    const imageA = await prisma.visualAsset.create({
      data: {
        documentId: document.id,
        pageNumber: 7,
        type: "EMBEDDED",
        storagePath: "storage/images/image-a.png",
      },
    });
    const imageB = await prisma.visualAsset.create({
      data: {
        documentId: document.id,
        pageNumber: 8,
        type: "EMBEDDED",
        storagePath: "storage/images/image-b.png",
      },
    });

    const version = buildEmbeddingVersionTag();
    const vectorA = vectorWith(embeddingConfig.outputDimensionality, 0.99, 0.01);
    const vectorB = vectorWith(embeddingConfig.outputDimensionality, 0.08, 0.99);
    await prisma.visualAssetEmbedding.create({
      data: {
        visualAssetId: imageA.id,
        model: embeddingConfig.model,
        dimension: embeddingConfig.outputDimensionality,
        vectorJson: vectorA,
        norm: l2Norm(vectorA),
        version,
      },
    });
    await prisma.visualAssetEmbedding.create({
      data: {
        visualAssetId: imageB.id,
        model: embeddingConfig.model,
        dimension: embeddingConfig.outputDimensionality,
        vectorJson: vectorB,
        norm: l2Norm(vectorB),
        version,
      },
    });

    const result = await rerankVisualEvidence({
      question: "¿Dónde está el botón de encendido?",
      queryEmbedding: vectorWith(embeddingConfig.outputDimensionality, 1, 0),
      retrieval: [
        {
          chunkId: "chunk-1",
          finalScore: 0.79,
          text: "Panel del mando con botones principales",
          relatedImages: [
            {
              imageId: imageA.id,
              page: 7,
              path: "storage/images/image-a.png",
              associationScore: 0.9,
              reason: "same_page_embedded",
            },
            {
              imageId: imageB.id,
              page: 8,
              path: "storage/images/image-b.png",
              associationScore: 0.86,
              reason: "adjacent_page_visual",
            },
          ],
        },
      ],
    });

    expect(result.selected.length).toBeGreaterThan(0);
    expect(result.selected[0].imageId).toBe(imageA.id);
    expect(result.selected[0].score).toBeGreaterThan(result.selected.at(-1)?.score ?? 0);
  });
});


import path from "node:path";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { type GoogleGenAI } from "@google/genai";
import { buildEmbeddingVersionTag, embeddingConfig } from "@/src/config/embedding";
import {
  buildClassificationInput,
  buildClusteringInput,
  buildRetrievalDocumentInput,
  buildRetrievalQueryInput,
  buildSimilarityInput,
} from "@/src/modules/qa/domain/embedding-inputs";
import { GeminiAdapter } from "@/src/modules/qa/infrastructure/gemini-adapter";
import { assertDocumentEmbeddingCompatibility } from "@/src/modules/retrieval/application/embedding-compatibility";
import { prisma } from "@/src/server/prisma";
import { resetDatabase } from "@/tests/helpers/db";

function vectorWith(length: number, first = 3, second = 4): number[] {
  return Array.from({ length }, (_, index) => (index === 0 ? first : index === 1 ? second : 0));
}

describe("Embedding migration to gemini-embedding-2-preview", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("uses gemini-embedding-2-preview as the default embedding model", () => {
    expect(embeddingConfig.model).toBe("gemini-embedding-2-preview");
  });

  it("builds retrieval query/document inputs with explicit instructions", () => {
    expect(buildRetrievalQueryInput("find revenue trend")).toBe(
      "task: search result | query: find revenue trend",
    );
    expect(buildRetrievalDocumentInput("document content", "Quarterly Report")).toBe(
      "title: Quarterly Report | text: document content",
    );
    expect(buildRetrievalDocumentInput("document content")).toBe("title: none | text: document content");
  });

  it("builds explicit classification/clustering/similarity inputs", () => {
    expect(buildClassificationInput("classify me")).toBe("task: classification | query: classify me");
    expect(buildClusteringInput("cluster me")).toBe("task: clustering | query: cluster me");
    expect(buildSimilarityInput("compare me")).toBe(
      "task: sentence similarity | query: compare me",
    );
  });

  it("sends outputDimensionality and no taskType to Gemini embedContent", async () => {
    const embedSpy = vi.fn().mockResolvedValue({
      embeddings: [{ values: vectorWith(embeddingConfig.outputDimensionality) }],
    });
    const fakeClient = {
      models: {
        embedContent: embedSpy,
        generateContent: vi.fn(),
      },
    } as unknown as GoogleGenAI;

    const adapter = new GeminiAdapter(fakeClient);
    await adapter.embedRetrievalQuery("test query");
    await adapter.embedRetrievalDocument({ text: "doc body", title: "Doc title" });

    const firstCall = embedSpy.mock.calls[0][0];
    const secondCall = embedSpy.mock.calls[1][0];

    expect(firstCall.model).toBe(embeddingConfig.model);
    expect(firstCall.config.outputDimensionality).toBe(embeddingConfig.outputDimensionality);
    expect(firstCall.config.taskType).toBeUndefined();
    expect(firstCall.contents[0].parts[0].text).toContain("task: search result | query:");
    expect(secondCall.contents[0].parts[0].text).toContain("title: Doc title | text:");
  });

  it("normalizes vectors when dimension differs from 3072", async () => {
    const embedSpy = vi.fn().mockResolvedValue({
      embeddings: [{ values: vectorWith(embeddingConfig.outputDimensionality) }],
    });
    const fakeClient = {
      models: {
        embedContent: embedSpy,
        generateContent: vi.fn(),
      },
    } as unknown as GoogleGenAI;

    const adapter = new GeminiAdapter(fakeClient);
    const vector = await adapter.embedRetrievalQuery("normalize check");
    expect(vector[0]).toBeCloseTo(0.6, 5);
    expect(vector[1]).toBeCloseTo(0.8, 5);
  });

  it("validates unexpected embedding dimensions", async () => {
    const embedSpy = vi.fn().mockResolvedValue({
      embeddings: [{ values: vectorWith(10) }],
    });
    const fakeClient = {
      models: {
        embedContent: embedSpy,
        generateContent: vi.fn(),
      },
    } as unknown as GoogleGenAI;

    const adapter = new GeminiAdapter(fakeClient);
    await expect(adapter.embedRetrievalQuery("bad dimension")).rejects.toThrow(
      "Unexpected embedding dimension",
    );
  });

  it("sends multimodal inline image parts to grounded answer when related image path is valid", async () => {
    const imagePath = path.join(process.cwd(), "storage", "images", "grounded-test.png");
    await mkdir(path.dirname(imagePath), { recursive: true });
    await writeFile(imagePath, Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));

    const embedSpy = vi.fn().mockResolvedValue({
      embeddings: [{ values: vectorWith(embeddingConfig.outputDimensionality) }],
    });
    const generateSpy = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        answer: "El boton de encendido aparece en la zona superior del mando.",
        evidence: [
          {
            chunkId: "chunk_a",
            page: 1,
            quote: "Mando de control del aire acondicionado",
            score: 0.9,
          },
        ],
        pages: [1],
        chunkIds: ["chunk_a"],
        relatedImages: [{ imageId: "img_a", page: 1, path: "storage/images/grounded-test.png" }],
        confidence: 0.82,
        notFoundInDocument: false,
      }),
    });
    const fakeClient = {
      models: {
        embedContent: embedSpy,
        generateContent: generateSpy,
      },
    } as unknown as GoogleGenAI;

    const adapter = new GeminiAdapter(fakeClient);
    const response = await adapter.generateAnswer("¿Dónde está el botón de encendido?", [
      {
        chunkId: "chunk_a",
        pageStart: 1,
        pageEnd: 1,
        score: 0.95,
        text: "Mando de control del aire acondicionado",
        relatedImages: [{ imageId: "img_a", page: 1, path: "storage/images/grounded-test.png" }],
      },
    ]);

    const generateCall = generateSpy.mock.calls[0][0];
    const parts = generateCall.contents[0].parts as Array<{ text?: string; inlineData?: unknown }>;
    expect(parts.some((part) => typeof part.text === "string" && part.text.includes("IMAGE_REF imageId=img_a"))).toBe(
      true,
    );
    expect(parts.some((part) => Boolean(part.inlineData))).toBe(true);
    expect(response.notFoundInDocument).toBe(false);

    await rm(imagePath, { force: true });
  });

  it("does not attach inline image data when related image path is outside storage", async () => {
    const embedSpy = vi.fn().mockResolvedValue({
      embeddings: [{ values: vectorWith(embeddingConfig.outputDimensionality) }],
    });
    const generateSpy = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        answer: "No se encuentra informaci\u00f3n suficiente.",
        evidence: [],
        pages: [],
        chunkIds: [],
        relatedImages: [],
        confidence: 0,
        notFoundInDocument: true,
      }),
    });
    const fakeClient = {
      models: {
        embedContent: embedSpy,
        generateContent: generateSpy,
      },
    } as unknown as GoogleGenAI;

    const adapter = new GeminiAdapter(fakeClient);
    await adapter.generateAnswer("Pregunta visual", [
      {
        chunkId: "chunk_b",
        pageStart: 2,
        pageEnd: 2,
        score: 0.7,
        text: "Texto de prueba",
        relatedImages: [{ imageId: "img_out", page: 2, path: "../secret.png" }],
      },
    ]);

    const generateCall = generateSpy.mock.calls[0][0];
    const parts = generateCall.contents[0].parts as Array<{ inlineData?: unknown }>;
    expect(parts.some((part) => Boolean(part.inlineData))).toBe(false);
  });

  it("detects incompatible stored embeddings and requests reindexing", async () => {
    const document = await prisma.document.create({
      data: {
        publicId: "doc_compat_test",
        originalName: "compat.pdf",
        mimeType: "application/pdf",
        sizeBytes: 100,
        sha256: "hash",
        storagePath: "storage/documents/compat.pdf",
        status: "READY",
      },
    });

    const chunk = await prisma.chunk.create({
      data: {
        documentId: document.id,
        order: 0,
        pageStart: 1,
        pageEnd: 1,
        textContent: "legacy chunk",
        tokenCount: 12,
      },
    });

    await prisma.chunkEmbedding.create({
      data: {
        chunkId: chunk.id,
        model: "gemini-embedding-001",
        dimension: 3072,
        vectorJson: vectorWith(3072),
        norm: 1,
        version: "legacy-v1",
      },
    });

    await expect(assertDocumentEmbeddingCompatibility(document.id)).rejects.toThrow("Re-run document processing");
  });

  it("accepts compatible stored embeddings after migration", async () => {
    const document = await prisma.document.create({
      data: {
        publicId: "doc_compat_ok",
        originalName: "compat-ok.pdf",
        mimeType: "application/pdf",
        sizeBytes: 100,
        sha256: "hash",
        storagePath: "storage/documents/compat-ok.pdf",
        status: "READY",
      },
    });

    const chunk = await prisma.chunk.create({
      data: {
        documentId: document.id,
        order: 0,
        pageStart: 1,
        pageEnd: 1,
        textContent: "new chunk",
        tokenCount: 12,
      },
    });

    await prisma.chunkEmbedding.create({
      data: {
        chunkId: chunk.id,
        model: embeddingConfig.model,
        dimension: embeddingConfig.outputDimensionality,
        vectorJson: vectorWith(embeddingConfig.outputDimensionality),
        norm: 1,
        version: buildEmbeddingVersionTag(),
      },
    });

    await expect(assertDocumentEmbeddingCompatibility(document.id)).resolves.toBeUndefined();
  });
});

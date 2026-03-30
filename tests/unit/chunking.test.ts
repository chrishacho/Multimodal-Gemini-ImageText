import { describe, expect, it } from "vitest";
import { ChunkerService } from "@/src/modules/pipeline/infrastructure/chunker";
import type { ParsedPage } from "@/src/modules/pipeline/domain/types";

const samplePages: ParsedPage[] = [
  {
    pageNumber: 1,
    textContent:
      "INTRODUCTION\n\nThis document explains the platform architecture and data flow.\n\nThe first section focuses on ingestion and parsing.",
    charCount: 130,
    tokenEstimate: 40,
    visualAssets: [],
  },
  {
    pageNumber: 2,
    textContent:
      "RETRIEVAL STRATEGY\n\nRetrieval uses top-k scoring with lexical reranking.\n\nA minimum threshold avoids unsupported answers.",
    charCount: 125,
    tokenEstimate: 39,
    visualAssets: [],
  },
];

describe("ChunkerService", () => {
  it("creates semantic chunks with page metadata", () => {
    const service = new ChunkerService();
    const chunks = service.createChunks(samplePages, {
      targetTokens: 80,
      minTokens: 10,
    });

    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0].pageStart).toBe(1);
    expect(chunks[0].pageEnd).toBeGreaterThanOrEqual(1);
    expect(chunks[0].textContent.length).toBeGreaterThan(20);
  });
});

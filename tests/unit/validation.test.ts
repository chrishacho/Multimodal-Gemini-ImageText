import { describe, expect, it } from "vitest";
import {
  askRequestSchema,
  askResponseSchema,
  chunkListQuerySchema,
} from "@/src/modules/shared/domain/contracts";

describe("Validation schemas", () => {
  it("validates ask request payload", () => {
    const parsed = askRequestSchema.parse({
      question: "What does the document say about risk?",
      topK: 5,
      minScore: 0.3,
    });

    expect(parsed.topK).toBe(5);
    expect(parsed.minScore).toBe(0.3);
  });

  it("rejects invalid ask request payload", () => {
    const parsed = askRequestSchema.safeParse({
      question: "ok",
      topK: 100,
    });
    expect(parsed.success).toBe(false);
  });

  it("parses chunk list query with defaults", () => {
    const parsed = chunkListQuerySchema.parse({});
    expect(parsed.limit).toBe(25);
  });

  it("validates ask response schema", () => {
    const parsed = askResponseSchema.parse({
      answer: "Found in the document",
      evidence: [{ chunkId: "c1", page: 1, quote: "example", score: 0.7 }],
      pages: [1],
      chunkIds: ["c1"],
      relatedImages: [],
      confidence: 0.7,
      notFoundInDocument: false,
    });
    expect(parsed.evidence.length).toBe(1);
  });
});

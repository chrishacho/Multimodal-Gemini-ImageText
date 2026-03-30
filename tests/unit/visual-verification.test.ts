import { describe, expect, it } from "vitest";
import { DeterministicAiAdapter } from "@/src/modules/qa/infrastructure/deterministic-ai";

describe("Visual verification", () => {
  it("approves strong visual candidates in deterministic fallback", async () => {
    const adapter = new DeterministicAiAdapter();
    const result = await adapter.verifyVisualEvidence("¿Dónde está la plantilla del equipo?", [
      {
        imageId: "img-1",
        page: 9,
        path: "storage/images/img-1.png",
        chunkId: "chunk-1",
        chunkText: "La plantilla del equipo aparece en la foto oficial de jugadores.",
        chunkScore: 0.8,
        rerankScore: 0.82,
        reason: "same_page_embedded",
      },
    ]);

    expect(result.length).toBe(1);
    expect(result[0].imageId).toBe("img-1");
    expect(result[0].supported).toBe(true);
    expect(result[0].confidence).toBeGreaterThanOrEqual(0.55);
  });

  it("rejects weak visual candidates in deterministic fallback", async () => {
    const adapter = new DeterministicAiAdapter();
    const result = await adapter.verifyVisualEvidence("¿Dónde está la plantilla del equipo?", [
      {
        imageId: "img-2",
        page: 40,
        path: "storage/images/img-2.png",
        chunkId: "chunk-2",
        chunkText: "Detalle financiero trimestral y crecimiento de EBITDA.",
        chunkScore: 0.31,
        rerankScore: 0.22,
        reason: "adjacent_page_visual",
      },
    ]);

    expect(result.length).toBe(1);
    expect(result[0].imageId).toBe("img-2");
    expect(result[0].supported).toBe(false);
  });
});


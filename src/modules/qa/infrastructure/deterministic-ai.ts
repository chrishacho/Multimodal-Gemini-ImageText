import { embeddingConfig } from "@/src/config/embedding";
import {
  buildClassificationInput,
  buildClusteringInput,
  buildRetrievalDocumentInput,
  buildRetrievalQueryInput,
  buildSimilarityInput,
} from "@/src/modules/qa/domain/embedding-inputs";
import {
  type EmbeddingInput,
  type EmbeddingProvider,
  type GroundedAnswerPayload,
  type GroundedAnswerProvider,
  type MultimodalEmbeddingPart,
  type RetrievalContextChunk,
  type RetrievalDocumentEmbeddingInput,
  type VisualEvidenceCandidate,
  type VisualEvidenceProvider,
  type VisualEvidenceVerification,
} from "@/src/modules/qa/domain/ai-types";
import { normalizeL2 } from "@/src/modules/retrieval/domain/vector";

function hashEmbedding(input: string, dimension: number): number[] {
  const vector = Array.from({ length: dimension }, () => 0);
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    vector[i % dimension] += (code % 97) / 97;
  }
  return embeddingConfig.normalizationMode === "L2" ? normalizeL2(vector) : vector;
}

function flattenMultimodalParts(parts: MultimodalEmbeddingPart[]): string {
  return parts
    .map((part) => {
      if (part.type === "text") {
        return part.text;
      }
      return `[binary:${part.mimeType}:${part.base64Data.slice(0, 24)}]`;
    })
    .join(" | ");
}

export class DeterministicAiAdapter
  implements EmbeddingProvider, GroundedAnswerProvider, VisualEvidenceProvider
{
  async embedRetrievalQuery(query: string): Promise<number[]> {
    return hashEmbedding(buildRetrievalQueryInput(query), embeddingConfig.outputDimensionality);
  }

  async embedRetrievalDocument(input: RetrievalDocumentEmbeddingInput): Promise<number[]> {
    const prepared = buildRetrievalDocumentInput(input.text, input.title);
    const extra = input.parts && input.parts.length > 0 ? ` | ${flattenMultimodalParts(input.parts)}` : "";
    return hashEmbedding(`${prepared}${extra}`, embeddingConfig.outputDimensionality);
  }

  async embedClassificationInput(text: string): Promise<number[]> {
    return hashEmbedding(buildClassificationInput(text), embeddingConfig.outputDimensionality);
  }

  async embedClusteringInput(text: string): Promise<number[]> {
    return hashEmbedding(buildClusteringInput(text), embeddingConfig.outputDimensionality);
  }

  async embedSimilarityInput(text: string): Promise<number[]> {
    return hashEmbedding(buildSimilarityInput(text), embeddingConfig.outputDimensionality);
  }

  async embedRawMultimodal(parts: MultimodalEmbeddingPart[]): Promise<number[]> {
    return hashEmbedding(flattenMultimodalParts(parts), embeddingConfig.outputDimensionality);
  }

  async embed(input: EmbeddingInput): Promise<number[]> {
    return this.embedRetrievalDocument({
      text: input.text,
      parts:
        input.imageBase64 && input.imageMimeType
          ? [{ type: "inline-data", base64Data: input.imageBase64, mimeType: input.imageMimeType }]
          : undefined,
    });
  }

  async generateAnswer(
    _question: string,
    chunks: RetrievalContextChunk[],
  ): Promise<GroundedAnswerPayload> {
    if (chunks.length === 0) {
      return {
        answer: "No se encuentra informacion suficiente en el documento.",
        evidence: [],
        pages: [],
        chunkIds: [],
        relatedImages: [],
        confidence: 0,
        notFoundInDocument: true,
      };
    }

    const best = chunks[0];
    return {
      answer: `Respuesta aproximada basada en el documento: ${best.text.slice(0, 280)}`,
      evidence: [
        {
          chunkId: best.chunkId,
          page: best.pageStart,
          quote: best.text.slice(0, 200),
          score: Math.min(1, Math.max(0, best.score)),
        },
      ],
      pages: [best.pageStart, best.pageEnd].filter((value, index, arr) => arr.indexOf(value) === index),
      chunkIds: [best.chunkId],
      relatedImages: best.relatedImages,
      confidence: 0.5,
      notFoundInDocument: false,
    };
  }

  async verifyVisualEvidence(
    question: string,
    candidates: VisualEvidenceCandidate[],
  ): Promise<VisualEvidenceVerification[]> {
    const qTokens = new Set(
      question
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s]/gu, " ")
        .split(/\s+/)
        .filter((token) => token.length > 2),
    );

    return candidates.map((candidate) => {
      const cTokens = new Set(
        candidate.chunkText
          .toLowerCase()
          .replace(/[^\p{L}\p{N}\s]/gu, " ")
          .split(/\s+/)
          .filter((token) => token.length > 2),
      );
      let overlap = 0;
      qTokens.forEach((token) => {
        if (cTokens.has(token)) {
          overlap += 1;
        }
      });
      const lexical = qTokens.size > 0 ? overlap / qTokens.size : 0;
      const confidence = Math.max(
        0,
        Math.min(1, candidate.rerankScore * 0.65 + candidate.chunkScore * 0.2 + lexical * 0.15),
      );
      const supported = confidence >= 0.55;
      return {
        imageId: candidate.imageId,
        supported,
        confidence,
        rationale: supported
          ? "deterministic_support_by_rerank_and_lexical_overlap"
          : "deterministic_reject_low_confidence",
      };
    });
  }
}

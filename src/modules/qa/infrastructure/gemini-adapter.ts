import path from "node:path";
import { readFile } from "node:fs/promises";
import mime from "mime-types";
import pLimit from "p-limit";
import { GoogleGenAI } from "@google/genai";
import { embeddingConfig } from "@/src/config/embedding";
import { env } from "@/src/config/env";
import { AppError } from "@/src/lib/errors";
import { logger } from "@/src/lib/logger";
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
import { askResponseSchema } from "@/src/modules/shared/domain/contracts";
import { resolveStoragePath } from "@/src/server/storage";

type GeminiPart = { text?: string; inlineData?: { data: string; mimeType: string } };
type GroundingImage = {
  imageId: string;
  page: number;
  chunkId: string;
  score: number;
  path: string;
};

const MAX_GROUNDED_IMAGES = 4;
const MAX_GROUNDED_IMAGE_BYTES = 2_000_000;

function compactWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

function ensureValidBase64(data: string): void {
  if (!data || !/^[A-Za-z0-9+/=]+$/.test(data)) {
    throw new AppError("VALIDATION_ERROR", "Invalid base64 payload for multimodal embedding", 400);
  }
}

function normalizeIfRequired(vector: number[]): number[] {
  if (vector.length !== embeddingConfig.outputDimensionality) {
    throw new AppError(
      "UPSTREAM_ERROR",
      `Unexpected embedding dimension. Expected ${embeddingConfig.outputDimensionality}, got ${vector.length}`,
      502,
    );
  }

  if (embeddingConfig.normalizationMode === "L2" || embeddingConfig.outputDimensionality !== 3072) {
    return normalizeL2(vector);
  }
  return vector;
}

function parseJsonFromModel(rawText: string): unknown {
  const trimmed = rawText.trim();
  const candidate = trimmed.startsWith("```")
    ? trimmed.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim()
    : trimmed;
  return JSON.parse(candidate);
}

function toNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function normalizeModelPayload(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null) {
    return raw;
  }
  const payload = raw as Record<string, unknown>;

  const evidence = Array.isArray(payload.evidence)
    ? payload.evidence.map((entry) => {
        const item = typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : {};
        return {
          chunkId: typeof item.chunkId === "string" ? item.chunkId : "",
          page: Math.max(1, Math.trunc(toNumber(item.page, 1))),
          quote: typeof item.quote === "string" ? item.quote : "",
          score: Math.max(0, Math.min(1, toNumber(item.score, 0.5))),
        };
      })
    : [];

  const relatedImages = Array.isArray(payload.relatedImages)
    ? payload.relatedImages.map((entry) => {
        const item = typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>) : {};
        return {
          imageId: typeof item.imageId === "string" ? item.imageId : "",
          page: Math.max(1, Math.trunc(toNumber(item.page, 1))),
          path: typeof item.path === "string" || item.path === null ? item.path : null,
        };
      })
    : [];

  return {
    answer: typeof payload.answer === "string" ? payload.answer : "",
    evidence,
    pages: Array.isArray(payload.pages)
      ? payload.pages.map((page) => Math.max(1, Math.trunc(toNumber(page, 1))))
      : [],
    chunkIds: Array.isArray(payload.chunkIds)
      ? payload.chunkIds.filter((value): value is string => typeof value === "string")
      : [],
    relatedImages,
    confidence: Math.max(0, Math.min(1, toNumber(payload.confidence, 0))),
    notFoundInDocument: Boolean(payload.notFoundInDocument),
  };
}

function normalizeVisualVerificationPayload(
  raw: unknown,
  fallbackImageId: string,
): VisualEvidenceVerification {
  if (typeof raw !== "object" || raw === null) {
    return {
      imageId: fallbackImageId,
      supported: false,
      confidence: 0,
      rationale: "invalid_model_payload",
    };
  }
  const payload = raw as Record<string, unknown>;
  return {
    imageId:
      typeof payload.imageId === "string" && payload.imageId.trim().length > 0
        ? payload.imageId
        : fallbackImageId,
    supported: Boolean(payload.supported),
    confidence: Math.max(0, Math.min(1, toNumber(payload.confidence, 0))),
    rationale:
      typeof payload.rationale === "string" && payload.rationale.trim().length > 0
        ? payload.rationale
        : "no_rationale",
  };
}

function buildContext(chunks: RetrievalContextChunk[]): string {
  return chunks
    .map((chunk) => {
      const imageRefs =
        chunk.relatedImages.length > 0
          ? chunk.relatedImages
              .map(
                (image) =>
                  `${image.imageId} (page ${image.page}, path=${image.path ?? "null"}, score=${typeof image.score === "number" ? image.score.toFixed(3) : "-"}, reason=${image.reason ?? "-"})`,
              )
              .join(", ")
          : "none";
      return [
        `CHUNK_ID: ${chunk.chunkId}`,
        `PAGES: ${chunk.pageStart}-${chunk.pageEnd}`,
        `SCORE: ${chunk.score.toFixed(4)}`,
        `RELATED_IMAGES: ${imageRefs}`,
        `TEXT: ${chunk.text}`,
      ].join("\n");
    })
    .join("\n\n---\n\n");
}

function selectGroundingImages(chunks: RetrievalContextChunk[]): GroundingImage[] {
  const selected: GroundingImage[] = [];
  const seen = new Set<string>();

  const ordered = [...chunks].sort((left, right) => right.score - left.score);
  for (const chunk of ordered) {
    for (const image of chunk.relatedImages) {
      if (!image.path || seen.has(image.imageId)) {
        continue;
      }
      seen.add(image.imageId);
      selected.push({
        imageId: image.imageId,
        page: image.page,
        chunkId: chunk.chunkId,
        score: chunk.score,
        path: image.path,
      });
      if (selected.length >= MAX_GROUNDED_IMAGES) {
        return selected;
      }
    }
  }
  return selected;
}

function isWithinStorageRoot(relativeOrAbsolutePath: string): boolean {
  const absolutePath = path.resolve(/* turbopackIgnore: true */ process.cwd(), relativeOrAbsolutePath);
  const storageRoot = resolveStoragePath();
  return absolutePath.startsWith(storageRoot);
}

async function toInlineImagePart(storagePath: string): Promise<{ base64: string; mimeType: string } | null> {
  if (!isWithinStorageRoot(storagePath)) {
    return null;
  }
  const absolutePath = path.resolve(/* turbopackIgnore: true */ process.cwd(), storagePath);
  const bytes = await readFile(absolutePath);
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_GROUNDED_IMAGE_BYTES) {
    return null;
  }
  return {
    base64: bytes.toString("base64"),
    mimeType: mime.lookup(absolutePath) || "application/octet-stream",
  };
}

async function buildGroundedPromptParts(question: string, chunks: RetrievalContextChunk[]): Promise<GeminiPart[]> {
  const context = buildContext(chunks);
  const selectedImages = selectGroundingImages(chunks);

  const prompt = [
    "You are a strict document-grounded assistant.",
    "Use only the CONTEXT chunks and VISUAL_REFERENCES below. Never use external knowledge.",
    "If evidence is insufficient, set notFoundInDocument=true and answer with a concise sentence.",
    "When the question requires visual understanding (buttons, UI labels, diagrams), use only provided images.",
    "Return valid JSON exactly with this shape:",
    "{",
    '  "answer": "string",',
    '  "evidence": [{"chunkId":"string","page":1,"quote":"string","score":0.0}],',
    '  "pages": [1],',
    '  "chunkIds": ["string"],',
    '  "relatedImages": [{"imageId":"string","page":1,"path":"string|null"}],',
    '  "confidence": 0.0,',
    '  "notFoundInDocument": false',
    "}",
    "",
    `QUESTION:\n${question}`,
    "",
    `CONTEXT:\n${context}`,
    "",
    "Rules:",
    "1) Every chunkId/page/imageId in output must exist in CONTEXT/VISUAL_REFERENCES.",
    "2) evidence.quote should be literal text from CONTEXT when possible.",
    "3) If answer is mainly visual, evidence.quote may be 'visual:<imageId>' but chunkIds/pages must still match retrieved context.",
    "4) confidence between 0 and 1.",
    "5) Keep answer concise and factual.",
  ].join("\n");

  const parts: GeminiPart[] = [{ text: prompt }];
  if (selectedImages.length === 0) {
    return parts;
  }

  parts.push({
    text: [
      "VISUAL_REFERENCES:",
      ...selectedImages.map(
        (image, index) =>
          `${index + 1}. imageId=${image.imageId}; page=${image.page}; chunkId=${image.chunkId}; path=${image.path}; retrievalScore=${image.score.toFixed(4)}`,
      ),
      "Only use these images as visual evidence.",
    ].join("\n"),
  });

  for (const image of selectedImages) {
    try {
      const inline = await toInlineImagePart(image.path);
      if (!inline) {
        continue;
      }
      parts.push({
        text: `IMAGE_REF imageId=${image.imageId} page=${image.page} chunkId=${image.chunkId}`,
      });
      parts.push({
        inlineData: {
          data: inline.base64,
          mimeType: inline.mimeType,
        },
      });
    } catch (error) {
      logger.warn("Skipping grounded image due to read/encoding error", {
        imageId: image.imageId,
        path: image.path,
        error: error instanceof Error ? error.message : "unknown_error",
      });
    }
  }

  return parts;
}

function requireGeminiClient(): GoogleGenAI {
  if (!env.GEMINI_API_KEY) {
    throw new AppError(
      "UPSTREAM_ERROR",
      "GEMINI_API_KEY is missing. Set it in your environment before running the QA pipeline.",
      500,
    );
  }
  return new GoogleGenAI({ apiKey: env.GEMINI_API_KEY });
}

function convertMultimodalParts(parts: MultimodalEmbeddingPart[]): GeminiPart[] {
  if (parts.length === 0) {
    throw new AppError("VALIDATION_ERROR", "Empty multimodal embedding payload", 400);
  }

  return parts.map((part) => {
    if (part.type === "text") {
      const text = compactWhitespace(part.text);
      if (!text) {
        throw new AppError("VALIDATION_ERROR", "Text multimodal part cannot be empty", 400);
      }
      return { text };
    }

    ensureValidBase64(part.base64Data);
    if (!part.mimeType || part.mimeType.trim().length === 0) {
      throw new AppError("VALIDATION_ERROR", "Missing mimeType for multimodal inline-data part", 400);
    }

    // Supports current text flow and future image/audio/video/pdf expansion.
    return {
      inlineData: {
        data: part.base64Data,
        mimeType: part.mimeType,
      },
    };
  });
}

export class GeminiAdapter
  implements EmbeddingProvider, GroundedAnswerProvider, VisualEvidenceProvider
{
  private readonly client: GoogleGenAI;

  constructor(client?: GoogleGenAI) {
    this.client = client ?? requireGeminiClient();
  }

  private async embedWithParts(parts: GeminiPart[]): Promise<number[]> {
    const response = await this.client.models.embedContent({
      model: embeddingConfig.model,
      contents: [{ role: "user", parts }],
      config: {
        outputDimensionality: embeddingConfig.outputDimensionality,
      },
    });

    const vector = response.embeddings?.[0]?.values;
    if (!vector || vector.length === 0) {
      throw new AppError("UPSTREAM_ERROR", "Gemini embedding response did not include vector values", 502);
    }
    return normalizeIfRequired(vector);
  }

  async embedRetrievalQuery(query: string): Promise<number[]> {
    const text = buildRetrievalQueryInput(query);
    return this.embedWithParts([{ text }]);
  }

  async embedRetrievalDocument(input: RetrievalDocumentEmbeddingInput): Promise<number[]> {
    const text = buildRetrievalDocumentInput(input.text, input.title);
    const parts: MultimodalEmbeddingPart[] = [{ type: "text", text }, ...(input.parts ?? [])];
    return this.embedRawMultimodal(parts);
  }

  async embedClassificationInput(text: string): Promise<number[]> {
    return this.embedWithParts([{ text: buildClassificationInput(text) }]);
  }

  async embedClusteringInput(text: string): Promise<number[]> {
    return this.embedWithParts([{ text: buildClusteringInput(text) }]);
  }

  async embedSimilarityInput(text: string): Promise<number[]> {
    return this.embedWithParts([{ text: buildSimilarityInput(text) }]);
  }

  async embedRawMultimodal(parts: MultimodalEmbeddingPart[]): Promise<number[]> {
    const geminiParts = convertMultimodalParts(parts);
    return this.embedWithParts(geminiParts);
  }

  // Backward-compatible alias for existing internal flow.
  async embed(input: EmbeddingInput): Promise<number[]> {
    const parts: MultimodalEmbeddingPart[] = [];
    const text = compactWhitespace(input.text);
    if (text) {
      parts.push({ type: "text", text: buildRetrievalDocumentInput(text, undefined) });
    }
    if (input.imageBase64 && input.imageMimeType) {
      parts.push({
        type: "inline-data",
        base64Data: input.imageBase64,
        mimeType: input.imageMimeType,
      });
    }
    if (parts.length === 0) {
      throw new AppError("VALIDATION_ERROR", "Embedding input requires text or multimodal content", 400);
    }
    return this.embedRawMultimodal(parts);
  }

  async verifyVisualEvidence(
    question: string,
    candidates: VisualEvidenceCandidate[],
  ): Promise<VisualEvidenceVerification[]> {
    const eligible = candidates
      .filter((candidate) => Boolean(candidate.path))
      .slice(0, env.VISUAL_VERIFY_MAX_IMAGES);

    const limiter = pLimit(2);
    const verified = await Promise.all(
      eligible.map((candidate) =>
        limiter(async () => {
          try {
            const inline = await toInlineImagePart(candidate.path);
            if (!inline) {
              return {
                imageId: candidate.imageId,
                supported: false,
                confidence: 0,
                rationale: "image_unavailable_or_outside_limits",
              } satisfies VisualEvidenceVerification;
            }

            const prompt = [
              "You are validating whether an image is truly supporting evidence for a question.",
              "Use only the QUESTION and the provided CHUNK CONTEXT. Be conservative.",
              "If the image does not clearly support the requested concept, return supported=false.",
              "Return strict JSON only with:",
              "{",
              '  "imageId": "string",',
              '  "supported": false,',
              '  "confidence": 0.0,',
              '  "rationale": "short reason"',
              "}",
              "",
              `QUESTION: ${question}`,
              `IMAGE_ID: ${candidate.imageId}`,
              `CHUNK_ID: ${candidate.chunkId}`,
              `PAGE: ${candidate.page}`,
              `RERANK_SCORE: ${candidate.rerankScore.toFixed(4)}`,
              `CHUNK_SCORE: ${candidate.chunkScore.toFixed(4)}`,
              `ASSOCIATION_REASON: ${candidate.reason ?? "-"}`,
              `CHUNK_CONTEXT: ${candidate.chunkText.slice(0, 820)}`,
              "",
              "Decision policy:",
              "1) supported=true only if visible content directly matches the asked concept.",
              "2) If uncertain, set supported=false.",
              "3) confidence must be 0..1.",
            ].join("\n");

            const response = await this.client.models.generateContent({
              model: env.GEMINI_GENERATION_MODEL,
              contents: [
                {
                  role: "user",
                  parts: [
                    { text: prompt },
                    {
                      inlineData: {
                        data: inline.base64,
                        mimeType: inline.mimeType,
                      },
                    },
                  ],
                },
              ],
              config: {
                responseMimeType: "application/json",
                temperature: 0,
              },
            });

            const text = response.text ?? "";
            const parsed = parseJsonFromModel(text);
            return normalizeVisualVerificationPayload(parsed, candidate.imageId);
          } catch (error) {
            logger.warn("Visual verification failed for candidate image", {
              imageId: candidate.imageId,
              page: candidate.page,
              error: error instanceof Error ? error.message : "unknown_error",
            });
            return {
              imageId: candidate.imageId,
              supported: false,
              confidence: 0,
              rationale: "verification_error",
            } satisfies VisualEvidenceVerification;
          }
        }),
      ),
    );

    return verified;
  }

  async generateAnswer(
    question: string,
    chunks: RetrievalContextChunk[],
  ): Promise<GroundedAnswerPayload> {
    const parts = await buildGroundedPromptParts(question, chunks);

    const response = await this.client.models.generateContent({
      model: env.GEMINI_GENERATION_MODEL,
      contents: [{ role: "user", parts }],
      config: {
        responseMimeType: "application/json",
        temperature: 0.1,
      },
    });

    const text = response.text ?? "";
    let parsed: unknown;
    try {
      parsed = parseJsonFromModel(text);
    } catch (error) {
      logger.warn("Model JSON parse failed, using fallback answer", {
        error: error instanceof Error ? error.message : "parse_error",
      });
      return {
        answer: "No se ha podido generar una respuesta estructurada con la evidencia disponible.",
        evidence: [],
        pages: [],
        chunkIds: [],
        relatedImages: [],
        confidence: 0,
        notFoundInDocument: true,
      };
    }

    const normalized = normalizeModelPayload(parsed);
    const validated = askResponseSchema.safeParse(normalized);
    if (!validated.success) {
      logger.warn("Model output schema validation failed", {
        issues: validated.error.issues,
      });
      return {
        answer: "No se ha podido validar una respuesta grounded con este documento.",
        evidence: [],
        pages: [],
        chunkIds: [],
        relatedImages: [],
        confidence: 0,
        notFoundInDocument: true,
      };
    }

    return validated.data;
  }
}

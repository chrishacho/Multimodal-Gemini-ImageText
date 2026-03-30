import { env } from "@/src/config/env";
import { AppError } from "@/src/lib/errors";
import { logger } from "@/src/lib/logger";
import { requireDocumentByPublicId } from "@/src/modules/document/application/document-queries";
import type {
  GroundedAnswerPayload,
  VisualEvidenceCandidate,
  VisualEvidenceVerification,
} from "@/src/modules/qa/domain/ai-types";
import { getAiProviders } from "@/src/modules/qa/infrastructure/ai-factory";
import { assertDocumentEmbeddingCompatibility } from "@/src/modules/retrieval/application/embedding-compatibility";
import { retrieveRelevantChunks } from "@/src/modules/retrieval/application/retrieve-chunks";
import { rerankVisualEvidence } from "@/src/modules/retrieval/application/visual-rerank";
import { prisma } from "@/src/server/prisma";

function defaultNotFoundResponse(): GroundedAnswerPayload {
  return {
    answer: "No se encuentra información suficiente en el documento para responder esa pregunta.",
    evidence: [],
    pages: [],
    chunkIds: [],
    relatedImages: [],
    confidence: 0,
    notFoundInDocument: true,
  };
}

function uniqueNumbers(values: number[]): number[] {
  return [...new Set(values)].sort((left, right) => left - right);
}

function pickFallbackRelatedImages(
  retrieval: Array<{
    relatedImages: Array<{
      imageId: string;
      page: number;
      path: string | null;
      score?: number;
      reason?: string;
    }>;
  }>,
): Array<{ imageId: string; page: number; path: string | null }> {
  const images = retrieval.flatMap((item) => item.relatedImages).filter((image) => Boolean(image.path));
  const seen = new Set<string>();
  const unique: Array<{ imageId: string; page: number; path: string | null }> = [];
  for (const image of images) {
    if (seen.has(image.imageId)) {
      continue;
    }
    seen.add(image.imageId);
    unique.push(image);
    if (unique.length >= 3) {
      break;
    }
  }
  return unique;
}

function buildFallbackEvidence(
  retrieval: Array<{
    chunkId: string;
    pageStart: number;
    text: string;
    finalScore: number;
  }>,
): GroundedAnswerPayload["evidence"] {
  return retrieval.slice(0, 3).map((item) => ({
    chunkId: item.chunkId,
    page: item.pageStart,
    quote: item.text.slice(0, 240),
    score: Math.max(0, Math.min(1, item.finalScore)),
  }));
}

function buildVisualVerificationCandidates(
  retrieval: Array<{
    chunkId: string;
    text: string;
    finalScore: number;
    relatedImages: Array<{
      imageId: string;
      page: number;
      path: string | null;
      score?: number;
      reason?: string;
    }>;
  }>,
): VisualEvidenceCandidate[] {
  const byImage = new Map<string, VisualEvidenceCandidate>();
  for (const chunk of retrieval) {
    for (const image of chunk.relatedImages) {
      if (!image.path) {
        continue;
      }
      const candidate: VisualEvidenceCandidate = {
        imageId: image.imageId,
        page: image.page,
        path: image.path,
        chunkId: chunk.chunkId,
        chunkText: chunk.text,
        chunkScore: chunk.finalScore,
        rerankScore: image.score ?? 0,
        reason: image.reason,
      };
      const current = byImage.get(image.imageId);
      if (!current || candidate.rerankScore > current.rerankScore) {
        byImage.set(image.imageId, candidate);
      }
    }
  }
  return Array.from(byImage.values());
}

function toVisualVerificationMap(
  items: VisualEvidenceVerification[],
  minConfidence: number,
): Map<string, VisualEvidenceVerification> {
  const filtered = items.filter((item) => item.supported && item.confidence >= minConfidence);
  return new Map(filtered.map((item) => [item.imageId, item]));
}

function validateGroundedOutput(
  payload: GroundedAnswerPayload,
  allowedChunkIds: Set<string>,
  allowedImageIds: Set<string>,
  maxEvidence = 12,
): GroundedAnswerPayload {
  const seenEvidence = new Set<string>();
  const filteredEvidence: GroundedAnswerPayload["evidence"] = [];
  for (const item of payload.evidence) {
    if (!allowedChunkIds.has(item.chunkId)) {
      continue;
    }
    const normalized = {
      chunkId: item.chunkId,
      page: item.page,
      quote: item.quote.slice(0, 600),
      score: Math.max(0, Math.min(1, item.score)),
    };
    const evidenceKey = `${normalized.chunkId}|${normalized.page}|${normalized.quote
      .toLowerCase()
      .trim()}`;
    if (seenEvidence.has(evidenceKey)) {
      continue;
    }
    seenEvidence.add(evidenceKey);
    filteredEvidence.push(normalized);
    if (filteredEvidence.length >= maxEvidence) {
      break;
    }
  }

  const filteredChunkIds = Array.from(
    new Set(payload.chunkIds.filter((chunkId) => allowedChunkIds.has(chunkId))),
  );
  const filteredImages = payload.relatedImages
    .filter((image) => allowedImageIds.has(image.imageId))
    .filter((image, index, arr) => arr.findIndex((item) => item.imageId === image.imageId) === index)
    .slice(0, 6);
  const filteredPages = uniqueNumbers(payload.pages);
  const confidence = Math.max(0, Math.min(1, payload.confidence));

  if (filteredEvidence.length === 0 && filteredChunkIds.length === 0) {
    return {
      ...defaultNotFoundResponse(),
      answer: payload.answer || defaultNotFoundResponse().answer,
    };
  }

  return {
    answer: payload.answer,
    evidence: filteredEvidence,
    pages: filteredPages,
    chunkIds: filteredChunkIds.length > 0 ? filteredChunkIds : filteredEvidence.map((item) => item.chunkId),
    relatedImages: filteredImages,
    confidence,
    notFoundInDocument: payload.notFoundInDocument,
  };
}

export async function askDocumentQuestion(params: {
  publicDocumentId: string;
  question: string;
  topK?: number;
  minScore?: number;
}) {
  const document = await requireDocumentByPublicId(params.publicDocumentId);
  if (document.status !== "READY") {
    throw new AppError(
      "BAD_REQUEST",
      `Document is not ready for questions. Current status: ${document.status}`,
      409,
    );
  }

  const topK = Math.min(params.topK ?? env.RETRIEVAL_TOP_K_DEFAULT, env.RETRIEVAL_TOP_K_MAX);
  const minScore = params.minScore ?? env.RETRIEVAL_MIN_SCORE;
  const startedAt = new Date();

  const questionRecord = await prisma.question.create({
    data: {
      documentId: document.id,
      questionText: params.question,
      topK,
      minScore,
      startedAt,
    },
  });

  try {
    await assertDocumentEmbeddingCompatibility(document.id);
    const { embedding, grounded, visual } = getAiProviders();
    const queryEmbedding = await embedding.embedRetrievalQuery(params.question);
    await prisma.question.update({
      where: { id: questionRecord.id },
      data: {
        queryEmbedding,
      },
    });

    const retrieval = await retrieveRelevantChunks({
      documentDbId: document.id,
      question: params.question,
      queryEmbedding,
      topK,
      minScore,
    });

    if (retrieval.length === 0) {
      const notFound = defaultNotFoundResponse();
      await prisma.groundedAnswer.create({
        data: {
          questionId: questionRecord.id,
          answerText: notFound.answer,
          confidence: notFound.confidence,
          notFoundInDocument: true,
          model: env.GEMINI_GENERATION_MODEL,
          promptVersion: "v1",
          rawJson: notFound,
        },
      });
      await prisma.question.update({
        where: { id: questionRecord.id },
        data: {
          endedAt: new Date(),
          durationMs: Date.now() - startedAt.getTime(),
        },
      });
      return notFound;
    }

    for (const [index, item] of retrieval.entries()) {
      await prisma.retrievalHit.create({
        data: {
          questionId: questionRecord.id,
          chunkId: item.chunkId,
          rank: index + 1,
          vectorScore: item.vectorScore,
          lexicalScore: item.lexicalScore,
          finalScore: item.finalScore,
        },
      });
    }

    const visualRerank = await rerankVisualEvidence({
      question: params.question,
      queryEmbedding,
      retrieval: retrieval.map((item) => ({
        chunkId: item.chunkId,
        finalScore: item.finalScore,
        text: item.text,
        relatedImages: item.relatedImages,
      })),
    });
    const visualSelectionById = new Map(
      visualRerank.selected.map((image) => [image.imageId, image]),
    );
    let retrievalForGrounding = retrieval.map((item) => ({
      ...item,
      relatedImages: item.relatedImages
        .filter((image) => visualSelectionById.has(image.imageId))
        .map((image) => {
          const selected = visualSelectionById.get(image.imageId);
          return {
            imageId: image.imageId,
            page: image.page,
            path: image.path,
            score: selected?.score,
            reason: selected?.reason ?? image.reason,
          };
        }),
    }));

    const visualCandidates = buildVisualVerificationCandidates(retrievalForGrounding);
    const visualVerification =
      visualCandidates.length > 0
        ? await visual.verifyVisualEvidence(params.question, visualCandidates)
        : [];
    const approvedVisuals = toVisualVerificationMap(
      visualVerification,
      env.VISUAL_VERIFY_MIN_CONFIDENCE,
    );
    if (env.VISUAL_VERIFY_STRICT) {
      retrievalForGrounding = retrievalForGrounding.map((item) => ({
        ...item,
        relatedImages: item.relatedImages
          .filter((image) => approvedVisuals.has(image.imageId))
          .map((image) => ({
            ...image,
            score: approvedVisuals.get(image.imageId)?.confidence ?? image.score,
            reason: approvedVisuals.get(image.imageId)?.rationale ?? image.reason,
          })),
      }));
    } else if (approvedVisuals.size > 0) {
      retrievalForGrounding = retrievalForGrounding.map((item) => ({
        ...item,
        relatedImages: item.relatedImages.map((image) => ({
          ...image,
          score: approvedVisuals.get(image.imageId)?.confidence ?? image.score,
          reason: approvedVisuals.get(image.imageId)?.rationale ?? image.reason,
        })),
      }));
    }

    const generated = await grounded.generateAnswer(
      params.question,
      retrievalForGrounding.map((item) => ({
        chunkId: item.chunkId,
        pageStart: item.pageStart,
        pageEnd: item.pageEnd,
        score: item.finalScore,
        text: item.text,
        relatedImages: item.relatedImages,
      })),
    );

    const allowedChunkIds = new Set(retrieval.map((item) => item.chunkId));
    const allowedImageIds = new Set(
      retrievalForGrounding.flatMap((item) => item.relatedImages.map((image) => image.imageId)),
    );
    let validated = validateGroundedOutput(generated, allowedChunkIds, allowedImageIds);

    if (!validated.notFoundInDocument) {
      const bestScore = retrieval[0]?.finalScore ?? 0;
      if (bestScore < minScore) {
        validated = defaultNotFoundResponse();
      }
    }
    if (validated.relatedImages.length === 0 && visualRerank.selected.length > 0) {
      validated = {
        ...validated,
        relatedImages: pickFallbackRelatedImages(retrievalForGrounding),
      };
    }
    if (validated.notFoundInDocument && validated.evidence.length === 0 && retrieval.length > 0) {
      const fallbackEvidence = buildFallbackEvidence(retrieval);
      validated = {
        ...validated,
        evidence: fallbackEvidence,
        pages: uniqueNumbers(fallbackEvidence.map((item) => item.page)),
        chunkIds: fallbackEvidence.map((item) => item.chunkId),
        confidence: Math.max(validated.confidence, Math.min(0.45, (retrieval[0]?.finalScore ?? 0) * 0.8)),
      };
    }

    const groundedRecord = await prisma.groundedAnswer.create({
      data: {
        questionId: questionRecord.id,
        answerText: validated.answer,
        confidence: validated.confidence,
        notFoundInDocument: validated.notFoundInDocument,
        model: env.GEMINI_GENERATION_MODEL,
        promptVersion: "v1",
        rawJson: {
          ...validated,
          _debug: {
            visualRerank: {
              visualIntent: visualRerank.visualIntent,
              threshold: visualRerank.threshold,
              totalCandidates: visualRerank.totalCandidates,
              usedStoredEmbeddings: visualRerank.usedStoredEmbeddings,
              selected: visualRerank.selected,
            },
            visualVerify: {
              strictMode: env.VISUAL_VERIFY_STRICT,
              minConfidence: env.VISUAL_VERIFY_MIN_CONFIDENCE,
              checked: visualVerification.length,
              approved: approvedVisuals.size,
              results: visualVerification,
            },
          },
        },
      },
    });

    for (const evidence of validated.evidence) {
      const matchedHit = retrievalForGrounding.find((item) => item.chunkId === evidence.chunkId);
      const firstImage = matchedHit?.relatedImages[0];
      await prisma.answerEvidence.create({
        data: {
          groundedAnswerId: groundedRecord.id,
          chunkId: evidence.chunkId,
          page: evidence.page,
          quote: evidence.quote,
          score: evidence.score,
          visualAssetId: firstImage?.imageId,
        },
      });
    }

    await prisma.question.update({
      where: { id: questionRecord.id },
      data: {
        endedAt: new Date(),
        durationMs: Date.now() - startedAt.getTime(),
      },
    });

    return validated;
  } catch (error) {
    await prisma.question.update({
      where: { id: questionRecord.id },
      data: {
        endedAt: new Date(),
        durationMs: Date.now() - startedAt.getTime(),
      },
    });
    logger.error("Question answering failed", {
      documentId: params.publicDocumentId,
      questionId: questionRecord.id,
      error: error instanceof Error ? error.message : "unknown_error",
    });
    throw error;
  }
}

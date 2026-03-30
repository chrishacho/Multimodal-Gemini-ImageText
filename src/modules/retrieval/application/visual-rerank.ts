import { buildEmbeddingVersionTag, embeddingConfig } from "@/src/config/embedding";
import { env } from "@/src/config/env";
import { logger } from "@/src/lib/logger";
import { cosineSimilarity } from "@/src/modules/retrieval/domain/vector";
import { prisma } from "@/src/server/prisma";

type CandidateImage = {
  imageId: string;
  page: number;
  path: string | null;
  associationScore?: number;
  reason?: string;
};

type VisualRerankChunk = {
  chunkId: string;
  finalScore: number;
  text: string;
  relatedImages: CandidateImage[];
};

export type VisualRerankedImage = {
  imageId: string;
  page: number;
  path: string | null;
  score: number;
  visualScore: number;
  chunkScore: number;
  associationScore: number;
  reason: string;
};

export type VisualRerankResult = {
  visualIntent: boolean;
  threshold: number;
  totalCandidates: number;
  usedStoredEmbeddings: number;
  selected: VisualRerankedImage[];
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.max(0, Math.min(1, value));
}

function parseVector(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map((item) => Number(item));
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

export function isLikelyVisualQuestion(question: string): boolean {
  const normalized = normalizeText(question);
  const visualSignals = [
    "imagen",
    "foto",
    "figura",
    "diagrama",
    "grafico",
    "icono",
    "pantalla",
    "display",
    "mando",
    "control remoto",
    "boton",
    "flecha",
    "señal",
    "senal",
    "ubicacion",
    "posicion",
    "where is",
    "button",
    "screen",
    "diagram",
    "figure",
  ];

  const hasVisualSignal = visualSignals.some((signal) => normalized.includes(signal));
  if (hasVisualSignal) {
    return true;
  }

  const positionalSignals = ["donde", "en que parte", "en qué parte", "localiza", "localizar"];
  return positionalSignals.some((signal) => normalized.includes(signal));
}

export async function rerankVisualEvidence(params: {
  question: string;
  queryEmbedding: number[];
  retrieval: VisualRerankChunk[];
}): Promise<VisualRerankResult> {
  const visualIntent = isLikelyVisualQuestion(params.question);
  const threshold = clamp01(
    visualIntent
      ? env.VISUAL_RERANK_MIN_SCORE - env.VISUAL_RERANK_VISUAL_INTENT_DISCOUNT
      : env.VISUAL_RERANK_MIN_SCORE + env.VISUAL_RERANK_NON_VISUAL_BONUS,
  );

  const candidates = new Map<
    string,
    {
      imageId: string;
      page: number;
      path: string | null;
      associationScore: number;
      chunkScore: number;
      reason: string;
    }
  >();

  for (const chunk of params.retrieval) {
    for (const image of chunk.relatedImages) {
      if (!image.path) {
        continue;
      }
      const associationScore = clamp01(image.associationScore ?? 0.35);
      const existing = candidates.get(image.imageId);
      if (!existing) {
        candidates.set(image.imageId, {
          imageId: image.imageId,
          page: image.page,
          path: image.path,
          associationScore,
          chunkScore: clamp01(chunk.finalScore),
          reason: image.reason ?? "associated_with_chunk",
        });
        continue;
      }
      candidates.set(image.imageId, {
        ...existing,
        associationScore: Math.max(existing.associationScore, associationScore),
        chunkScore: Math.max(existing.chunkScore, clamp01(chunk.finalScore)),
      });
    }
  }

  if (candidates.size === 0) {
    return {
      visualIntent,
      threshold,
      totalCandidates: 0,
      usedStoredEmbeddings: 0,
      selected: [],
    };
  }

  const expectedVersion = buildEmbeddingVersionTag();
  const visualIds = Array.from(candidates.keys());
  const storedEmbeddings = await prisma.visualAssetEmbedding.findMany({
    where: {
      visualAssetId: { in: visualIds },
      model: embeddingConfig.model,
      dimension: embeddingConfig.outputDimensionality,
      version: expectedVersion,
    },
  });
  const embeddingMap = new Map(storedEmbeddings.map((item) => [item.visualAssetId, item]));

  const scored: VisualRerankedImage[] = [];
  for (const candidate of candidates.values()) {
    const stored = embeddingMap.get(candidate.imageId);
    let visualScore = 0;
    if (stored) {
      const vector = parseVector(stored.vectorJson);
      visualScore = clamp01(cosineSimilarity(params.queryEmbedding, vector, undefined, stored.norm));
    } else {
      // Conservative fallback when legacy documents have no image embeddings yet.
      // Keeps behavior predictable until the document is re-processed.
      visualScore = clamp01((candidate.associationScore + candidate.chunkScore) / 2);
      if (!visualIntent) {
        visualScore = clamp01(visualScore * 0.6);
      }
    }

    const score = clamp01(
      visualScore * 0.62 + candidate.chunkScore * 0.25 + candidate.associationScore * 0.13,
    );

    if (score >= threshold) {
      scored.push({
        imageId: candidate.imageId,
        page: candidate.page,
        path: candidate.path,
        score,
        visualScore,
        chunkScore: candidate.chunkScore,
        associationScore: candidate.associationScore,
        reason: candidate.reason,
      });
    }
  }

  scored.sort((left, right) => right.score - left.score);
  const limit = visualIntent ? env.VISUAL_RERANK_TOP_K : Math.min(2, env.VISUAL_RERANK_TOP_K);
  let selected = scored.slice(0, limit);

  if (selected.length === 0 && visualIntent && scored.length > 0) {
    const relaxedThreshold = clamp01(env.VISUAL_RERANK_MIN_SCORE * 0.65);
    if (scored[0].score >= relaxedThreshold) {
      selected = [scored[0]];
    }
  }

  logger.info("Visual evidence reranked", {
    visualIntent,
    threshold,
    candidates: candidates.size,
    storedEmbeddings: storedEmbeddings.length,
    selected: selected.length,
  });

  return {
    visualIntent,
    threshold,
    totalCandidates: candidates.size,
    usedStoredEmbeddings: storedEmbeddings.length,
    selected,
  };
}


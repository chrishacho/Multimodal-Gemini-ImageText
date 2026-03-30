import { buildEmbeddingVersionTag, embeddingConfig } from "@/src/config/embedding";
import { env } from "@/src/config/env";
import { AppError } from "@/src/lib/errors";
import { cosineSimilarity, lexicalCoverage } from "@/src/modules/retrieval/domain/vector";
import { vectorIndexService } from "@/src/modules/retrieval/infrastructure/vector-index";
import { prisma } from "@/src/server/prisma";

export type RetrievalScoredChunk = {
  chunkId: string;
  pageStart: number;
  pageEnd: number;
  text: string;
  vectorScore: number;
  lexicalScore: number;
  finalScore: number;
  relatedImages: Array<{
    imageId: string;
    page: number;
    path: string | null;
    associationScore: number;
    reason: string;
  }>;
};

type VisualLinkLike = {
  visualAssetId: string;
  score: number;
  reason: string;
  visualAsset: {
    pageNumber: number;
    storagePath: string | null;
  };
};

function parseVector(value: unknown): number[] {
  if (Array.isArray(value)) {
    return value.map((item) => Number(item));
  }
  return [];
}

function normalizeDistance(distance: number): number {
  return 1 / (1 + Math.max(0, distance));
}

function mapRelatedImages(links: VisualLinkLike[]): Array<{
  imageId: string;
  page: number;
  path: string | null;
  associationScore: number;
  reason: string;
}> {
  const sorted = [...links].sort((left, right) => right.score - left.score);
  const unique = new Set<string>();
  const preferred = sorted.filter((link) => Boolean(link.visualAsset.storagePath));
  const fallback = sorted.filter((link) => !link.visualAsset.storagePath);

  const picked = preferred.length > 0 ? preferred : fallback;
  const limit = preferred.length > 0 ? 3 : 2;

  const images: Array<{
    imageId: string;
    page: number;
    path: string | null;
    associationScore: number;
    reason: string;
  }> = [];
  for (const link of picked) {
    if (unique.has(link.visualAssetId)) {
      continue;
    }
    unique.add(link.visualAssetId);
    images.push({
      imageId: link.visualAssetId,
      page: link.visualAsset.pageNumber,
      path: link.visualAsset.storagePath,
      associationScore: Math.max(0, Math.min(1, link.score)),
      reason: link.reason,
    });
    if (images.length >= limit) {
      break;
    }
  }
  return images;
}

export async function retrieveRelevantChunks(params: {
  documentDbId: string;
  question: string;
  queryEmbedding: number[];
  topK?: number;
  minScore?: number;
}): Promise<RetrievalScoredChunk[]> {
  const embeddingVersionTag = buildEmbeddingVersionTag();
  if (params.queryEmbedding.length !== embeddingConfig.outputDimensionality) {
    throw new AppError(
      "PROCESSING_ERROR",
      `Query embedding has dimension ${params.queryEmbedding.length}, expected ${embeddingConfig.outputDimensionality}`,
      500,
    );
  }
  const topK = Math.min(params.topK ?? env.RETRIEVAL_TOP_K_DEFAULT, env.RETRIEVAL_TOP_K_MAX);
  const minScore = params.minScore ?? env.RETRIEVAL_MIN_SCORE;
  const lexicalWeight = env.RETRIEVAL_LEXICAL_WEIGHT;

  const vecRows = await vectorIndexService.search(params.documentDbId, params.queryEmbedding, topK);
  let scored: RetrievalScoredChunk[] = [];

  if (vecRows && vecRows.length > 0) {
    const ids = vecRows.map((row) => row.chunk_id);
    const chunks = await prisma.chunk.findMany({
      where: {
        id: { in: ids },
        embedding: {
          is: {
            model: embeddingConfig.model,
            dimension: embeddingConfig.outputDimensionality,
            version: embeddingVersionTag,
          },
        },
      },
      include: {
        visualLinks: {
          include: { visualAsset: true },
        },
      },
    });
    const chunkMap = new Map(chunks.map((chunk) => [chunk.id, chunk]));
    scored = vecRows
      .map((row) => {
        const chunk = chunkMap.get(row.chunk_id);
        if (!chunk) {
          return null;
        }
        const vectorScore = normalizeDistance(Number(row.distance ?? 0));
        const lexicalScore = lexicalCoverage(params.question, chunk.textContent);
        const finalScore = vectorScore * (1 - lexicalWeight) + lexicalScore * lexicalWeight;
        return {
          chunkId: chunk.id,
          pageStart: chunk.pageStart,
          pageEnd: chunk.pageEnd,
          text: chunk.textContent,
          vectorScore,
          lexicalScore,
          finalScore,
          relatedImages: mapRelatedImages(chunk.visualLinks),
        };
      })
      .filter((value): value is RetrievalScoredChunk => Boolean(value));
  } else {
    const embeddings = await prisma.chunkEmbedding.findMany({
      where: {
        chunk: { documentId: params.documentDbId },
        model: embeddingConfig.model,
        dimension: embeddingConfig.outputDimensionality,
        version: embeddingVersionTag,
      },
      include: {
        chunk: {
          include: {
            visualLinks: {
              include: { visualAsset: true },
            },
          },
        },
      },
    });

    scored = embeddings.map((embedding) => {
      const vector = parseVector(embedding.vectorJson);
      const vectorScore = cosineSimilarity(params.queryEmbedding, vector, undefined, embedding.norm);
      const lexicalScore = lexicalCoverage(params.question, embedding.chunk.textContent);
      const finalScore = vectorScore * (1 - lexicalWeight) + lexicalScore * lexicalWeight;
      return {
        chunkId: embedding.chunkId,
        pageStart: embedding.chunk.pageStart,
        pageEnd: embedding.chunk.pageEnd,
        text: embedding.chunk.textContent,
        vectorScore,
        lexicalScore,
        finalScore,
        relatedImages: mapRelatedImages(embedding.chunk.visualLinks),
      };
    });
  }

  return scored
    .filter((chunk) => chunk.finalScore >= minScore)
    .sort((left, right) => right.finalScore - left.finalScore)
    .slice(0, topK);
}

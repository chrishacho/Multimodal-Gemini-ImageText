import { readFile } from "node:fs/promises";
import path from "node:path";
import pLimit from "p-limit";
import mime from "mime-types";
import { buildEmbeddingVersionTag, embeddingConfig } from "@/src/config/embedding";
import { env } from "@/src/config/env";
import { logger } from "@/src/lib/logger";
import { l2Norm } from "@/src/modules/retrieval/domain/vector";
import { vectorIndexService } from "@/src/modules/retrieval/infrastructure/vector-index";
import { getAiProviders } from "@/src/modules/qa/infrastructure/ai-factory";
import { prisma } from "@/src/server/prisma";

async function loadImageBase64IfAvailable(imagePath: string | null): Promise<{
  base64?: string;
  mimeType?: string;
}> {
  if (!imagePath) {
    return {};
  }
  try {
    const absolutePath = path.resolve(/* turbopackIgnore: true */ process.cwd(), imagePath);
    const bytes = await readFile(absolutePath);
    const mimeType = mime.lookup(absolutePath) || "application/octet-stream";
    return {
      base64: bytes.toString("base64"),
      mimeType,
    };
  } catch {
    return {};
  }
}

export async function embedAndIndexDocumentChunks(documentId: string): Promise<{
  embeddedChunks: number;
  embeddedVisualAssets: number;
  indexedWithSqliteVec: number;
  fallbackIndexed: number;
}> {
  const embeddingVersionTag = buildEmbeddingVersionTag();
  const chunks = await prisma.chunk.findMany({
    where: { documentId },
    include: {
      embedding: true,
      visualLinks: {
        include: {
          visualAsset: true,
        },
      },
    },
    orderBy: { order: "asc" },
  });

  const { embedding } = getAiProviders();
  const limit = pLimit(env.EMBEDDING_CONCURRENCY);
  const sqliteVecPrepared = await vectorIndexService.prepareDocumentIndex(
    documentId,
    embeddingConfig.outputDimensionality,
  );

  let embeddedChunks = 0;
  let embeddedVisualAssets = 0;
  let indexedWithSqliteVec = 0;
  let fallbackIndexed = 0;

  await Promise.all(
    chunks.map((chunk) =>
      limit(async () => {
        try {
          const bestImage = chunk.visualLinks
            .filter((link) => Boolean(link.visualAsset.storagePath))
            .sort((left, right) => right.score - left.score)[0];

          const imagePayload = bestImage
            ? await loadImageBase64IfAvailable(bestImage.visualAsset.storagePath)
            : {};

          const multimodalParts =
            imagePayload.base64 && imagePayload.mimeType
              ? [
                  {
                    type: "inline-data" as const,
                    base64Data: imagePayload.base64,
                    mimeType: imagePayload.mimeType,
                  },
                ]
              : [];
          const retrievalVector = await embedding.embedRetrievalDocument({
            text: chunk.textContent,
            title: chunk.sectionTitle ?? undefined,
            parts: multimodalParts,
          });

          const vectorForStorage = retrievalVector;
          const norm = l2Norm(vectorForStorage);
          const stored = await prisma.chunkEmbedding.upsert({
            where: { chunkId: chunk.id },
            update: {
              model: embeddingConfig.model,
              dimension: vectorForStorage.length,
              vectorJson: vectorForStorage,
              vectorBlob: null,
              norm,
              version: embeddingVersionTag,
            },
            create: {
              chunkId: chunk.id,
              model: embeddingConfig.model,
              dimension: vectorForStorage.length,
              vectorJson: vectorForStorage,
              vectorBlob: null,
              norm,
              version: embeddingVersionTag,
            },
          });

          await prisma.chunk.update({
            where: { id: chunk.id },
            data: { embeddingStatus: "COMPLETED" },
          });

          embeddedChunks += 1;
          const indexed = await vectorIndexService.upsert({
            chunkEmbeddingId: stored.id,
            documentId,
            chunkId: chunk.id,
            vector: vectorForStorage,
          });
          if (indexed) {
            indexedWithSqliteVec += 1;
          } else {
            fallbackIndexed += 1;
          }
        } catch (error) {
          await prisma.chunk.update({
            where: { id: chunk.id },
            data: { embeddingStatus: "FAILED" },
          });
          logger.error("Chunk embedding failed", {
            chunkId: chunk.id,
            error: error instanceof Error ? error.message : "unknown_error",
          });
        }
      }),
    ),
  );

  const visualAssets = await prisma.visualAsset.findMany({
    where: {
      documentId,
      storagePath: { not: null },
    },
    include: {
      embedding: true,
    },
    orderBy: [{ pageNumber: "asc" }, { createdAt: "asc" }],
  });

  await Promise.all(
    visualAssets.map((asset) =>
      limit(async () => {
        const payload = await loadImageBase64IfAvailable(asset.storagePath);
        if (!payload.base64 || !payload.mimeType) {
          return;
        }

        try {
          const vector = await embedding.embedRawMultimodal([
            {
              type: "inline-data",
              base64Data: payload.base64,
              mimeType: payload.mimeType,
            },
          ]);

          await prisma.visualAssetEmbedding.upsert({
            where: { visualAssetId: asset.id },
            update: {
              model: embeddingConfig.model,
              dimension: vector.length,
              vectorJson: vector,
              norm: l2Norm(vector),
              version: embeddingVersionTag,
            },
            create: {
              visualAssetId: asset.id,
              model: embeddingConfig.model,
              dimension: vector.length,
              vectorJson: vector,
              norm: l2Norm(vector),
              version: embeddingVersionTag,
            },
          });
          embeddedVisualAssets += 1;
        } catch (error) {
          logger.warn("Visual asset embedding failed", {
            visualAssetId: asset.id,
            page: asset.pageNumber,
            error: error instanceof Error ? error.message : "unknown_error",
          });
        }
      }),
    ),
  );

  return {
    embeddedChunks,
    embeddedVisualAssets,
    indexedWithSqliteVec: sqliteVecPrepared ? indexedWithSqliteVec : 0,
    fallbackIndexed,
  };
}

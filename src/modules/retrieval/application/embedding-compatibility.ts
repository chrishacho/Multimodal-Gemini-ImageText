import { embeddingConfig, buildEmbeddingVersionTag } from "@/src/config/embedding";
import { AppError } from "@/src/lib/errors";
import { prisma } from "@/src/server/prisma";

export async function assertDocumentEmbeddingCompatibility(documentId: string): Promise<void> {
  const embeddings = await prisma.chunkEmbedding.findMany({
    where: { chunk: { documentId } },
    select: {
      model: true,
      dimension: true,
      version: true,
    },
    take: 1_000,
  });

  if (embeddings.length === 0) {
    return;
  }

  const mismatch = embeddings.find(
    (item) =>
      item.model !== embeddingConfig.model || item.dimension !== embeddingConfig.outputDimensionality,
  );

  if (mismatch) {
    throw new AppError(
      "CONFLICT",
      `Embedding configuration mismatch detected (stored model=${mismatch.model}, dim=${mismatch.dimension}; expected model=${embeddingConfig.model}, dim=${embeddingConfig.outputDimensionality}). Re-run document processing to reindex.`,
      409,
    );
  }

  const expectedVersion = buildEmbeddingVersionTag();
  const versionMismatch = embeddings.find((item) => item.version !== expectedVersion);
  if (versionMismatch) {
    throw new AppError(
      "CONFLICT",
      "Embedding strategy version mismatch detected. Re-run document processing to avoid mixed embedding generations.",
      409,
    );
  }
}

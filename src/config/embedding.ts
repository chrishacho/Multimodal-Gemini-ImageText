import { createHash } from "node:crypto";
import { env } from "@/src/config/env";

export type EmbeddingNormalizationMode = "L2" | "NONE";

export const embeddingConfig = {
  provider: env.EMBEDDING_PROVIDER,
  model: env.EMBEDDING_MODEL,
  outputDimensionality: env.EMBEDDING_DIMENSIONS,
  normalizationMode: env.EMBEDDING_NORMALIZATION_MODE as EmbeddingNormalizationMode,
  normalizeEmbeddings: env.NORMALIZE_EMBEDDINGS,
  strategyVersion: "embedding-v2-instructional",
};

export function buildEmbeddingStrategyHash(): string {
  const payload = JSON.stringify({
    provider: embeddingConfig.provider,
    model: embeddingConfig.model,
    outputDimensionality: embeddingConfig.outputDimensionality,
    normalizationMode: embeddingConfig.normalizationMode,
    strategyVersion: embeddingConfig.strategyVersion,
  });
  return createHash("sha256").update(payload).digest("hex").slice(0, 16);
}

export function buildEmbeddingVersionTag(): string {
  return [
    embeddingConfig.strategyVersion,
    `dim:${embeddingConfig.outputDimensionality}`,
    `hash:${buildEmbeddingStrategyHash()}`,
  ].join("|");
}

import { z } from "zod";

const booleanFromString = z
  .union([z.literal("true"), z.literal("false")])
  .transform((value) => value === "true");

const embeddingDimensionSchema = z
  .union([z.literal("768"), z.literal("1536"), z.literal("3072")])
  .transform((value) => Number(value));

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1).default("file:./dev.db"),
  GEMINI_API_KEY: z.preprocess((value) => {
    if (typeof value === "string" && value.trim() === "") {
      return undefined;
    }
    return value;
  }, z.string().min(1).optional()),
  EMBEDDING_PROVIDER: z.enum(["gemini-api"]).default("gemini-api"),
  EMBEDDING_MODEL: z.string().min(1).default("gemini-embedding-2-preview"),
  GEMINI_EMBED_MODEL: z.preprocess((value) => {
    if (typeof value === "string" && value.trim() === "") {
      return undefined;
    }
    return value;
  }, z.string().min(1).optional()),
  EMBEDDING_DIMENSIONS: embeddingDimensionSchema.default(1536),
  NORMALIZE_EMBEDDINGS: booleanFromString.default(true),
  EMBEDDING_NORMALIZATION_MODE: z.enum(["L2", "NONE"]).default("L2"),
  GEMINI_GENERATION_MODEL: z.string().min(1).default("gemini-2.5-flash"),
  STORAGE_ROOT: z.string().min(1).default("./storage"),
  MAX_UPLOAD_MB: z.coerce.number().int().positive().default(25),
  RETRIEVAL_TOP_K_DEFAULT: z.coerce.number().int().min(1).max(30).default(6),
  RETRIEVAL_TOP_K_MAX: z.coerce.number().int().min(1).max(50).default(12),
  RETRIEVAL_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.25),
  RETRIEVAL_LEXICAL_WEIGHT: z.coerce.number().min(0).max(1).default(0.2),
  VISUAL_RERANK_TOP_K: z.coerce.number().int().min(1).max(12).default(4),
  VISUAL_RERANK_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.38),
  VISUAL_RERANK_NON_VISUAL_BONUS: z.coerce.number().min(0).max(0.4).default(0.08),
  VISUAL_RERANK_VISUAL_INTENT_DISCOUNT: z.coerce.number().min(0).max(0.4).default(0.08),
  VISUAL_VERIFY_STRICT: booleanFromString.default(true),
  VISUAL_VERIFY_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.62),
  VISUAL_VERIFY_MAX_IMAGES: z.coerce.number().int().min(1).max(8).default(4),
  EMBEDDING_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(3),
  ENABLE_SQLITE_VEC: booleanFromString.default(true),
  ALLOW_VECTOR_FALLBACK: booleanFromString.default(true),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(
    `Invalid environment variables: ${JSON.stringify(parsed.error.flatten().fieldErrors)}`,
  );
}

const legacyModel = parsed.data.GEMINI_EMBED_MODEL;
const effectiveEmbeddingModel = legacyModel ?? parsed.data.EMBEDDING_MODEL;
const effectiveNormalizationMode =
  parsed.data.EMBEDDING_NORMALIZATION_MODE === "NONE" && parsed.data.NORMALIZE_EMBEDDINGS
    ? "L2"
    : parsed.data.EMBEDDING_NORMALIZATION_MODE;

if (parsed.data.EMBEDDING_DIMENSIONS !== 3072 && effectiveNormalizationMode === "NONE") {
  throw new Error(
    "Invalid embedding configuration: EMBEDDING_DIMENSIONS != 3072 requires normalization mode L2",
  );
}

export const env = {
  ...parsed.data,
  EMBEDDING_MODEL: effectiveEmbeddingModel,
  EMBEDDING_NORMALIZATION_MODE: effectiveNormalizationMode,
};

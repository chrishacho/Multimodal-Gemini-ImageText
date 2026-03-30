import { env } from "@/src/config/env";
import { logger } from "@/src/lib/logger";
import type {
  EmbeddingProvider,
  GroundedAnswerProvider,
  VisualEvidenceProvider,
} from "@/src/modules/qa/domain/ai-types";
import { DeterministicAiAdapter } from "@/src/modules/qa/infrastructure/deterministic-ai";
import { GeminiAdapter } from "@/src/modules/qa/infrastructure/gemini-adapter";

let cachedProvider: {
  embedding: EmbeddingProvider;
  grounded: GroundedAnswerProvider;
  visual: VisualEvidenceProvider;
} | null = null;

export function getAiProviders(): {
  embedding: EmbeddingProvider;
  grounded: GroundedAnswerProvider;
  visual: VisualEvidenceProvider;
} {
  if (cachedProvider) {
    return cachedProvider;
  }

  if (env.GEMINI_API_KEY) {
    const adapter = new GeminiAdapter();
    cachedProvider = {
      embedding: adapter,
      grounded: adapter,
      visual: adapter,
    };
    return cachedProvider;
  }

  logger.warn("GEMINI_API_KEY is not configured. Falling back to deterministic local adapter.");
  const deterministic = new DeterministicAiAdapter();
  cachedProvider = {
    embedding: deterministic,
    grounded: deterministic,
    visual: deterministic,
  };
  return cachedProvider;
}

export function resetAiProvidersForTests(): void {
  cachedProvider = null;
}

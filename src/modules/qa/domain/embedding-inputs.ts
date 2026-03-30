import { AppError } from "@/src/lib/errors";

function compactWhitespace(input: string): string {
  return input.replace(/\s+/g, " ").trim();
}

function requireNonEmpty(value: string, fieldName: string): string {
  const normalized = compactWhitespace(value);
  if (!normalized) {
    throw new AppError("VALIDATION_ERROR", `Embedding input is empty for field "${fieldName}"`, 400);
  }
  return normalized;
}

export function buildRetrievalQueryInput(query: string): string {
  const normalized = requireNonEmpty(query, "query");
  return `task: search result | query: ${normalized}`;
}

export function buildRetrievalDocumentInput(text: string, title?: string): string {
  const normalizedText = requireNonEmpty(text, "text");
  const normalizedTitle = title ? compactWhitespace(title) : "";
  return `title: ${normalizedTitle || "none"} | text: ${normalizedText}`;
}

export function buildClassificationInput(text: string): string {
  const normalized = requireNonEmpty(text, "classification");
  return `task: classification | query: ${normalized}`;
}

export function buildClusteringInput(text: string): string {
  const normalized = requireNonEmpty(text, "clustering");
  return `task: clustering | query: ${normalized}`;
}

export function buildSimilarityInput(text: string): string {
  const normalized = requireNonEmpty(text, "sentence similarity");
  return `task: sentence similarity | query: ${normalized}`;
}

export function buildCodeRetrievalQueryInput(text: string): string {
  const normalized = requireNonEmpty(text, "code retrieval");
  return `task: code retrieval | query: ${normalized}`;
}

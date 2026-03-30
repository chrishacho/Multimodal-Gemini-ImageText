export type EmbeddingInput = {
  text: string;
  imageBase64?: string;
  imageMimeType?: string;
};

export type MultimodalEmbeddingPart =
  | {
      type: "text";
      text: string;
    }
  | {
      type: "inline-data";
      mimeType: string;
      base64Data: string;
    };

export type RetrievalDocumentEmbeddingInput = {
  text: string;
  title?: string;
  parts?: MultimodalEmbeddingPart[];
};

export type RetrievalContextChunk = {
  chunkId: string;
  pageStart: number;
  pageEnd: number;
  score: number;
  text: string;
  relatedImages: Array<{
    imageId: string;
    page: number;
    path: string | null;
    associationScore?: number;
    score?: number;
    reason?: string;
  }>;
};

export type GroundedAnswerPayload = {
  answer: string;
  evidence: Array<{ chunkId: string; page: number; quote: string; score: number }>;
  pages: number[];
  chunkIds: string[];
  relatedImages: Array<{ imageId: string; page: number; path: string | null }>;
  confidence: number;
  notFoundInDocument: boolean;
};

export type VisualEvidenceCandidate = {
  imageId: string;
  page: number;
  path: string;
  chunkId: string;
  chunkText: string;
  chunkScore: number;
  rerankScore: number;
  reason?: string;
};

export type VisualEvidenceVerification = {
  imageId: string;
  supported: boolean;
  confidence: number;
  rationale: string;
};

export interface EmbeddingProvider {
  embedRetrievalQuery(query: string): Promise<number[]>;
  embedRetrievalDocument(input: RetrievalDocumentEmbeddingInput): Promise<number[]>;
  embedClassificationInput(text: string): Promise<number[]>;
  embedClusteringInput(text: string): Promise<number[]>;
  embedSimilarityInput(text: string): Promise<number[]>;
  embedRawMultimodal(parts: MultimodalEmbeddingPart[]): Promise<number[]>;
  // Backward-compatible alias kept to avoid breaking internal call sites during migration.
  embed(input: EmbeddingInput): Promise<number[]>;
}

export interface GroundedAnswerProvider {
  generateAnswer(question: string, chunks: RetrievalContextChunk[]): Promise<GroundedAnswerPayload>;
}

export interface VisualEvidenceProvider {
  verifyVisualEvidence(
    question: string,
    candidates: VisualEvidenceCandidate[],
  ): Promise<VisualEvidenceVerification[]>;
}

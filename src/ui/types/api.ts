export type PipelineStep = {
  phase: string;
  status: string;
  startedAt: string | null;
  finishedAt: string | null;
  durationMs: number | null;
  metadata: unknown;
  errorMessage: string | null;
};

export type ProcessingStatusResponse = {
  documentId: string;
  originalName: string;
  status: string;
  pageCount: number | null;
  chunkCount: number;
  latestRun: {
    runId: string;
    status: string;
    startedAt: string | null;
    finishedAt: string | null;
    durationMs: number | null;
    errorCode: string | null;
    errorMessage: string | null;
    steps: PipelineStep[];
  } | null;
};

export type UploadResponse = {
  documentId: string;
  originalName: string;
  sizeBytes: number;
  status: string;
  createdAt: string;
};

export type ProcessStartResponse = {
  documentId: string;
  pipelineRunId: string;
  status: string;
};

export type ChunkListResponse = {
  documentId: string;
  chunks: Array<{
    id: string;
    order: number;
    text: string;
    pageStart: number;
    pageEnd: number;
    section: string | null;
    tokenCount: number;
    embeddingStatus: string;
    embedding: {
      id: string;
      model: string;
      dimension: number;
      version: string;
      createdAt: string;
    } | null;
    relatedImages: Array<{
      imageId: string;
      page: number;
      path: string | null;
      type: string;
      score: number;
      reason: string;
    }>;
    metadata: unknown;
  }>;
  nextCursor: string | null;
};

export type AskResponse = {
  answer: string;
  evidence: Array<{
    chunkId: string;
    page: number;
    quote: string;
    score: number;
  }>;
  pages: number[];
  chunkIds: string[];
  relatedImages: Array<{
    imageId: string;
    page: number;
    path: string | null;
  }>;
  confidence: number;
  notFoundInDocument: boolean;
};

export type QuestionHistoryResponse = {
  documentId: string;
  questions: Array<{
    id: string;
    question: string;
    askedAt: string;
    durationMs: number | null;
    topK: number;
    minScore: number;
    retrievalHits: Array<{
      rank: number;
      chunkId: string;
      finalScore: number;
      vectorScore: number;
      lexicalScore: number;
      pageStart: number;
      pageEnd: number;
    }>;
    answer: {
      text: string;
      confidence: number;
      notFoundInDocument: boolean;
      evidences: Array<{
        chunkId: string;
        page: number;
        quote: string;
        score: number;
        visualAssetId: string | null;
        imagePath: string | null;
      }>;
    } | null;
  }>;
};

export type DocumentDebugResponse = {
  document: {
    id: string;
    status: string;
    originalName: string;
    pageCount: number | null;
    chunkCount: number;
    createdAt: string;
    updatedAt: string;
  };
  pipelineRun: {
    id: string;
    status: string;
    startedAt: string | null;
    finishedAt: string | null;
    durationMs: number | null;
    errorCode: string | null;
    errorMessage: string | null;
    steps: PipelineStep[];
  } | null;
  pages: Array<{
    pageNumber: number;
    charCount: number;
    tokenEstimate: number;
    metadata: unknown;
  }>;
  chunkSample: Array<{
    id: string;
    order: number;
    pageStart: number;
    pageEnd: number;
    section: string | null;
    tokenCount: number;
    embeddingStatus: string;
    embeddingModel: string | null;
    embeddingDimension: number | null;
    visualLinks: Array<{
      visualAssetId: string;
      page: number;
      reason: string;
      score: number;
    }>;
  }>;
  lastQuestion: unknown;
};

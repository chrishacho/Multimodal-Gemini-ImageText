export const pipelinePhases = ["UPLOAD", "PARSE", "CHUNK", "EMBED", "INDEX", "READY"] as const;
export type PipelinePhase = (typeof pipelinePhases)[number];

export const pipelineStepTerminalStates = ["COMPLETED", "FAILED"] as const;

export type ParsedPage = {
  pageNumber: number;
  textContent: string;
  charCount: number;
  tokenEstimate: number;
  metadata?: Record<string, unknown>;
  visualAssets: ParsedVisualAsset[];
};

export type ParsedVisualAsset = {
  type: "EMBEDDED" | "PAGE_SNAPSHOT";
  pageNumber: number;
  storagePath?: string | null;
  width?: number;
  height?: number;
  bbox?: Record<string, unknown> | null;
  sha256?: string | null;
  metadata?: Record<string, unknown>;
};

export type ChunkDraft = {
  order: number;
  pageStart: number;
  pageEnd: number;
  textContent: string;
  sectionTitle?: string;
  positionHint?: Record<string, unknown>;
  tokenCount: number;
};

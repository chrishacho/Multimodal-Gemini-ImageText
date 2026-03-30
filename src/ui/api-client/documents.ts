import type {
  AskResponse,
  ChunkListResponse,
  DocumentDebugResponse,
  ProcessStartResponse,
  ProcessingStatusResponse,
  QuestionHistoryResponse,
  UploadResponse,
} from "@/src/ui/types/api";

type ApiErrorPayload = {
  error: string;
  code: string;
};

async function parseResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let payload: ApiErrorPayload | null = null;
    try {
      payload = (await response.json()) as ApiErrorPayload;
    } catch {
      payload = null;
    }
    throw new Error(payload?.error ?? `Request failed: ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function uploadPdfDocument(file: File): Promise<UploadResponse> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await fetch("/api/documents/upload", {
    method: "POST",
    body: formData,
  });
  return parseResponse<UploadResponse>(response);
}

export async function startDocumentProcessing(documentId: string): Promise<ProcessStartResponse> {
  const response = await fetch(`/api/documents/${documentId}/process`, {
    method: "POST",
  });
  return parseResponse<ProcessStartResponse>(response);
}

export async function getDocumentStatus(documentId: string): Promise<ProcessingStatusResponse> {
  const response = await fetch(`/api/documents/${documentId}/status`, {
    cache: "no-store",
  });
  return parseResponse<ProcessingStatusResponse>(response);
}

export async function askDocumentQuestion(
  documentId: string,
  payload: { question: string; topK?: number; minScore?: number },
): Promise<AskResponse> {
  const response = await fetch(`/api/documents/${documentId}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return parseResponse<AskResponse>(response);
}

export async function getQuestionHistory(documentId: string): Promise<QuestionHistoryResponse> {
  const response = await fetch(`/api/documents/${documentId}/questions`, {
    cache: "no-store",
  });
  return parseResponse<QuestionHistoryResponse>(response);
}

export async function getDocumentChunks(
  documentId: string,
  query: { page?: number; limit?: number; cursor?: string } = {},
): Promise<ChunkListResponse> {
  const params = new URLSearchParams();
  if (query.page) params.set("page", String(query.page));
  if (query.limit) params.set("limit", String(Math.max(1, Math.min(100, query.limit))));
  if (query.cursor) params.set("cursor", query.cursor);
  const response = await fetch(`/api/documents/${documentId}/chunks?${params.toString()}`, {
    cache: "no-store",
  });
  return parseResponse<ChunkListResponse>(response);
}

export async function getDocumentDebug(documentId: string): Promise<DocumentDebugResponse> {
  const response = await fetch(`/api/documents/${documentId}/debug`, {
    cache: "no-store",
  });
  return parseResponse<DocumentDebugResponse>(response);
}

import { z } from "zod";

export const supportedPdfMimeTypes = [
  "application/pdf",
  "application/x-pdf",
  "application/acrobat",
] as const;

export const uploadDocumentResponseSchema = z.object({
  documentId: z.string(),
  originalName: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  status: z.string(),
  createdAt: z.string(),
});

export const processStartResponseSchema = z.object({
  documentId: z.string(),
  pipelineRunId: z.string(),
  status: z.string(),
});

export const chunkListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().optional(),
});

export const askRequestSchema = z.object({
  question: z.string().min(3).max(2000),
  topK: z.coerce.number().int().min(1).max(30).optional(),
  minScore: z.coerce.number().min(0).max(1).optional(),
});

export const evidenceItemSchema = z.object({
  chunkId: z.string(),
  page: z.number().int().positive(),
  quote: z.string(),
  score: z.number().min(0).max(1),
});

export const relatedImageSchema = z.object({
  imageId: z.string(),
  page: z.number().int().positive(),
  path: z.string().nullable(),
});

export const askResponseSchema = z.object({
  answer: z.string(),
  evidence: z.array(evidenceItemSchema),
  pages: z.array(z.number().int().positive()),
  chunkIds: z.array(z.string()),
  relatedImages: z.array(relatedImageSchema),
  confidence: z.number().min(0).max(1),
  notFoundInDocument: z.boolean(),
});

export type UploadDocumentResponse = z.infer<typeof uploadDocumentResponseSchema>;
export type ProcessStartResponse = z.infer<typeof processStartResponseSchema>;
export type AskRequest = z.infer<typeof askRequestSchema>;
export type AskResponse = z.infer<typeof askResponseSchema>;

import path from "node:path";
import { nanoid } from "nanoid";
import { env } from "@/src/config/env";
import { AppError } from "@/src/lib/errors";
import { logger } from "@/src/lib/logger";
import { DocumentRepository } from "@/src/modules/document/infrastructure/document-repository";
import { supportedPdfMimeTypes } from "@/src/modules/shared/domain/contracts";
import { saveBinaryFile } from "@/src/server/storage";

const allowedExtensions = new Set([".pdf"]);

function sanitizeFileName(input: string): string {
  return input.replace(/[^\w.\- ]/g, "_").trim();
}

export type UploadDocumentCommand = {
  file: File;
};

export class UploadDocumentUseCase {
  private readonly repository: DocumentRepository;

  constructor(repository = new DocumentRepository()) {
    this.repository = repository;
  }

  async execute(command: UploadDocumentCommand): Promise<{
    documentId: string;
    originalName: string;
    sizeBytes: number;
    status: "UPLOADED";
    createdAt: string;
  }> {
    const { file } = command;
    const extension = path.extname(file.name).toLowerCase();
    const allowedMime = supportedPdfMimeTypes.includes(file.type as (typeof supportedPdfMimeTypes)[number]);
    if (!allowedMime || !allowedExtensions.has(extension)) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Unsupported file type. Expected PDF, received mime="${file.type}" extension="${extension}"`,
        400,
      );
    }

    const maxUploadBytes = env.MAX_UPLOAD_MB * 1024 * 1024;
    if (file.size > maxUploadBytes) {
      throw new AppError(
        "VALIDATION_ERROR",
        `File exceeds the maximum size of ${env.MAX_UPLOAD_MB}MB`,
        400,
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    const originalName = sanitizeFileName(file.name);
    const storageName = `${Date.now()}-${nanoid(10)}.pdf`;
    const saved = await saveBinaryFile("documents", storageName, bytes);
    const publicId = nanoid(16);

    const document = await this.repository.create({
      publicId,
      originalName,
      mimeType: file.type || "application/pdf",
      sizeBytes: saved.sizeBytes,
      sha256: saved.sha256,
      storagePath: saved.relativePath,
      status: "UPLOADED",
    });

    logger.info("Uploaded PDF document", {
      documentId: document.publicId,
      sizeBytes: document.sizeBytes,
      path: document.storagePath,
    });

    return {
      documentId: document.publicId,
      originalName: document.originalName,
      sizeBytes: document.sizeBytes,
      status: "UPLOADED",
      createdAt: document.createdAt.toISOString(),
    };
  }
}

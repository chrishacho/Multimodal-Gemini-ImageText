import { NextResponse } from "next/server";
import { AppError, ensureError } from "@/src/lib/errors";
import { logger } from "@/src/lib/logger";

export function ok<T>(data: T, init?: ResponseInit): NextResponse<T> {
  return NextResponse.json(data, { status: 200, ...init });
}

export function created<T>(data: T): NextResponse<T> {
  return NextResponse.json(data, { status: 201 });
}

export function accepted<T>(data: T): NextResponse<T> {
  return NextResponse.json(data, { status: 202 });
}

export function handleRouteError(error: unknown): NextResponse<{ error: string; code: string }> {
  if (error instanceof AppError) {
    if (error.status >= 500) {
      logger.error(error.message, { code: error.code, details: error.details });
    } else {
      logger.warn(error.message, { code: error.code, details: error.details });
    }
    return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  }

  const normalized = ensureError(error);
  logger.error(normalized.message, { stack: normalized.stack });
  return NextResponse.json(
    { error: "Unexpected internal error", code: "INTERNAL_ERROR" },
    { status: 500 },
  );
}

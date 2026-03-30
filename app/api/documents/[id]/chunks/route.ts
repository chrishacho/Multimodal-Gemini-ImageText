import { AppError } from "@/src/lib/errors";
import { listDocumentChunks } from "@/src/modules/document/application/chunk-queries";
import { chunkListQuerySchema } from "@/src/modules/shared/domain/contracts";
import { handleRouteError, ok } from "@/src/server/http";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: {
    params: Promise<{ id: string }>;
  },
) {
  try {
    const { id } = await context.params;
    const searchParams = Object.fromEntries(new URL(request.url).searchParams.entries());
    const parsed = chunkListQuerySchema.safeParse(searchParams);
    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", "Invalid chunk query parameters", 400, parsed.error.issues);
    }

    const result = await listDocumentChunks(id, parsed.data);
    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

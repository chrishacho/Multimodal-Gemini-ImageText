import { AppError } from "@/src/lib/errors";
import { askDocumentQuestion } from "@/src/modules/qa/application/ask-document";
import { askRequestSchema } from "@/src/modules/shared/domain/contracts";
import { handleRouteError, ok } from "@/src/server/http";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: {
    params: Promise<{ id: string }>;
  },
) {
  try {
    const { id } = await context.params;
    const payload = await request.json();
    const parsed = askRequestSchema.safeParse(payload);
    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", "Invalid question payload", 400, parsed.error.issues);
    }

    const result = await askDocumentQuestion({
      publicDocumentId: id,
      question: parsed.data.question,
      topK: parsed.data.topK,
      minScore: parsed.data.minScore,
    });

    return ok(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

import { listQuestionHistory } from "@/src/modules/qa/application/question-history";
import { handleRouteError, ok } from "@/src/server/http";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: {
    params: Promise<{ id: string }>;
  },
) {
  try {
    const { id } = await context.params;
    const history = await listQuestionHistory(id);
    return ok(history);
  } catch (error) {
    return handleRouteError(error);
  }
}

import { startDocumentProcessing } from "@/src/modules/pipeline/application/start-processing";
import { accepted, handleRouteError } from "@/src/server/http";

export const runtime = "nodejs";

export async function POST(
  _request: Request,
  context: {
    params: Promise<{ id: string }>;
  },
) {
  try {
    const { id } = await context.params;
    const result = await startDocumentProcessing(id);
    return accepted(result);
  } catch (error) {
    return handleRouteError(error);
  }
}

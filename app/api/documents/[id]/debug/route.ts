import { getDocumentDebug } from "@/src/modules/document/application/chunk-queries";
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
    const debug = await getDocumentDebug(id);
    return ok(debug);
  } catch (error) {
    return handleRouteError(error);
  }
}

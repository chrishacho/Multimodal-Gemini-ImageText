import { getDocumentStatus } from "@/src/modules/document/application/document-queries";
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
    const status = await getDocumentStatus(id);
    return ok(status);
  } catch (error) {
    return handleRouteError(error);
  }
}

import path from "node:path";
import { readFile } from "node:fs/promises";
import mime from "mime-types";
import { AppError } from "@/src/lib/errors";
import { requireDocumentByPublicId } from "@/src/modules/document/application/document-queries";
import { handleRouteError } from "@/src/server/http";
import { prisma } from "@/src/server/prisma";
import { resolveStoragePath } from "@/src/server/storage";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: {
    params: Promise<{ id: string; imageId: string }>;
  },
) {
  try {
    const { id, imageId } = await context.params;
    const document = await requireDocumentByPublicId(id);

    const visual = await prisma.visualAsset.findFirst({
      where: {
        id: imageId,
        documentId: document.id,
      },
      select: {
        storagePath: true,
      },
    });

    if (!visual || !visual.storagePath) {
      throw new AppError("NOT_FOUND", `Image "${imageId}" not found for document "${id}"`, 404);
    }

    const absolutePath = path.resolve(/* turbopackIgnore: true */ process.cwd(), visual.storagePath);
    const storageRoot = resolveStoragePath();
    if (!absolutePath.startsWith(storageRoot)) {
      throw new AppError("BAD_REQUEST", "Resolved image path is outside storage root", 400);
    }

    const bytes = await readFile(absolutePath);
    const contentType = mime.lookup(absolutePath);

    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": typeof contentType === "string" ? contentType : "application/octet-stream",
        "Cache-Control": "private, max-age=3600, stale-while-revalidate=86400",
      },
    });
  } catch (error) {
    return handleRouteError(error);
  }
}

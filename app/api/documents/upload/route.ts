import { AppError } from "@/src/lib/errors";
import { UploadDocumentUseCase } from "@/src/modules/document/application/upload-document";
import { created, handleRouteError } from "@/src/server/http";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File)) {
      throw new AppError("VALIDATION_ERROR", 'Missing "file" field in multipart payload', 400);
    }

    const useCase = new UploadDocumentUseCase();
    const response = await useCase.execute({ file });
    return created(response);
  } catch (error) {
    return handleRouteError(error);
  }
}

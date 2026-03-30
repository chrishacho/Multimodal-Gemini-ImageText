import { prisma } from "@/src/server/prisma";
import { requireDocumentByPublicId } from "@/src/modules/document/application/document-queries";

export async function listQuestionHistory(publicId: string) {
  const document = await requireDocumentByPublicId(publicId);
  const questions = await prisma.question.findMany({
    where: { documentId: document.id },
    include: {
      retrievalHits: {
        include: { chunk: true },
        orderBy: { rank: "asc" },
      },
      groundedAnswer: {
        include: {
          evidences: {
            include: { visualAsset: true },
            orderBy: { createdAt: "asc" },
          },
        },
      },
    },
    orderBy: { askedAt: "desc" },
  });

  return {
    documentId: publicId,
    questions: questions.map((question) => ({
      id: question.id,
      question: question.questionText,
      askedAt: question.askedAt.toISOString(),
      durationMs: question.durationMs,
      topK: question.topK,
      minScore: question.minScore,
      retrievalHits: question.retrievalHits.map((hit) => ({
        rank: hit.rank,
        chunkId: hit.chunkId,
        finalScore: hit.finalScore,
        vectorScore: hit.vectorScore,
        lexicalScore: hit.lexicalScore,
        pageStart: hit.chunk.pageStart,
        pageEnd: hit.chunk.pageEnd,
      })),
      answer: question.groundedAnswer
        ? {
            text: question.groundedAnswer.answerText,
            confidence: question.groundedAnswer.confidence,
            notFoundInDocument: question.groundedAnswer.notFoundInDocument,
            evidences: question.groundedAnswer.evidences.map((evidence) => ({
              chunkId: evidence.chunkId,
              page: evidence.page,
              quote: evidence.quote,
              score: evidence.score,
              visualAssetId: evidence.visualAssetId,
              imagePath: evidence.visualAsset?.storagePath ?? null,
            })),
          }
        : null,
    })),
  };
}

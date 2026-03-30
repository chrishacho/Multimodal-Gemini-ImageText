import { prisma } from "@/src/server/prisma";

export async function resetDatabase(): Promise<void> {
  await prisma.answerEvidence.deleteMany();
  await prisma.groundedAnswer.deleteMany();
  await prisma.retrievalHit.deleteMany();
  await prisma.question.deleteMany();
  await prisma.chunkVisualLink.deleteMany();
  await prisma.chunkEmbedding.deleteMany();
  await prisma.visualAssetEmbedding.deleteMany();
  await prisma.chunk.deleteMany();
  await prisma.visualAsset.deleteMany();
  await prisma.page.deleteMany();
  await prisma.pipelineStep.deleteMany();
  await prisma.pipelineRun.deleteMany();
  await prisma.document.deleteMany();

  try {
    await prisma.$executeRawUnsafe("DELETE FROM chunk_embedding_vec");
  } catch {
    // sqlite-vec table is optional.
  }
}

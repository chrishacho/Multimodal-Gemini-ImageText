import { Prisma } from "@prisma/client";
import { prisma } from "@/src/server/prisma";
import type { ChunkDraft, ParsedPage } from "@/src/modules/pipeline/domain/types";

export async function replaceParsedDocumentContent(documentId: string, pages: ParsedPage[]) {
  await prisma.$transaction(async (tx) => {
    await tx.answerEvidence.deleteMany({
      where: { chunk: { documentId } },
    });
    await tx.retrievalHit.deleteMany({
      where: { chunk: { documentId } },
    });
    await tx.chunkEmbedding.deleteMany({
      where: { chunk: { documentId } },
    });
    await tx.chunkVisualLink.deleteMany({
      where: { chunk: { documentId } },
    });
    await tx.chunk.deleteMany({ where: { documentId } });
    await tx.visualAsset.deleteMany({ where: { documentId } });
    await tx.page.deleteMany({ where: { documentId } });

    for (const page of pages) {
      const createdPage = await tx.page.create({
        data: {
          documentId,
          pageNumber: page.pageNumber,
          textContent: page.textContent,
          charCount: page.charCount,
          tokenEstimate: page.tokenEstimate,
          metadata: page.metadata
            ? (page.metadata as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        },
      });

      if (page.visualAssets.length > 0) {
        await tx.visualAsset.createMany({
          data: page.visualAssets.map((asset) => {
            const base: Prisma.VisualAssetCreateManyInput = {
              documentId,
              pageId: createdPage.id,
              pageNumber: page.pageNumber,
              type: asset.type,
              storagePath: asset.storagePath ?? null,
              width: asset.width ?? null,
              height: asset.height ?? null,
              sha256: asset.sha256 ?? null,
            };
            return {
              ...base,
              bbox: asset.bbox ? (asset.bbox as Prisma.InputJsonValue) : Prisma.JsonNull,
              metadata: asset.metadata
                ? (asset.metadata as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            };
          }),
        });
      }
    }

    await tx.document.update({
      where: { id: documentId },
      data: {
        pageCount: pages.length,
      },
    });
  });
}

export async function saveChunksWithVisualLinks(documentId: string, chunks: ChunkDraft[]) {
  await prisma.$transaction(async (tx) => {
    const createdChunks = [];
    for (const chunk of chunks) {
      const created = await tx.chunk.create({
        data: {
          documentId,
          order: chunk.order,
          pageStart: chunk.pageStart,
          pageEnd: chunk.pageEnd,
          textContent: chunk.textContent,
          sectionTitle: chunk.sectionTitle,
          positionHint: chunk.positionHint
            ? (chunk.positionHint as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          tokenCount: chunk.tokenCount,
        },
      });
      createdChunks.push(created);
    }

    for (const chunk of createdChunks) {
      const matchingVisuals = await tx.visualAsset.findMany({
        where: {
          documentId,
          pageNumber: {
            gte: chunk.pageStart,
            lte: chunk.pageEnd,
          },
        },
      });
      const nearbyVisuals = await tx.visualAsset.findMany({
        where: {
          documentId,
          pageNumber: {
            gte: Math.max(1, chunk.pageStart - 1),
            lte: chunk.pageEnd + 1,
          },
          NOT: {
            pageNumber: {
              gte: chunk.pageStart,
              lte: chunk.pageEnd,
            },
          },
          storagePath: {
            not: null,
          },
        },
      });

      const linkMap = new Map<
        string,
        {
          visualAssetId: string;
          score: number;
          reason: string;
        }
      >();

      for (const visual of matchingVisuals) {
        linkMap.set(visual.id, {
          visualAssetId: visual.id,
          score: visual.type === "EMBEDDED" ? 0.9 : 0.45,
          reason: visual.type === "EMBEDDED" ? "same_page_embedded" : "same_page_snapshot",
        });
      }

      for (const visual of nearbyVisuals) {
        if (linkMap.has(visual.id)) {
          continue;
        }
        linkMap.set(visual.id, {
          visualAssetId: visual.id,
          score: visual.type === "EMBEDDED" ? 0.38 : 0.3,
          reason: "adjacent_page_visual",
        });
      }

      if (linkMap.size > 0) {
        await tx.chunkVisualLink.createMany({
          data: Array.from(linkMap.values()).map((item) => ({
            chunkId: chunk.id,
            visualAssetId: item.visualAssetId,
            score: item.score,
            reason: item.reason,
          })),
        });
      }
    }

    await tx.document.update({
      where: { id: documentId },
      data: {
        chunkCount: chunks.length,
      },
    });
  });
}

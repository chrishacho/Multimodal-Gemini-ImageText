import { prisma } from "@/src/server/prisma";
import { env } from "@/src/config/env";
import { logger } from "@/src/lib/logger";

type VecStatus = "unknown" | "available" | "unavailable";

type VectorRow = {
  chunk_id: string;
  distance: number;
};

class VectorIndexService {
  private status: VecStatus = env.ENABLE_SQLITE_VEC ? "unknown" : "unavailable";
  private dimension: number | null = null;

  private async createTable(dimension: number): Promise<void> {
    await prisma.$executeRawUnsafe(
      `CREATE VIRTUAL TABLE IF NOT EXISTS chunk_embedding_vec USING vec0(
        chunk_embedding_id TEXT PRIMARY KEY,
        document_id TEXT,
        chunk_id TEXT,
        embedding float[${dimension}]
      );`,
    );
    this.dimension = dimension;
    this.status = "available";
  }

  private async rebuildTable(dimension: number): Promise<void> {
    await prisma.$executeRawUnsafe("DROP TABLE IF EXISTS chunk_embedding_vec");
    await this.createTable(dimension);
    logger.info("sqlite-vec index rebuilt due to dimension change", { dimension });
  }

  private async ensureAvailable(dimension: number): Promise<boolean> {
    if (this.status === "unavailable") {
      return false;
    }
    if (this.status === "available") {
      if (this.dimension === dimension) {
        return true;
      }
      try {
        await this.rebuildTable(dimension);
        return true;
      } catch (error) {
        this.status = "unavailable";
        logger.warn("sqlite-vec rebuild failed, fallback mode enabled", {
          error: error instanceof Error ? error.message : "unknown_error",
        });
        return false;
      }
    }

    if (!env.ENABLE_SQLITE_VEC) {
      this.status = "unavailable";
      return false;
    }

    try {
      await this.createTable(dimension);
      logger.info("sqlite-vec enabled", { dimension });
      return true;
    } catch (error) {
      this.status = "unavailable";
      logger.warn("sqlite-vec unavailable, fallback mode enabled", {
        error: error instanceof Error ? error.message : "unknown_error",
      });
      return false;
    }
  }

  async prepareDocumentIndex(documentId: string, dimension: number): Promise<boolean> {
    const available = await this.ensureAvailable(dimension);
    if (!available) {
      return false;
    }
    try {
      await prisma.$executeRawUnsafe(
        "DELETE FROM chunk_embedding_vec WHERE document_id = ?",
        documentId,
      );
      return true;
    } catch (error) {
      this.status = "unavailable";
      logger.warn("sqlite-vec document cleanup failed, fallback mode enabled", {
        error: error instanceof Error ? error.message : "unknown_error",
      });
      return false;
    }
  }

  async upsert(params: {
    chunkEmbeddingId: string;
    documentId: string;
    chunkId: string;
    vector: number[];
  }): Promise<boolean> {
    const available = await this.ensureAvailable(params.vector.length);
    if (!available) {
      return false;
    }
    try {
      const serialized = JSON.stringify(params.vector);
      await prisma.$executeRawUnsafe(
        `INSERT INTO chunk_embedding_vec (chunk_embedding_id, document_id, chunk_id, embedding)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(chunk_embedding_id) DO UPDATE SET
           document_id = excluded.document_id,
           chunk_id = excluded.chunk_id,
           embedding = excluded.embedding`,
        params.chunkEmbeddingId,
        params.documentId,
        params.chunkId,
        serialized,
      );
      return true;
    } catch (error) {
      this.status = "unavailable";
      logger.warn("sqlite-vec upsert failed, switching to fallback mode", {
        error: error instanceof Error ? error.message : "unknown_error",
      });
      return false;
    }
  }

  async search(documentId: string, queryVector: number[], topK: number): Promise<VectorRow[] | null> {
    const available = await this.ensureAvailable(queryVector.length);
    if (!available) {
      return null;
    }
    try {
      const serialized = JSON.stringify(queryVector);
      const rows = (await prisma.$queryRawUnsafe(
        `SELECT chunk_id, distance
         FROM chunk_embedding_vec
         WHERE document_id = ?
           AND embedding MATCH ?
         ORDER BY distance ASC
         LIMIT ?`,
        documentId,
        serialized,
        topK,
      )) as VectorRow[];
      return rows;
    } catch (error) {
      this.status = "unavailable";
      logger.warn("sqlite-vec search failed, switching to fallback mode", {
        error: error instanceof Error ? error.message : "unknown_error",
      });
      return null;
    }
  }

  getStatus(): VecStatus {
    return this.status;
  }
}

export const vectorIndexService = new VectorIndexService();

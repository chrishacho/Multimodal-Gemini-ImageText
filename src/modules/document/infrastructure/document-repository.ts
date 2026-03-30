import { Prisma, type Document, type PrismaClient } from "@prisma/client";
import { prisma } from "@/src/server/prisma";

export class DocumentRepository {
  constructor(private readonly db: PrismaClient = prisma) {}

  create(input: Prisma.DocumentCreateInput): Promise<Document> {
    return this.db.document.create({ data: input });
  }

  findByPublicId(publicId: string): Promise<Document | null> {
    return this.db.document.findUnique({ where: { publicId } });
  }

  findById(id: string): Promise<Document | null> {
    return this.db.document.findUnique({ where: { id } });
  }

  updateStatus(id: string, status: Document["status"]): Promise<Document> {
    return this.db.document.update({ where: { id }, data: { status } });
  }
}

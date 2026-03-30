import { PrismaClient } from "@prisma/client";
import { env } from "@/src/config/env";

declare global {
  var __prisma: PrismaClient | undefined;
}

const prismaClientSingleton = () =>
  new PrismaClient({
    datasourceUrl: env.DATABASE_URL,
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

export const prisma = globalThis.__prisma ?? prismaClientSingleton();

if (env.NODE_ENV !== "production") {
  globalThis.__prisma = prisma;
}

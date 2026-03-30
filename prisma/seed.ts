import { PrismaClient } from "@prisma/client";
import { ensureStorageDirectories } from "@/src/server/storage";

const prisma = new PrismaClient();

async function main() {
  await ensureStorageDirectories();
  const totalDocuments = await prisma.document.count();
  console.log(`Seed check complete. Existing documents: ${totalDocuments}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

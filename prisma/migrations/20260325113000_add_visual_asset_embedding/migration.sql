-- CreateTable
CREATE TABLE "VisualAssetEmbedding" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "visualAssetId" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "dimension" INTEGER NOT NULL,
    "vectorJson" JSONB NOT NULL,
    "norm" REAL NOT NULL,
    "version" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "VisualAssetEmbedding_visualAssetId_fkey" FOREIGN KEY ("visualAssetId") REFERENCES "VisualAsset" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "VisualAssetEmbedding_visualAssetId_key" ON "VisualAssetEmbedding"("visualAssetId");

-- CreateIndex
CREATE INDEX "VisualAssetEmbedding_model_dimension_idx" ON "VisualAssetEmbedding"("model", "dimension");

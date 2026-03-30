"use client";

import Link from "next/link";
import Image from "next/image";
import { Suspense, useEffect, useState } from "react";
import { Card, CardSubtle, CardTitle } from "@/src/ui/components/card";
import { getDocumentChunks } from "@/src/ui/api-client/documents";
import { useDocumentIdFromUrl } from "@/src/ui/hooks/use-document-id";
import type { ChunkListResponse } from "@/src/ui/types/api";

function DocumentChunksPageContent() {
  const documentId = useDocumentIdFromUrl();
  const [data, setData] = useState<ChunkListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!documentId) return;
    getDocumentChunks(documentId, { limit: 100 })
      .then((response) => {
        setData(response);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudieron cargar los chunks"));
  }, [documentId]);

  if (!documentId) {
    return (
      <Card>
        <CardTitle>Documento no especificado</CardTitle>
        <CardSubtle>Abre esta ruta como `/document/[id]/chunks`.</CardSubtle>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold text-neutral-900">Chunks del documento</h1>
          <p className="text-sm text-neutral-600">Vista navegable de metadatos, embeddings y evidencia visual.</p>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/document/${encodeURIComponent(documentId)}/debug`}
            className="rounded-full border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Ver debug
          </Link>
          <Link
            href={`/ask?documentId=${encodeURIComponent(documentId)}`}
            className="rounded-full bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800"
          >
            Ir a ask
          </Link>
        </div>
      </header>

      {error ? (
        <Card className="border-rose-200 bg-rose-50">
          <p className="text-sm font-medium text-rose-700">{error}</p>
        </Card>
      ) : null}

      <Card className="overflow-hidden p-0">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-neutral-200 text-sm">
            <thead className="bg-neutral-50 text-left text-xs uppercase tracking-wide text-neutral-500">
              <tr>
                <th className="px-4 py-3">Orden</th>
                <th className="px-4 py-3">Chunk ID</th>
                <th className="px-4 py-3">Pagina</th>
                <th className="px-4 py-3">Texto</th>
                <th className="px-4 py-3">Metadatos</th>
                <th className="px-4 py-3">Embeddings</th>
                <th className="px-4 py-3">Imagenes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 bg-white">
              {data?.chunks.map((chunk) => (
                <tr key={chunk.id} className="align-top">
                  <td className="px-4 py-3 text-neutral-700">{chunk.order}</td>
                  <td className="px-4 py-3">
                    <code className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs">{chunk.id}</code>
                  </td>
                  <td className="px-4 py-3 text-neutral-700">
                    {chunk.pageStart}-{chunk.pageEnd}
                  </td>
                  <td className="px-4 py-3 text-neutral-600">{chunk.text.slice(0, 220)}...</td>
                  <td className="px-4 py-3 text-xs text-neutral-500">
                    tokens={chunk.tokenCount}
                    <br />
                    section={chunk.section ?? "-"}
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-600">
                    {chunk.embeddingStatus}
                    <br />
                    {chunk.embedding
                      ? `${chunk.embedding.model} (${chunk.embedding.dimension})`
                      : "sin embedding"}
                  </td>
                  <td className="px-4 py-3 text-xs text-neutral-600">
                    {chunk.relatedImages.length}
                    {chunk.relatedImages.length > 0 ? (
                      <div className="mt-1 space-y-2">
                        {chunk.relatedImages.slice(0, 2).map((image) => (
                          <div key={image.imageId}>
                            <div>
                              p{image.page} - {image.type}
                            </div>
                            {image.path ? (
                              <Image
                                src={`/api/documents/${encodeURIComponent(documentId)}/images/${encodeURIComponent(image.imageId)}`}
                                alt={`Referencia visual de la pagina ${image.page}`}
                                className="mt-1 h-14 w-14 rounded border border-neutral-200 object-cover bg-neutral-50"
                                width={56}
                                height={56}
                                unoptimized
                              />
                            ) : null}
                          </div>
                        ))}
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
              {data?.chunks.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-sm text-neutral-500">
                    No hay chunks para este documento.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export default function DocumentChunksPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <CardSubtle>Cargando chunks...</CardSubtle>
        </Card>
      }
    >
      <DocumentChunksPageContent />
    </Suspense>
  );
}

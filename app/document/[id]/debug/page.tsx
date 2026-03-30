"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { Card, CardSubtle, CardTitle } from "@/src/ui/components/card";
import { getDocumentDebug } from "@/src/ui/api-client/documents";
import { useDocumentIdFromUrl } from "@/src/ui/hooks/use-document-id";
import type { DocumentDebugResponse } from "@/src/ui/types/api";

function DocumentDebugPageContent() {
  const documentId = useDocumentIdFromUrl();
  const [data, setData] = useState<DocumentDebugResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!documentId) return;
    getDocumentDebug(documentId)
      .then((result) => {
        setData(result);
        setError(null);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "No se pudo cargar debug"));
  }, [documentId]);

  if (!documentId) {
    return (
      <Card>
        <CardTitle>Falta document ID</CardTitle>
        <CardSubtle>Usa la ruta `/document/[id]/debug`.</CardSubtle>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold text-neutral-900">Debug técnico</h1>
          <p className="text-sm text-neutral-600">
            Tiempos, estados, retrieval y payload de grounded answer para auditoría.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href={`/document/${encodeURIComponent(documentId)}/chunks`}
            className="rounded-full border border-neutral-300 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Ver chunks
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

      {data ? (
        <>
          <section className="grid gap-5 lg:grid-cols-3">
            <Card>
              <CardTitle>Documento</CardTitle>
              <dl className="mt-3 space-y-2 text-sm text-neutral-600">
                <div className="flex justify-between">
                  <dt>ID</dt>
                  <dd className="truncate">{data.document.id}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Status</dt>
                  <dd>{data.document.status}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Páginas</dt>
                  <dd>{data.document.pageCount ?? "-"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Chunks</dt>
                  <dd>{data.document.chunkCount}</dd>
                </div>
              </dl>
            </Card>

            <Card className="lg:col-span-2">
              <CardTitle>Pipeline run</CardTitle>
              <div className="mt-3 space-y-2">
                {data.pipelineRun ? (
                  <>
                    <p className="text-sm text-neutral-600">
                      {data.pipelineRun.id} · {data.pipelineRun.status} · {data.pipelineRun.durationMs ?? "-"} ms
                    </p>
                    {data.pipelineRun.steps.map((step) => (
                      <details key={step.phase} className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                        <summary className="cursor-pointer text-sm font-medium text-neutral-800">
                          {step.phase} · {step.status}
                        </summary>
                        <pre className="mt-2 overflow-auto rounded-md bg-neutral-900 p-2 text-[11px] text-neutral-100">
                          {JSON.stringify(step, null, 2)}
                        </pre>
                      </details>
                    ))}
                  </>
                ) : (
                  <CardSubtle>No existe pipeline run aún.</CardSubtle>
                )}
              </div>
            </Card>
          </section>

          <Card>
            <CardTitle>Prompt/Answer trace (última pregunta)</CardTitle>
            <div className="mt-3 rounded-lg border border-neutral-200 bg-neutral-50 p-3">
              <pre className="overflow-auto text-xs text-neutral-700">{JSON.stringify(data.lastQuestion, null, 2)}</pre>
            </div>
          </Card>

          <Card>
            <CardTitle>Pages</CardTitle>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {data.pages.map((page) => (
                <div key={page.pageNumber} className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs text-neutral-600">
                  <p className="font-semibold text-neutral-800">Página {page.pageNumber}</p>
                  <p>chars: {page.charCount}</p>
                  <p>tokens: {page.tokenEstimate}</p>
                </div>
              ))}
            </div>
          </Card>
        </>
      ) : (
        <Card>
          <CardSubtle>Cargando detalle técnico...</CardSubtle>
        </Card>
      )}
    </div>
  );
}

export default function DocumentDebugPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <CardSubtle>Cargando debug...</CardSubtle>
        </Card>
      }
    >
      <DocumentDebugPageContent />
    </Suspense>
  );
}

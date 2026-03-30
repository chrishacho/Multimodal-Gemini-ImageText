"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { ArrowRight, RotateCw } from "lucide-react";
import { Card, CardSubtle, CardTitle } from "@/src/ui/components/card";
import { PipelineStepper } from "@/src/ui/components/pipeline-stepper";
import { StatusChip } from "@/src/ui/components/status-chip";
import { getDocumentChunks } from "@/src/ui/api-client/documents";
import { useDocumentIdFromUrl } from "@/src/ui/hooks/use-document-id";
import { useProcessingStatus } from "@/src/ui/hooks/use-processing-status";
import { sortPipelineSteps } from "@/src/ui/lib/pipeline-order";
import type { ChunkListResponse } from "@/src/ui/types/api";

function runStatusToChip(status: string): "success" | "warning" | "danger" | "neutral" | "running" {
  if (status === "COMPLETED" || status === "READY") return "success";
  if (status === "FAILED") return "danger";
  if (status === "RUNNING" || status === "PROCESSING") return "running";
  return "neutral";
}

function ProcessingPageContent() {
  const documentId = useDocumentIdFromUrl();
  const { data, loading, error, refresh } = useProcessingStatus(documentId);
  const [chunkSnapshot, setChunkSnapshot] = useState<ChunkListResponse | null>(null);
  const [chunkError, setChunkError] = useState<string | null>(null);

  useEffect(() => {
    if (!documentId) return;
    getDocumentChunks(documentId, { limit: 12 })
      .then((value) => {
        setChunkSnapshot(value);
        setChunkError(null);
      })
      .catch((err) => setChunkError(err instanceof Error ? err.message : "No se pudieron cargar chunks"));
  }, [documentId, data?.chunkCount, data?.status]);

  if (!documentId) {
    return (
      <Card className="mx-auto max-w-3xl">
        <CardTitle>Falta `documentId`</CardTitle>
        <CardSubtle>
          Abre esta ruta con <code>?documentId=...</code> despues de subir un documento.
        </CardSubtle>
        <Link href="/upload" className="mt-3 inline-block text-sm font-semibold text-sky-700 hover:text-sky-800">
          Ir a upload
        </Link>
      </Card>
    );
  }

  const steps = data?.latestRun?.steps ?? [];
  const orderedSteps = sortPipelineSteps(steps);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold text-neutral-900">Processing</h1>
          <p className="mt-1 text-sm text-neutral-600">Trazabilidad completa del pipeline documental.</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void refresh()}
            className="inline-flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            <RotateCw size={14} className={loading ? "animate-spin" : ""} />
            Actualizar
          </button>
          <Link
            href={`/ask?documentId=${encodeURIComponent(documentId)}`}
            className="inline-flex items-center gap-2 rounded-full bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800"
          >
            Ir a preguntas
            <ArrowRight size={14} />
          </Link>
          <Link
            href={`/document/${encodeURIComponent(documentId)}/chunks`}
            className="inline-flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            Ver chunks
          </Link>
          <Link
            href={`/document/${encodeURIComponent(documentId)}/debug`}
            className="inline-flex items-center gap-2 rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
          >
            Ver debug
          </Link>
        </div>
      </header>

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusChip label={data?.status ?? "UNKNOWN"} status={runStatusToChip(data?.status ?? "UNKNOWN")} />
          <span className="text-xs text-neutral-500">Documento: {documentId}</span>
        </div>
        {orderedSteps.length > 0 ? (
          <PipelineStepper steps={orderedSteps} />
        ) : (
          <CardSubtle>Aun no hay fases registradas.</CardSubtle>
        )}
      </Card>

      <section className="grid gap-5 lg:grid-cols-3">
        <Card>
          <CardTitle>Resumen</CardTitle>
          <dl className="mt-3 space-y-2 text-sm text-neutral-600">
            <div className="flex justify-between">
              <dt>Paginas</dt>
              <dd>{data?.pageCount ?? "-"}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Chunks</dt>
              <dd>{data?.chunkCount ?? 0}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Run status</dt>
              <dd>{data?.latestRun?.status ?? "-"}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Duracion</dt>
              <dd>{data?.latestRun?.durationMs ? `${data.latestRun.durationMs} ms` : "-"}</dd>
            </div>
          </dl>
        </Card>

        <Card className="lg:col-span-2">
          <CardTitle>Timeline tecnica</CardTitle>
          <div className="mt-3 space-y-2">
            {orderedSteps.map((step) => (
              <details key={step.phase} className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                <summary className="cursor-pointer text-sm font-medium text-neutral-800">
                  {step.phase} - {step.status}
                </summary>
                <div className="mt-2 grid gap-2 text-xs text-neutral-600 sm:grid-cols-2">
                  <div>Inicio: {step.startedAt ?? "-"}</div>
                  <div>Fin: {step.finishedAt ?? "-"}</div>
                  <div>Duracion: {step.durationMs ?? "-"} ms</div>
                  <div>Error: {step.errorMessage ?? "-"}</div>
                </div>
                {step.metadata ? (
                  <pre className="mt-2 overflow-auto rounded-md bg-neutral-900 p-2 text-[11px] text-neutral-100">
                    {JSON.stringify(step.metadata, null, 2)}
                  </pre>
                ) : null}
              </details>
            ))}
          </div>
        </Card>
      </section>

      <Card>
        <CardTitle>Chunks generados (snapshot)</CardTitle>
        {chunkError ? <p className="mt-3 text-sm text-rose-600">{chunkError}</p> : null}
        <div className="mt-3 space-y-3">
          {chunkSnapshot?.chunks.map((chunk) => (
            <details key={chunk.id} className="rounded-xl border border-neutral-200 p-3">
              <summary className="cursor-pointer text-sm font-medium text-neutral-800">
                #{chunk.order} - p{chunk.pageStart}-{chunk.pageEnd} - {chunk.embeddingStatus}
              </summary>
              <p className="mt-2 text-sm leading-6 text-neutral-600">{chunk.text.slice(0, 420)}...</p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs text-neutral-500">
                <span>ID: {chunk.id}</span>
                <span>tokens: {chunk.tokenCount}</span>
                <span>section: {chunk.section ?? "-"}</span>
                <span>images: {chunk.relatedImages.length}</span>
              </div>
            </details>
          ))}
          {chunkSnapshot?.chunks.length === 0 ? (
            <p className="text-sm text-neutral-500">Aun no hay chunks disponibles.</p>
          ) : null}
        </div>
      </Card>

      {error ? (
        <Card className="border-rose-200 bg-rose-50">
          <p className="text-sm font-medium text-rose-700">{error}</p>
        </Card>
      ) : null}
    </div>
  );
}

export default function ProcessingPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <CardSubtle>Cargando estado del pipeline...</CardSubtle>
        </Card>
      }
    >
      <ProcessingPageContent />
    </Suspense>
  );
}

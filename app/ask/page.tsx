"use client";

import Image from "next/image";
import Link from "next/link";
import { FormEvent, Suspense, useEffect, useMemo, useState } from "react";
import { AlertCircle, ChevronDown, ChevronUp, SendHorizonal } from "lucide-react";
import { Card, CardSubtle, CardTitle } from "@/src/ui/components/card";
import { StatusChip } from "@/src/ui/components/status-chip";
import {
  askDocumentQuestion,
  getDocumentStatus,
  getDocumentChunks,
  getQuestionHistory,
} from "@/src/ui/api-client/documents";
import { useDocumentIdFromUrl } from "@/src/ui/hooks/use-document-id";
import type { AskResponse, ChunkListResponse, QuestionHistoryResponse } from "@/src/ui/types/api";

function AskPageContent() {
  const documentId = useDocumentIdFromUrl();
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [response, setResponse] = useState<AskResponse | null>(null);
  const [resultsOpen, setResultsOpen] = useState(false);
  const [zoomedImage, setZoomedImage] = useState<{ imageId: string; page: number } | null>(null);
  const [documentName, setDocumentName] = useState<string | null>(null);
  const [history, setHistory] = useState<QuestionHistoryResponse | null>(null);
  const [chunks, setChunks] = useState<ChunkListResponse | null>(null);

  useEffect(() => {
    if (!documentId) return;
    void Promise.all([
      getQuestionHistory(documentId),
      getDocumentChunks(documentId, { limit: 100 }),
      getDocumentStatus(documentId),
    ])
      .then(([historyData, chunkData, statusData]) => {
        setHistory(historyData);
        setChunks(chunkData);
        setDocumentName(statusData.originalName);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Error cargando contexto de preguntas");
        setDocumentName(null);
      });
  }, [documentId]);

  const chunkMap = useMemo(() => {
    const map = new Map<string, ChunkListResponse["chunks"][number]>();
    chunks?.chunks.forEach((chunk) => map.set(chunk.id, chunk));
    return map;
  }, [chunks]);

  const visibleImages = useMemo(() => {
    return response?.relatedImages.filter((image) => Boolean(image.path)) ?? [];
  }, [response]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!documentId || !question.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const result = await askDocumentQuestion(documentId, { question });
      setResponse(result);
      setResultsOpen(false);
      setZoomedImage(null);
      const updatedHistory = await getQuestionHistory(documentId);
      setHistory(updatedHistory);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al preguntar al documento");
    } finally {
      setLoading(false);
    }
  }

  if (!documentId) {
    return (
      <Card className="mx-auto max-w-3xl">
        <CardTitle>Falta `documentId`</CardTitle>
        <CardSubtle>
          Abre esta vista con <code>?documentId=...</code> desde Processing o Upload.
        </CardSubtle>
        <Link href="/upload" className="mt-3 inline-block text-sm font-semibold text-sky-700">
          Ir a upload
        </Link>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold text-neutral-900">Preguntar al documento</h1>
        <p className="text-sm text-neutral-600">
          El sistema responde solo con evidencia del PDF. Si no hay soporte suficiente, lo indica de forma explicita.
        </p>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/processing?documentId=${encodeURIComponent(documentId)}`}
            className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Volver a processing
          </Link>
          <Link
            href={`/document/${encodeURIComponent(documentId)}/chunks`}
            className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Ver chunks
          </Link>
          <Link
            href={`/document/${encodeURIComponent(documentId)}/debug`}
            className="rounded-full border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
          >
            Ver debug
          </Link>
        </div>
      </header>

      <Card className="space-y-4">
        <form onSubmit={onSubmit} className="space-y-3">
          <label className="block text-sm font-medium text-neutral-800">Pregunta</label>
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Ejemplo: Que conclusiones presenta el documento sobre ...?"
            className="min-h-28 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 outline-none ring-sky-200 transition focus:ring-4"
          />
          <div className="flex items-center justify-between">
            <p className="text-xs text-neutral-500">Documento: {documentName ?? documentId}</p>
            <button
              type="submit"
              disabled={loading || question.trim().length < 3}
              className="inline-flex items-center gap-2 rounded-full bg-neutral-900 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-400"
            >
              <SendHorizonal size={14} />
              {loading ? "Consultando..." : "Preguntar"}
            </button>
          </div>
        </form>
      </Card>

      {response ? (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusChip
              label={response.notFoundInDocument ? "No encontrado en documento" : "Respuesta grounded"}
              status={response.notFoundInDocument ? "warning" : "success"}
            />
            <span className="text-xs text-neutral-500">Confianza: {(response.confidence * 100).toFixed(1)}%</span>
          </div>
          <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-5">
            <p className="text-base leading-8 whitespace-pre-wrap text-neutral-900">{response.answer}</p>
            <p className="mt-3 text-xs text-neutral-500">
              {visibleImages.length > 0
                ? `${visibleImages.length} referencia(s) visual(es) validada(s) para ${response.pages.length} pagina(s) citada(s).`
                : "No hay referencias visuales validadas para esta respuesta."}
              {response.pages.length > visibleImages.length
                ? " Algunas paginas citadas solo tienen soporte textual."
                : ""}
            </p>
            {visibleImages.length > 0 ? (
              <div className={`mt-4 grid gap-3 ${visibleImages.length === 1 ? "max-w-md grid-cols-1" : "max-w-4xl grid-cols-1 sm:grid-cols-2"}`}>
                {visibleImages.map((image) => (
                  <button
                    key={image.imageId}
                    type="button"
                    onClick={() => setZoomedImage({ imageId: image.imageId, page: image.page })}
                    className="w-full rounded-xl border border-neutral-200 bg-white p-0 text-left"
                  >
                    <div className="relative h-56 w-full">
                      <Image
                        src={`/api/documents/${encodeURIComponent(documentId)}/images/${encodeURIComponent(image.imageId)}`}
                        alt={`Imagen de apoyo de la pagina ${image.page}`}
                        className="rounded-xl object-contain"
                        fill
                        unoptimized
                      />
                    </div>
                    <p className="px-3 py-2 text-xs text-neutral-500">Pagina {image.page}</p>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="rounded-xl border border-neutral-200 bg-white p-3">
            <button
              type="button"
              onClick={() => setResultsOpen((current) => !current)}
              className="inline-flex items-center gap-2 rounded-full border border-neutral-300 px-4 py-2 text-sm font-semibold text-neutral-800 hover:bg-neutral-50"
            >
              Resultados
              {resultsOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
            </button>
            {resultsOpen ? (
              <div className="mt-4 grid gap-4 lg:grid-cols-2">
                <Card className="border-neutral-200 bg-neutral-50">
                  <CardTitle>Evidencia usada</CardTitle>
                  <div className="mt-3 space-y-3">
                    {response.evidence.map((item, index) => (
                      <div key={`${item.chunkId}-${item.page}-${index}`} className="rounded-lg border border-neutral-200 bg-white p-3">
                        <p className="text-xs text-neutral-500">
                          chunk {item.chunkId} - p{item.page} - score {item.score.toFixed(3)}
                        </p>
                        <p className="mt-1 text-sm text-neutral-700">{item.quote}</p>
                        {chunkMap.get(item.chunkId) ? (
                          <p className="mt-1 text-xs text-neutral-500">
                            Contexto chunk: {chunkMap.get(item.chunkId)?.text.slice(0, 180)}...
                          </p>
                        ) : null}
                      </div>
                    ))}
                    {response.evidence.length === 0 ? (
                      <p className="text-sm text-neutral-500">No hay evidencia recuperada.</p>
                    ) : null}
                  </div>
                </Card>

                <Card className="border-neutral-200 bg-neutral-50">
                  <CardTitle>Referencias visuales</CardTitle>
                  <div className="mt-3 space-y-2 text-sm text-neutral-600">
                    {response.relatedImages.map((image) => (
                      <div key={image.imageId} className="rounded-lg border border-neutral-200 bg-white p-3">
                        <p className="text-xs text-neutral-500">imageId: {image.imageId}</p>
                        <p>Page: {image.page}</p>
                        {image.path ? (
                          <Image
                            src={`/api/documents/${encodeURIComponent(documentId)}/images/${encodeURIComponent(image.imageId)}`}
                            alt={`Referencia visual de la pagina ${image.page}`}
                            className="mt-2 h-28 w-full rounded-md border border-neutral-200 object-contain bg-neutral-50"
                            width={720}
                            height={280}
                            unoptimized
                          />
                        ) : null}
                        <p className="truncate text-xs text-neutral-500">Path: {image.path ?? "null"}</p>
                      </div>
                    ))}
                    {response.relatedImages.length === 0 ? (
                      <p className="text-sm text-neutral-500">No hay imagenes asociadas a esta respuesta.</p>
                    ) : null}
                  </div>
                </Card>
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}

      <Card>
        <CardTitle>Historial</CardTitle>
        <div className="mt-3 space-y-3">
          {history?.questions.map((item) => (
            <details key={item.id} className="rounded-xl border border-neutral-200 p-3">
              <summary className="cursor-pointer text-sm font-medium text-neutral-800">{item.question}</summary>
              <div className="mt-2 space-y-2 text-xs text-neutral-600">
                <p>
                  {item.askedAt} - topK={item.topK} - minScore={item.minScore}
                </p>
                <p>{item.answer?.text ?? "Sin respuesta persistida"}</p>
                <p>Hits: {item.retrievalHits.map((hit) => `${hit.rank}:${hit.chunkId}`).join(" | ") || "-"}</p>
              </div>
            </details>
          ))}
          {history?.questions.length === 0 ? (
            <p className="text-sm text-neutral-500">Todavia no hay preguntas para este documento.</p>
          ) : null}
        </div>
      </Card>

      {error ? (
        <Card className="border-rose-200 bg-rose-50">
          <div className="flex items-start gap-2">
            <AlertCircle className="text-rose-600" size={16} />
            <p className="text-sm text-rose-700">{error}</p>
          </div>
        </Card>
      ) : null}

      {zoomedImage ? (
        <div
          role="button"
          tabIndex={0}
          aria-label="Cerrar imagen ampliada"
          onClick={() => setZoomedImage(null)}
          onKeyDown={(event) => {
            if (event.key === "Escape" || event.key === "Enter" || event.key === " ") {
              setZoomedImage(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div
            className="relative h-full w-full max-w-6xl"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            role="presentation"
          >
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              className="absolute right-2 top-2 z-10 rounded-full bg-white/90 px-3 py-1 text-sm font-semibold text-neutral-900 hover:bg-white"
            >
              Cerrar
            </button>
            <Image
              src={`/api/documents/${encodeURIComponent(documentId)}/images/${encodeURIComponent(zoomedImage.imageId)}`}
              alt={`Imagen ampliada de la pagina ${zoomedImage.page}`}
              fill
              className="object-contain"
              unoptimized
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function AskPage() {
  return (
    <Suspense
      fallback={
        <Card>
          <CardSubtle>Cargando vista de preguntas...</CardSubtle>
        </Card>
      }
    >
      <AskPageContent />
    </Suspense>
  );
}

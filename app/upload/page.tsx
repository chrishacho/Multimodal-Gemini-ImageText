"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2, Trash2, UploadCloud } from "lucide-react";
import { Card, CardSubtle, CardTitle } from "@/src/ui/components/card";
import { uploadPdfDocument, startDocumentProcessing } from "@/src/ui/api-client/documents";
import { writeActiveDocumentId } from "@/src/ui/lib/active-document";

const maxUploadMb = 25;

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function UploadPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "uploading" | "processing" | "done">("idle");

  const isValidPdf = useMemo(() => {
    if (!file) return false;
    return file.type.includes("pdf") || file.name.toLowerCase().endsWith(".pdf");
  }, [file]);

  const isWithinSize = useMemo(() => {
    if (!file) return true;
    return file.size <= maxUploadMb * 1024 * 1024;
  }, [file]);

  const canSubmit = file && isValidPdf && isWithinSize && status === "idle";

  async function handleSubmit() {
    if (!file) return;
    setError(null);
    try {
      setStatus("uploading");
      const uploaded = await uploadPdfDocument(file);
      writeActiveDocumentId(uploaded.documentId);
      setStatus("processing");
      await startDocumentProcessing(uploaded.documentId);
      setStatus("done");
      router.push(`/processing?documentId=${encodeURIComponent(uploaded.documentId)}`);
    } catch (err) {
      setStatus("idle");
      setError(err instanceof Error ? err.message : "No se pudo subir/procesar el archivo");
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-3xl font-semibold text-neutral-900">Subir documento</h1>
        <p className="text-sm text-neutral-600">
          Carga un PDF digital, valida tamaño/tipo y arranca el pipeline trazable.
        </p>
      </header>

      <Card
        className={`transition ${dragActive ? "border-sky-300 bg-sky-50/60" : "border-neutral-200"}`}
      >
        <label
          className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-neutral-300 p-10 text-center hover:border-sky-300 hover:bg-sky-50/40"
          onDragOver={(event) => {
            event.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragActive(false);
            const dropped = event.dataTransfer.files?.[0];
            if (dropped) {
              setFile(dropped);
            }
          }}
        >
          <UploadCloud className="text-sky-600" size={32} />
          <div>
            <p className="text-sm font-semibold text-neutral-900">Arrastra un PDF o selecciónalo</p>
            <p className="mt-1 text-xs text-neutral-500">Máximo {maxUploadMb}MB</p>
          </div>
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          />
        </label>
      </Card>

      {file ? (
        <Card className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle>{file.name}</CardTitle>
              <CardSubtle>
                {formatBytes(file.size)} · {file.type || "application/pdf"}
              </CardSubtle>
            </div>
            <button
              type="button"
              onClick={() => {
                if (status === "idle") {
                  setFile(null);
                  setError(null);
                }
              }}
              disabled={status !== "idle"}
              className="inline-flex items-center gap-2 rounded-full border border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Trash2 size={14} />
              Quitar
            </button>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <span
              className={`rounded-full px-2.5 py-1 font-medium ${
                isValidPdf ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
              }`}
            >
              {isValidPdf ? "Tipo válido" : "Tipo no válido"}
            </span>
            <span
              className={`rounded-full px-2.5 py-1 font-medium ${
                isWithinSize ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
              }`}
            >
              {isWithinSize ? "Tamaño válido" : "Supera límite"}
            </span>
          </div>

          <button
            type="button"
            onClick={() => void handleSubmit()}
            disabled={!canSubmit}
            className="inline-flex items-center gap-2 rounded-full bg-neutral-900 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:bg-neutral-400"
          >
            {status === "uploading" || status === "processing" ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                {status === "uploading" ? "Subiendo..." : "Iniciando proceso..."}
              </>
            ) : (
              <>
                <FileUp size={16} />
                Subir y comenzar procesamiento
              </>
            )}
          </button>
        </Card>
      ) : null}

      {error ? (
        <Card className="border-rose-200 bg-rose-50">
          <p className="text-sm font-medium text-rose-700">{error}</p>
        </Card>
      ) : null}
    </div>
  );
}

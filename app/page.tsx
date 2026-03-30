import Link from "next/link";
import { ArrowRight, FileSearch2, Layers3, Sparkles } from "lucide-react";
import { Card, CardSubtle, CardTitle } from "@/src/ui/components/card";

export default function Home() {
  return (
    <div className="space-y-12 py-8">
      <section className="grid gap-10 lg:grid-cols-[1.3fr_1fr]">
        <div className="rounded-3xl border border-neutral-200 bg-gradient-to-br from-white via-white to-sky-50 p-8 shadow-[0_25px_60px_rgba(15,23,42,0.08)]">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-sky-100 bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
            <Sparkles size={14} />
            RAG multimodal con trazabilidad completa
          </div>
          <h1 className="max-w-2xl text-4xl font-semibold leading-tight text-neutral-900 sm:text-5xl">
            Haz preguntas a tus PDFs con evidencia real, páginas y chunks visibles.
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-neutral-600">
            Sube un documento, procesa texto e imágenes, genera embeddings de Gemini y consulta solo con
            información grounded en el PDF.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/upload"
              className="inline-flex items-center gap-2 rounded-full bg-neutral-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800"
            >
              Empezar ahora
              <ArrowRight size={16} />
            </Link>
            <Link
              href="/ask"
              className="rounded-full border border-neutral-300 bg-white px-5 py-3 text-sm font-semibold text-neutral-700 transition hover:border-neutral-400 hover:text-neutral-900"
            >
              Ir a preguntas
            </Link>
          </div>
        </div>

        <Card className="space-y-5">
          <CardTitle>Pipeline visible de punta a punta</CardTitle>
          <ul className="space-y-3 text-sm text-neutral-600">
            <li className="flex items-start gap-2">
              <FileSearch2 className="mt-0.5 text-sky-600" size={16} />
              Upload y parsing por página con referencias visuales.
            </li>
            <li className="flex items-start gap-2">
              <Layers3 className="mt-0.5 text-sky-600" size={16} />
              Chunking semántico, embeddings e indexación en SQLite.
            </li>
            <li className="flex items-start gap-2">
              <Sparkles className="mt-0.5 text-sky-600" size={16} />
              Respuesta grounded con evidencia y fallback anti-alucinación.
            </li>
          </ul>
          <CardSubtle>
            Rutas técnicas incluidas: <code>/processing</code>, <code>/document/[id]/chunks</code>,{" "}
            <code>/document/[id]/debug</code>.
          </CardSubtle>
        </Card>
      </section>
    </div>
  );
}

import { clsx } from "clsx";
import { sortPipelineSteps } from "@/src/ui/lib/pipeline-order";
import type { PipelineStep } from "@/src/ui/types/api";

const phaseLabels: Record<string, string> = {
  UPLOAD: "Upload",
  PARSE: "Parse PDF",
  CHUNK: "Chunking",
  EMBED: "Embeddings",
  INDEX: "Indexacion",
  READY: "Listo",
};

function stateColor(status: string) {
  switch (status) {
    case "COMPLETED":
      return "bg-emerald-500";
    case "RUNNING":
      return "bg-sky-500 animate-pulse";
    case "FAILED":
      return "bg-rose-500";
    default:
      return "bg-neutral-300";
  }
}

export function PipelineStepper({ steps }: { steps: PipelineStep[] }) {
  const orderedSteps = sortPipelineSteps(steps);

  return (
    <ol className="grid gap-3 md:grid-cols-6">
      {orderedSteps.map((step) => (
        <li
          key={step.phase}
          className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 shadow-sm transition hover:border-neutral-300"
        >
          <div className="mb-2 flex items-center gap-2">
            <span className={clsx("h-2.5 w-2.5 rounded-full", stateColor(step.status))} />
            <span className="text-xs font-semibold uppercase tracking-wide text-neutral-700">
              {phaseLabels[step.phase] ?? step.phase}
            </span>
          </div>
          <p className="text-xs text-neutral-600">{step.status}</p>
          {step.durationMs !== null ? (
            <p className="mt-1 text-xs text-neutral-500">{step.durationMs} ms</p>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

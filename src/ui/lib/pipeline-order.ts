import type { PipelineStep } from "@/src/ui/types/api";

export const PIPELINE_EXECUTION_ORDER = ["UPLOAD", "PARSE", "CHUNK", "EMBED", "INDEX", "READY"] as const;

const phaseIndex = new Map<string, number>(PIPELINE_EXECUTION_ORDER.map((phase, index) => [phase, index]));

export function sortPipelineSteps<T extends Pick<PipelineStep, "phase">>(steps: T[]): T[] {
  return steps
    .map((step, index) => ({
      step,
      index,
      order: phaseIndex.get(step.phase) ?? Number.MAX_SAFE_INTEGER,
    }))
    .sort((a, b) => {
      if (a.order !== b.order) {
        return a.order - b.order;
      }
      return a.index - b.index;
    })
    .map((item) => item.step);
}

import type { PipelinePhase, PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { prisma } from "@/src/server/prisma";

type Tx = PrismaClient;

export async function createPipelineRun(documentId: string, db: Tx = prisma) {
  const now = new Date();
  const run = await db.pipelineRun.create({
    data: {
      documentId,
      status: "RUNNING",
      startedAt: now,
      steps: {
        create: [
          {
            phase: "UPLOAD",
            status: "COMPLETED",
            startedAt: now,
            finishedAt: now,
            durationMs: 0,
            metadata: { source: "upload_endpoint" },
          },
          { phase: "PARSE", status: "PENDING" },
          { phase: "CHUNK", status: "PENDING" },
          { phase: "EMBED", status: "PENDING" },
          { phase: "INDEX", status: "PENDING" },
          { phase: "READY", status: "PENDING" },
        ],
      },
    },
    include: { steps: true },
  });
  return run;
}

export async function startPipelineStep(
  pipelineRunId: string,
  phase: PipelinePhase,
  db: Tx = prisma,
) {
  return db.pipelineStep.update({
    where: { pipelineRunId_phase: { pipelineRunId, phase } },
    data: {
      status: "RUNNING",
      startedAt: new Date(),
      finishedAt: null,
      durationMs: null,
      errorMessage: null,
    },
  });
}

export async function completePipelineStep(
  pipelineRunId: string,
  phase: PipelinePhase,
  metadata?: Record<string, unknown>,
  db: Tx = prisma,
) {
  const step = await db.pipelineStep.findUnique({
    where: { pipelineRunId_phase: { pipelineRunId, phase } },
    select: { startedAt: true },
  });
  const finishedAt = new Date();

  return db.pipelineStep.update({
    where: { pipelineRunId_phase: { pipelineRunId, phase } },
    data: {
      status: "COMPLETED",
      finishedAt,
      durationMs: step?.startedAt ? finishedAt.getTime() - step.startedAt.getTime() : null,
      metadata: metadata ? (metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
    },
  });
}

export async function failPipelineStep(
  pipelineRunId: string,
  phase: PipelinePhase,
  errorMessage: string,
  metadata?: Record<string, unknown>,
  db: Tx = prisma,
) {
  const step = await db.pipelineStep.findUnique({
    where: { pipelineRunId_phase: { pipelineRunId, phase } },
    select: { startedAt: true },
  });
  const finishedAt = new Date();

  return db.pipelineStep.update({
    where: { pipelineRunId_phase: { pipelineRunId, phase } },
    data: {
      status: "FAILED",
      finishedAt,
      durationMs: step?.startedAt ? finishedAt.getTime() - step.startedAt.getTime() : null,
      errorMessage,
      metadata: metadata ? (metadata as Prisma.InputJsonValue) : Prisma.JsonNull,
    },
  });
}

export async function completePipelineRun(
  pipelineRunId: string,
  status: "COMPLETED" | "FAILED",
  error?: { code: string; message: string },
  db: Tx = prisma,
) {
  const run = await db.pipelineRun.findUnique({
    where: { id: pipelineRunId },
    select: { startedAt: true },
  });
  const finishedAt = new Date();
  return db.pipelineRun.update({
    where: { id: pipelineRunId },
    data: {
      status,
      finishedAt,
      durationMs: run?.startedAt ? finishedAt.getTime() - run.startedAt.getTime() : null,
      errorCode: error?.code ?? null,
      errorMessage: error?.message ?? null,
    },
  });
}

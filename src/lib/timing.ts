export async function withTiming<T>(
  fn: () => Promise<T>,
): Promise<{ result: T; durationMs: number }> {
  const start = Date.now();
  const result = await fn();
  return { result, durationMs: Date.now() - start };
}

export function durationMs(startedAt?: Date | null, finishedAt?: Date | null): number | null {
  if (!startedAt || !finishedAt) {
    return null;
  }
  return finishedAt.getTime() - startedAt.getTime();
}

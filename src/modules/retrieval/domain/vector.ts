export function toFloat32Array(values: number[]): Float32Array {
  return Float32Array.from(values);
}

export function float32ToBytes(values: number[]): Uint8Array {
  const array = Float32Array.from(values);
  const copied = array.buffer.slice(0) as ArrayBuffer;
  return new Uint8Array(copied);
}

export function bufferToFloat32(buffer: Buffer): number[] {
  return Array.from(new Float32Array(buffer.buffer, buffer.byteOffset, buffer.length / 4));
}

export function l2Norm(values: number[]): number {
  const sum = values.reduce((acc, current) => acc + current * current, 0);
  return Math.sqrt(sum);
}

export function normalizeL2(values: number[]): number[] {
  const norm = l2Norm(values);
  if (norm === 0) {
    return values;
  }
  return values.map((value) => value / norm);
}

export function cosineSimilarity(
  left: number[],
  right: number[],
  leftNorm?: number,
  rightNorm?: number,
): number {
  if (left.length === 0 || right.length === 0 || left.length !== right.length) {
    return 0;
  }
  const dot = left.reduce((acc, value, index) => acc + value * right[index], 0);
  const denominator = (leftNorm ?? l2Norm(left)) * (rightNorm ?? l2Norm(right));
  if (denominator === 0) {
    return 0;
  }
  return dot / denominator;
}

export function lexicalCoverage(question: string, chunk: string): number {
  const tokenize = (text: string) =>
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((token) => token.length > 2);

  const qTokens = new Set(tokenize(question));
  const chunkTokens = new Set(tokenize(chunk));

  if (qTokens.size === 0 || chunkTokens.size === 0) {
    return 0;
  }

  let overlap = 0;
  qTokens.forEach((token) => {
    if (chunkTokens.has(token)) {
      overlap += 1;
    }
  });

  return overlap / qTokens.size;
}

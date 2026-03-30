import type { ChunkDraft, ParsedPage } from "@/src/modules/pipeline/domain/types";

export type ChunkingOptions = {
  targetTokens?: number;
  overlapWords?: number;
  minTokens?: number;
};

const defaultOptions: Required<ChunkingOptions> = {
  targetTokens: 220,
  overlapWords: 45,
  minTokens: 40,
};

type Segment = {
  text: string;
  pageNumber: number;
  sectionTitle?: string;
};

function estimateTokens(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.ceil(words * 1.35);
}

function isLikelyHeading(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 120) {
    return false;
  }

  if (/^\d+(\.\d+)*\s+[A-ZÁÉÍÓÚÑ]/.test(trimmed)) {
    return true;
  }
  if (/^[A-ZÁÉÍÓÚÑ0-9\s\-:]+$/.test(trimmed) && trimmed.length >= 5) {
    return true;
  }
  return /^([A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑ\-]+)(\s+[A-ZÁÉÍÓÚÑ][\wÁÉÍÓÚÑ\-]+){0,8}$/.test(trimmed);
}

function splitIntoSegments(pages: ParsedPage[]): Segment[] {
  const segments: Segment[] = [];
  let activeSection: string | undefined;

  for (const page of pages) {
    const paragraphs = page.textContent
      .split(/\n{2,}/)
      .map((value) => value.trim())
      .filter(Boolean);

    for (const paragraph of paragraphs) {
      if (isLikelyHeading(paragraph)) {
        activeSection = paragraph;
      }
      segments.push({
        text: paragraph,
        pageNumber: page.pageNumber,
        sectionTitle: activeSection,
      });
    }
  }

  return segments;
}

export class ChunkerService {
  createChunks(pages: ParsedPage[], options: ChunkingOptions = {}): ChunkDraft[] {
    const config = { ...defaultOptions, ...options };
    const segments = splitIntoSegments(pages);
    const chunks: ChunkDraft[] = [];

    let bufferParts: Segment[] = [];
    let order = 0;

    const flush = () => {
      if (bufferParts.length === 0) {
        return;
      }
      const text = bufferParts.map((part) => part.text).join("\n\n").trim();
      const tokenCount = estimateTokens(text);
      if (text.length === 0 || tokenCount < config.minTokens) {
        return;
      }

      const pagesInChunk = [...new Set(bufferParts.map((part) => part.pageNumber))].sort(
        (left, right) => left - right,
      );
      chunks.push({
        order,
        pageStart: pagesInChunk[0],
        pageEnd: pagesInChunk[pagesInChunk.length - 1],
        textContent: text,
        sectionTitle: bufferParts[0].sectionTitle,
        positionHint: {
          paragraphs: bufferParts.length,
        },
        tokenCount,
      });
      order += 1;
    };

    for (const segment of segments) {
      const nextBuffer = [...bufferParts, segment];
      const nextTokens = estimateTokens(nextBuffer.map((item) => item.text).join("\n\n"));

      if (nextTokens <= config.targetTokens || bufferParts.length === 0) {
        bufferParts = nextBuffer;
        continue;
      }

      flush();

      const overlapSource = bufferParts.map((part) => part.text).join(" ");
      const overlapTokens = overlapSource.split(/\s+/).filter(Boolean).slice(-config.overlapWords);
      const overlapText = overlapTokens.join(" ").trim();

      bufferParts = [];
      if (overlapText.length > 0) {
        bufferParts.push({
          text: overlapText,
          pageNumber: segment.pageNumber,
          sectionTitle: segment.sectionTitle,
        });
      }
      bufferParts.push(segment);
    }

    flush();

    return chunks;
  }
}

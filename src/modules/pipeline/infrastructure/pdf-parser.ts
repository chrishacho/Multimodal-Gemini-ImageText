import { readFile } from "node:fs/promises";
import { nanoid } from "nanoid";
import { PNG } from "pngjs";
import type { ParsedPage, ParsedVisualAsset } from "@/src/modules/pipeline/domain/types";
import { saveBinaryFile } from "@/src/server/storage";

type PdfJsModule = typeof import("pdfjs-dist/legacy/build/pdf.mjs");
type PdfJsWorkerModule = typeof import("pdfjs-dist/legacy/build/pdf.worker.mjs");

type PdfJsWorkerGlobal = {
  WorkerMessageHandler?: PdfJsWorkerModule["WorkerMessageHandler"];
};

type PdfOperatorList = {
  fnArray?: number[];
  argsArray?: unknown[];
};

type PdfImageKind = {
  GRAYSCALE_1BPP?: number;
  RGB_24BPP?: number;
  RGBA_32BPP?: number;
};

type PdfImageObject = {
  width?: number;
  height?: number;
  kind?: number;
  data?: Uint8Array | Uint8ClampedArray;
};

const IMAGE_OBJECT_WAIT_TIMEOUT_MS = 3500;
const MAX_IMAGE_PIXELS = 7_500_000;

async function loadPdfJs(): Promise<PdfJsModule> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");

  // In Next.js route handlers (Node runtime), pdfjs uses "fake worker" mode
  // and expects `globalThis.pdfjsWorker.WorkerMessageHandler` to exist.
  // If it's missing, it tries to import "./pdf.worker.mjs" relative to the
  // bundled server chunk, which fails under Turbopack.
  if (typeof window === "undefined") {
    const workerGlobal = globalThis as typeof globalThis & {
      pdfjsWorker?: PdfJsWorkerGlobal;
    };
    if (!workerGlobal.pdfjsWorker?.WorkerMessageHandler) {
      const workerModule = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
      workerGlobal.pdfjsWorker = {
        ...(workerGlobal.pdfjsWorker ?? {}),
        WorkerMessageHandler: workerModule.WorkerMessageHandler,
      };
    }
  }

  return pdfjs;
}

function normalizeText(raw: string): string {
  return raw.replace(/\s+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

function estimateTokens(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.ceil(words * 1.35);
}

function isPdfImageObject(value: unknown): value is PdfImageObject {
  return typeof value === "object" && value !== null;
}

function countImageOperations(operatorList: PdfOperatorList | undefined, ops: Record<string, number>): number {
  if (!operatorList?.fnArray) {
    return 0;
  }
  const imageOpcodes = new Set<number>(
    [ops.paintImageXObject, ops.paintInlineImageXObject, ops.paintImageMaskXObject].filter(
      (value): value is number => typeof value === "number",
    ),
  );

  let imageCount = 0;
  operatorList.fnArray.forEach((fn) => {
    if (imageOpcodes.has(fn)) {
      imageCount += 1;
    }
  });
  return imageCount;
}

function createReferenceOnlyAssets(pageNumber: number, count: number, offset: number): ParsedVisualAsset[] {
  return Array.from({ length: count }).map((_, index) => ({
    type: "EMBEDDED",
    pageNumber,
    storagePath: null,
    metadata: {
      source: "pdf_operator_list",
      index: offset + index,
      extraction: "reference_only",
    },
  }));
}

function encodeRgbaToPng(width: number, height: number, rgba: Uint8Array): Uint8Array {
  const png = new PNG({ width, height });
  png.data = Buffer.from(rgba);
  return new Uint8Array(PNG.sync.write(png));
}

function toRgbaData(image: PdfImageObject, imageKind: PdfImageKind): Uint8Array | null {
  const width = Number(image.width ?? 0);
  const height = Number(image.height ?? 0);
  const raw = image.data;
  if (!raw || width <= 0 || height <= 0) {
    return null;
  }

  const pixels = width * height;
  const kind = Number(image.kind ?? -1);

  if (kind === imageKind.RGBA_32BPP && raw.length >= pixels * 4) {
    return new Uint8Array(raw.slice(0, pixels * 4));
  }

  if (kind === imageKind.RGB_24BPP && raw.length >= pixels * 3) {
    const rgba = new Uint8Array(pixels * 4);
    for (let i = 0, j = 0; i < pixels * 3; i += 3, j += 4) {
      rgba[j] = raw[i];
      rgba[j + 1] = raw[i + 1];
      rgba[j + 2] = raw[i + 2];
      rgba[j + 3] = 255;
    }
    return rgba;
  }

  // Some grayscale objects are unpacked per-pixel.
  if (kind === imageKind.GRAYSCALE_1BPP && raw.length === pixels) {
    const rgba = new Uint8Array(pixels * 4);
    for (let i = 0, j = 0; i < pixels; i += 1, j += 4) {
      const value = raw[i];
      rgba[j] = value;
      rgba[j + 1] = value;
      rgba[j + 2] = value;
      rgba[j + 3] = 255;
    }
    return rgba;
  }

  return null;
}

async function waitForImageObject(page: { objs: { get: (objId: string, cb: (obj: unknown) => void) => void } }, objId: string) {
  return new Promise<PdfImageObject | null>((resolve) => {
    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, IMAGE_OBJECT_WAIT_TIMEOUT_MS);

    try {
      page.objs.get(objId, (obj) => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(timeout);
        resolve(isPdfImageObject(obj) ? obj : null);
      });
    } catch {
      if (!settled) {
        settled = true;
        clearTimeout(timeout);
        resolve(null);
      }
    }
  });
}

async function saveEmbeddedImage(
  pageNumber: number,
  imageIndex: number,
  image: PdfImageObject,
  imageKind: PdfImageKind,
  source: string,
  objectId?: string,
): Promise<ParsedVisualAsset | null> {
  const width = Number(image.width ?? 0);
  const height = Number(image.height ?? 0);
  if (width <= 0 || height <= 0) {
    return null;
  }
  if (width * height > MAX_IMAGE_PIXELS) {
    return null;
  }

  const rgba = toRgbaData(image, imageKind);
  if (!rgba) {
    return null;
  }

  const pngBytes = encodeRgbaToPng(width, height, rgba);
  const fileName = `embedded-${Date.now()}-${nanoid(8)}-p${pageNumber}-${imageIndex}.png`;
  const saved = await saveBinaryFile("images", fileName, pngBytes);

  return {
    type: "EMBEDDED",
    pageNumber,
    storagePath: saved.relativePath,
    width,
    height,
    sha256: saved.sha256,
    metadata: {
      source,
      objectId: objectId ?? null,
    },
  };
}

async function extractEmbeddedImages(
  page: {
    objs: { get: (objId: string, cb: (obj: unknown) => void) => void };
  },
  operatorList: PdfOperatorList | undefined,
  pdfjs: PdfJsModule,
  pageNumber: number,
): Promise<ParsedVisualAsset[]> {
  if (!operatorList?.fnArray || !operatorList.argsArray) {
    return [];
  }

  const results: ParsedVisualAsset[] = [];
  const seenObjectIds = new Set<string>();
  const imageKind = pdfjs.ImageKind as PdfImageKind;

  for (let index = 0; index < operatorList.fnArray.length; index += 1) {
    const fn = operatorList.fnArray[index];
    const args = operatorList.argsArray[index];

    // XObject image reference. Usually args[0] is object id like "img_p0_1".
    if (fn === pdfjs.OPS.paintImageXObject && Array.isArray(args) && typeof args[0] === "string") {
      const objectId = args[0];
      if (seenObjectIds.has(objectId)) {
        continue;
      }
      seenObjectIds.add(objectId);
      const objectImage = await waitForImageObject(page, objectId);
      if (!objectImage) {
        continue;
      }
      const stored = await saveEmbeddedImage(pageNumber, index, objectImage, imageKind, "paintImageXObject", objectId);
      if (stored) {
        results.push(stored);
      }
      continue;
    }

    // Inline/image-mask operation can carry image payload directly.
    if (
      (fn === pdfjs.OPS.paintInlineImageXObject || fn === pdfjs.OPS.paintImageMaskXObject) &&
      Array.isArray(args) &&
      isPdfImageObject(args[0])
    ) {
      const stored = await saveEmbeddedImage(
        pageNumber,
        index,
        args[0],
        imageKind,
        fn === pdfjs.OPS.paintInlineImageXObject ? "paintInlineImageXObject" : "paintImageMaskXObject",
      );
      if (stored) {
        results.push(stored);
      }
    }
  }

  return results;
}

export class PdfParserService {
  async parseFile(filePath: string): Promise<{
    pageCount: number;
    pages: ParsedPage[];
  }> {
    const bytes = new Uint8Array(await readFile(filePath));
    const pdfjs = await loadPdfJs();

    const loadingTask = pdfjs.getDocument({
      data: bytes,
      useSystemFonts: true,
      isEvalSupported: false,
    });
    const document = await loadingTask.promise;

    const pages: ParsedPage[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const fragments = textContent.items
        .map((item) => ("str" in item ? item.str : ""))
        .filter((value): value is string => Boolean(value));
      const text = normalizeText(fragments.join("\n"));

      const operatorList = (await page.getOperatorList().catch(() => undefined)) as PdfOperatorList | undefined;
      const extractedImages = await extractEmbeddedImages(page, operatorList, pdfjs, pageNumber);
      const totalImageOps = countImageOperations(operatorList, pdfjs.OPS);
      const referenceOnly = createReferenceOnlyAssets(
        pageNumber,
        Math.max(0, totalImageOps - extractedImages.length),
        extractedImages.length,
      );

      const pageVisuals: ParsedVisualAsset[] = [
        ...extractedImages,
        ...referenceOnly,
        {
          type: "PAGE_SNAPSHOT",
          pageNumber,
          storagePath: null,
          metadata: {
            source: "logical_page_reference",
            note: "No raster snapshot generated in local mode",
          },
        },
      ];

      pages.push({
        pageNumber,
        textContent: text,
        charCount: text.length,
        tokenEstimate: estimateTokens(text),
        metadata: {
          hasText: text.length > 0,
          extractedFragments: fragments.length,
          embeddedImageRefs: totalImageOps,
          extractedImageFiles: extractedImages.length,
        },
        visualAssets: pageVisuals,
      });
    }

    return {
      pageCount: document.numPages,
      pages,
    };
  }
}

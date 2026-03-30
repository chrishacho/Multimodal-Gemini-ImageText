import { createHash } from "node:crypto";
import { mkdir, writeFile, access } from "node:fs/promises";
import path from "node:path";
import { env } from "@/src/config/env";

export type SavedFile = {
  path: string;
  relativePath: string;
  sha256: string;
  sizeBytes: number;
};

export function resolveStoragePath(...parts: string[]): string {
  return path.resolve(/* turbopackIgnore: true */ process.cwd(), env.STORAGE_ROOT, ...parts);
}

export async function ensureStorageDirectories(): Promise<void> {
  const roots = ["documents", "images", "debug"];
  await Promise.all(roots.map((folder) => mkdir(resolveStoragePath(folder), { recursive: true })));
}

export async function saveBinaryFile(
  subdir: "documents" | "images" | "debug",
  fileName: string,
  bytes: Uint8Array,
): Promise<SavedFile> {
  await ensureStorageDirectories();
  const absoluteDir = resolveStoragePath(subdir);
  await mkdir(absoluteDir, { recursive: true });

  const absolutePath = path.resolve(absoluteDir, fileName);
  await writeFile(absolutePath, bytes);

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const relativePath = path
    .relative(path.resolve(/* turbopackIgnore: true */ process.cwd()), absolutePath)
    .split(path.sep)
    .join("/");

  return {
    path: absolutePath,
    relativePath,
    sha256,
    sizeBytes: bytes.byteLength,
  };
}

export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

import {
  detectMainTexFile,
  inferProjectName,
  isBibFile,
  isBinaryProjectAsset,
  isImageAssetFile,
  isTexFile,
  normalizeAssetName,
  readFileAsDataUrl,
  readFileAsText,
  type LatexCompiler,
  type ProjectAsset,
  type ProjectFile,
} from "@/lib/project-store";
import { importErrorsCopy } from "@/lib/import-errors-i18n";
import { getStoredLocale } from "@/lib/locale-store";

export type LatexImportResult = {
  name: string;
  files: ProjectFile[];
  mainFile: string;
  assets: ProjectAsset[];
  compiler: LatexCompiler;
};

function fileRelativePath(file: File): string {
  const relative = (file as File & { webkitRelativePath?: string }).webkitRelativePath?.trim();
  return normalizeAssetName(relative || file.name);
}

export function detectCompilerFromSource(source: string): LatexCompiler {
  const lowered = source.toLowerCase();
  if (lowered.includes("fontspec") || lowered.includes("polyglossia")) return "xelatex";
  if (lowered.includes("unicode-math")) return "lualatex";
  return "auto";
}

export function findMainTexFile(files: ProjectFile[]): string {
  const withClass = files.find((f) => /\\documentclass/.test(f.content));
  if (withClass) return withClass.path;
  return detectMainTexFile(files.map((f) => f.path));
}

export function mergeProjectFiles(existing: ProjectFile[], incoming: ProjectFile[]): ProjectFile[] {
  const merged = existing.map((file) => ({ ...file }));
  for (const file of incoming) {
    const idx = merged.findIndex((item) => item.path === file.path);
    if (idx >= 0) merged[idx] = file;
    else merged.push(file);
  }
  return merged;
}

export function mergeProjectAssets(
  existing: ProjectAsset[],
  incoming: ProjectAsset[],
): ProjectAsset[] {
  const merged = existing.map((asset) => ({ ...asset }));
  for (const asset of incoming) {
    const normalized = normalizeAssetName(asset.name);
    const idx = merged.findIndex(
      (item) => normalizeAssetName(item.name).toLowerCase() === normalized.toLowerCase(),
    );
    const next = { ...asset, name: normalized };
    if (idx >= 0) merged[idx] = next;
    else merged.push(next);
  }
  return merged;
}

function shouldImportPath(path: string): boolean {
  const normalized = normalizeAssetName(path);
  if (!normalized || normalized.startsWith("__MACOSX/")) return false;
  if (isTexFile(normalized)) return true;
  if (isBibFile(normalized)) return true;
  if (isBinaryProjectAsset(normalized)) return true;
  if (isImageAssetFile(normalized)) return true;
  return normalized.includes("/figures/") || normalized.includes("/images/");
}

export type UploadedFiles = {
  /** Text the editor opens: .tex and .bib. */
  files: ProjectFile[];
  /** Images, PDFs and style files. */
  assets: ProjectAsset[];
};

/** Reads the chosen files a LaTeX project can use; the others are left out. */
export async function readUploadedFiles(files: File[]): Promise<UploadedFiles> {
  const texFiles: ProjectFile[] = [];
  const assets: ProjectAsset[] = [];

  for (const file of files) {
    const path = fileRelativePath(file);
    if (!shouldImportPath(path)) continue;

    if (isTexFile(path) || isBibFile(path)) {
      texFiles.push({ path, content: await readFileAsText(file) });
      continue;
    }

    const asset = await readFileAsDataUrl(file);
    assets.push({ ...asset, name: path });
  }
  return { files: texFiles, assets };
}

/** A project made of uploaded files. */
export function latexImportOf({ files, assets }: UploadedFiles, fallbackName = "Imported Project") {
  if (!files.length) throw new Error(importErrorsCopy(getStoredLocale()).noTexSelected);

  const mainFile = findMainTexFile(files);
  const mainContent = files.find((f) => f.path === mainFile)?.content ?? files[0].content;

  return {
    name: inferProjectName(mainContent, fallbackName),
    files,
    mainFile,
    assets,
    compiler: detectCompilerFromSource(mainContent),
  } satisfies LatexImportResult;
}

export async function importLatexFileList(files: File[]): Promise<LatexImportResult> {
  return latexImportOf(await readUploadedFiles(files));
}

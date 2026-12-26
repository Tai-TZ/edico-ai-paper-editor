import { importErrorsCopy } from "@/lib/import-errors-i18n";
import { mergeProjectAssets } from "@/lib/latex-import";
import { getStoredLocale } from "@/lib/locale-store";
import type { ProjectAsset } from "@/lib/project-store";

/** What the images of one paper may take: `MAX_TOTAL_MB` in `src/services/paper_assets.py`. */
export const MAX_IMAGES_MB = 40;

/** Images are sent as base64, four characters for three bytes. */
const charsFor = (megabytes: number) => (megabytes * 1024 * 1024 * 4) / 3;

const BATCH = { images: 8, chars: charsFor(12) };

const sizeOf = (images: readonly ProjectAsset[]) =>
  images.reduce((sum, image) => sum + image.dataUrl.length, 0);

/** Throws, in the words of the interface, when the paper has no room for the images. */
export function checkImagesFit(current: ProjectAsset[], added: ProjectAsset[]): void {
  const after = sizeOf(mergeProjectAssets(current, added));
  if (after > Math.max(charsFor(MAX_IMAGES_MB), sizeOf(current))) {
    throw new Error(importErrorsCopy(getStoredLocale()).imagesTooLarge(MAX_IMAGES_MB));
  }
}

/** Images to send in one request each time: the server refuses a very large one. */
export function uploadBatches(images: readonly ProjectAsset[]): ProjectAsset[][] {
  const batches: ProjectAsset[][] = [];
  for (const image of images) {
    const last = batches.at(-1);
    if (last && last.length < BATCH.images && sizeOf(last) + image.dataUrl.length <= BATCH.chars) {
      last.push(image);
    } else {
      batches.push([image]);
    }
  }
  return batches;
}

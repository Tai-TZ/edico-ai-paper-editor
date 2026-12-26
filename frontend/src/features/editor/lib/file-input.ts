import { carriesFiles } from "@/lib/figure-files";

/** The chosen files. Empties the field, so that the same file can be chosen again. */
export function takeChosenFiles(input: HTMLInputElement): File[] {
  const files = [...(input.files ?? [])];
  input.value = "";
  return files;
}

/**
 * A file dropped beside a place that takes files would open in the tab, in place of the paper.
 * Returns how to stop.
 */
export function keepDroppedFilesOut(page: Window): () => void {
  const onDragOver = (event: DragEvent) => {
    if (event.defaultPrevented || !event.dataTransfer || !carriesFiles(event.dataTransfer)) return;
    if (event.target instanceof Element && event.target.closest('input[type="file"]')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "none";
  };
  page.addEventListener("dragover", onDragOver);
  return () => page.removeEventListener("dragover", onDragOver);
}

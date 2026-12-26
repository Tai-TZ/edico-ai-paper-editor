/** Hands `blob` to the browser as a download. */
export function saveBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

const SLUG_LIMIT = 60;

/**
 * A title as part of a file name: plain letters, digits and hyphens; "" when nothing is left. A long
 * title is cut between two words.
 */
export function fileSlug(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[đĐ]/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (slug.length <= SLUG_LIMIT) return slug;
  const end = slug.lastIndexOf("-", SLUG_LIMIT);
  return slug.slice(0, end > 0 ? end : SLUG_LIMIT);
}

/** Images from the clipboard, a drop or the disk, made into files LaTeX can read. */

/** What LaTeX puts in a PDF. Not EPS: that takes a program TeX may not start here. */
const FOR_LATEX = /\.(?:png|jpe?g|pdf)$/i;
const IMAGE = /\.(?:png|jpe?g|pdf|eps|svg|gif|webp|avif|bmp|heic|heif|tiff?)$/i;
const PDF = /\.pdf$/i;
const PNG = /\.png$/i;
const JPEG = /\.jpe?g$/i;

/** Phones draw nothing larger, and print shows no more of it. */
const MAX_SIDE = 4000;
/** An SVG has no pixels of its own: enough of them for a page at 300 dpi. */
const SVG_SIDE = 2400;
/** A photo as PNG takes several times what it takes as JPEG. */
const MAX_PNG_BYTES = 3 * 1024 * 1024;

export type FigureFile = {
  file: File;
  /** Share of the column's width that makes it no taller than the column is wide. */
  scale: number;
};

export const isReadByLatex = (name: string) => FOR_LATEX.test(name);

export const isFigureFile = ({ name, type }: Pick<File, "name" | "type">) =>
  IMAGE.test(name) || type.startsWith("image/") || type === "application/pdf";

/**
 * The images someone means to paste. A cell from Excel or a paragraph from Word comes with a picture
 * of itself: there the text is meant. Finder adds the file's name as text.
 */
export function pastedFigures(data: Pick<DataTransfer, "files" | "getData">): File[] {
  const figures = [...data.files].filter(isFigureFile);
  const names = new Set(figures.map((file) => file.name));
  const lines = data.getData("text/plain").split(/\r?\n/).filter(Boolean);
  const isText = lines.some((line) => !names.has(line.slice(line.lastIndexOf("/") + 1).trim()));
  return isText ? [] : figures;
}

export const carriesFiles = (data: Pick<DataTransfer, "types">) => data.types.includes("Files");

/** The dropped files. A folder looks like one, but cannot be read as one. */
export function droppedFiles(data: Pick<DataTransfer, "files" | "items">): {
  files: File[];
  hasFolder: boolean;
} {
  const items = [...data.items].filter((item) => item.kind === "file");
  const isFolder = items.map((item) => item.webkitGetAsEntry?.()?.isDirectory ?? false);
  return {
    files: [...data.files].filter((_, i) => !isFolder[i]),
    hasFolder: isFolder.includes(true),
  };
}

export function figureScale(width: number, height: number): number {
  if (!width || !height) return 1;
  return Math.min(1, Math.max(0.3, Math.round((width / height) * 10) / 10));
}

/**
 * How a camera held the photo (1 is upright). Browsers turn the photo, LaTeX does not. Read from the
 * EXIF block near the start of a JPEG.
 */
export function photoOrientation(jpeg: ArrayBuffer): number {
  const view = new DataView(jpeg);
  const has = (at: number, bytes: number) => at + bytes <= view.byteLength;
  if (!has(0, 2) || view.getUint16(0) !== 0xffd8) return 1;
  for (let at = 2; has(at, 4) && view.getUint8(at) === 0xff; at += 2 + view.getUint16(at + 2)) {
    const isExif =
      view.getUint16(at) === 0xffe1 && has(at, 18) && view.getUint32(at + 4) === 0x45786966;
    if (!isExif) continue;
    const tiff = at + 10;
    const little = view.getUint16(tiff) === 0x4949;
    const entries = tiff + view.getUint32(tiff + 4, little);
    if (!has(entries, 2)) return 1;
    for (let i = 0; i < view.getUint16(entries, little); i += 1) {
      const entry = entries + 2 + i * 12;
      if (!has(entry, 12)) return 1;
      if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little) || 1;
    }
    return 1;
  }
  return 1;
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

/** The scale of an image that is in the project already. */
export async function scaleOf(name: string, dataUrl: string): Promise<number> {
  if (PDF.test(name)) return 1;
  const image = await loadImage(dataUrl).catch(() => null);
  return image ? figureScale(image.naturalWidth, image.naturalHeight) : 1;
}

async function draw(image: HTMLImageElement, isSvg: boolean, type: string): Promise<Blob> {
  const { naturalWidth: width, naturalHeight: height } = image;
  const side = Math.max(width, height);
  if (!side) throw new Error("no size"); // some browsers, for an SVG that does not give one
  const zoom = isSvg ? SVG_SIDE / side : Math.min(1, MAX_SIDE / side);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * zoom);
  canvas.height = Math.round(height * zoom);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  if (type === "image/jpeg") {
    context.fillStyle = "#fff"; // JPEG has no transparency: the paper is white
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("no image"))), type, 0.92),
  );
}

/** Rejects when the browser cannot read the image. */
export async function readFigure(file: File): Promise<FigureFile> {
  // A pasted image can come without an extension.
  if (file.type === "application/pdf" || PDF.test(file.name)) {
    return { file: PDF.test(file.name) ? file : renamed(file, file.name, "pdf"), scale: 1 };
  }

  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    const scale = figureScale(image.naturalWidth, image.naturalHeight);
    const isJpeg = file.type === "image/jpeg" || JPEG.test(file.name);
    if (isJpeg) {
      if (photoOrientation(await file.slice(0, 256 * 1024).arrayBuffer()) > 1) {
        const upright = await draw(image, false, "image/jpeg");
        return { file: renamed(upright, file.name, "jpg"), scale };
      }
      return { file: JPEG.test(file.name) ? file : renamed(file, file.name, "jpg"), scale };
    }
    if (file.type === "image/png") {
      return { file: PNG.test(file.name) ? file : renamed(file, file.name, "png"), scale };
    }
    const isSvg = file.type === "image/svg+xml" || /\.svg$/i.test(file.name);
    const png = await draw(image, isSvg, "image/png");
    if (png.size <= MAX_PNG_BYTES) return { file: renamed(png, file.name, "png"), scale };
    return { file: renamed(await draw(image, isSvg, "image/jpeg"), file.name, "jpg"), scale };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function renamed(content: Blob, name: string, extension: string): File {
  const base = name.replace(/\.[^.]*$/, "");
  return new File([content], `${base}.${extension}`, { type: content.type });
}

import { describe, expect, it } from "vitest";

import {
  droppedFiles,
  figureScale,
  isFigureFile,
  pastedFigures,
  photoOrientation,
} from "./figure-files";

const file = (name: string, type = "") => new File(["x"], name, { type });
const clipboard = (text: string, ...files: File[]) => ({
  files: files as unknown as FileList,
  getData: () => text,
});

describe("what is pasted", () => {
  const image = file("image.png", "image/png");

  it("is an image when there is nothing else", () => {
    expect(pastedFigures(clipboard("", image))).toEqual([image]);
    expect(pastedFigures(clipboard("", file("notes.txt", "text/plain")))).toEqual([]);
  });

  it("is the text when an image only comes along with it", () => {
    expect(pastedFigures(clipboard("Model\tAccuracy\n", image))).toEqual([]);
  });

  it("is the image when the text is its file name", () => {
    const two = [file("a plot.png"), file("b.pdf")];
    expect(pastedFigures(clipboard("a plot.png\nb.pdf", ...two))).toEqual(two);
    expect(pastedFigures(clipboard("/Users/me/b.pdf", two[1]!))).toEqual([two[1]]);
  });
});

describe("what is dropped", () => {
  it("leaves folders out and says so", () => {
    const files = [file("figures"), file("a.png")];
    const items = [true, false].map((isDirectory) => ({
      kind: "file",
      webkitGetAsEntry: () => ({ isDirectory }),
    }));
    const data = { files, items } as unknown as DataTransfer;
    expect(droppedFiles(data)).toEqual({ files: [files[1]], hasFolder: true });
  });

  it("knows an image by its type or its name", () => {
    expect(isFigureFile(file("photo.HEIC"))).toBe(true);
    expect(isFigureFile(file("noname", "image/avif"))).toBe(true);
    expect(isFigureFile(file("refs.bib"))).toBe(false);
  });
});

describe("how wide an image is shown", () => {
  it.each([
    ["wide", 1600, 900, 1],
    ["square", 500, 500, 1],
    ["a phone's screen", 1170, 2532, 0.5],
    ["a long strip", 100, 5000, 0.3],
    ["of unknown size", 0, 0, 1],
  ])("%s", (_name, width, height, scale) => {
    expect(figureScale(width, height)).toBe(scale);
  });
});

describe("how a photo was held", () => {
  /** A JPEG that has a JFIF block, then EXIF with one other tag before the orientation. */
  function photo(orientation: number, little: boolean): ArrayBuffer {
    const view = new DataView(new ArrayBuffer(100));
    view.setUint32(0, 0xffd8ffe0);
    view.setUint16(4, 6);
    const exif = 10;
    view.setUint16(exif, 0xffe1);
    view.setUint16(exif + 2, 60);
    view.setUint32(exif + 4, 0x45786966);
    const tiff = exif + 10;
    view.setUint16(tiff, little ? 0x4949 : 0x4d4d);
    view.setUint32(tiff + 4, 8, little);
    view.setUint16(tiff + 8, 2, little);
    view.setUint16(tiff + 10, 0x010f, little);
    view.setUint16(tiff + 22, 0x0112, little);
    view.setUint16(tiff + 30, orientation, little);
    return view.buffer;
  }

  it("reads it in either byte order", () => {
    expect(photoOrientation(photo(6, true))).toBe(6);
    expect(photoOrientation(photo(8, false))).toBe(8);
  });

  it("takes anything else for upright", () => {
    expect(photoOrientation(new ArrayBuffer(0))).toBe(1);
    expect(photoOrientation(new TextEncoder().encode("not a photo").buffer)).toBe(1);
    for (const length of [3, 12, 20, 28, 34, 45]) {
      expect(photoOrientation(photo(6, true).slice(0, length))).toBe(1);
    }
  });
});

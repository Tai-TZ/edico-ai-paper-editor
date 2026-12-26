import { describe, expect, it } from "vitest";

import { checkImagesFit, MAX_IMAGES_MB, uploadBatches } from "./paper-images";

const MB = (1024 * 1024 * 4) / 3;
const image = (name: string, megabytes: number) => ({
  name,
  mimeType: "image/png",
  dataUrl: "x".repeat(Math.floor(megabytes * MB)),
});

describe("the images of a paper", () => {
  it("have room up to the limit", () => {
    const most = [image("a.png", MAX_IMAGES_MB - 2)];
    expect(() => checkImagesFit(most, [image("b.png", 2)])).not.toThrow();
    expect(() => checkImagesFit(most, [image("b.png", 3)])).toThrow(/40 MB/);
    expect(() => checkImagesFit(most, [image("A.png", 3)])).not.toThrow(); // in place of the first
  });

  it("may be replaced in a paper that has too many, by smaller ones", () => {
    const tooMany = [image("a.png", MAX_IMAGES_MB), image("b.png", 5)];
    expect(() => checkImagesFit(tooMany, [image("b.png", 4)])).not.toThrow();
    expect(() => checkImagesFit(tooMany, [image("b.png", 6)])).toThrow();
  });

  it("are sent a few at a time, the large ones alone", () => {
    const sizes = (images: ReturnType<typeof image>[]) =>
      uploadBatches(images).map((batch) => batch.map(({ name }) => name).join(""));
    expect(sizes([..."abcdefghij"].map((name) => image(name, 0.1)))).toEqual(["abcdefgh", "ij"]);
    expect(sizes([image("a", 20), image("b", 7), image("c", 7), image("d", 5)])).toEqual([
      "a",
      "b",
      "cd",
    ]);
    expect(sizes([])).toEqual([]);
  });
});

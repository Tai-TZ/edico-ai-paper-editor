import { describe, expect, it } from "vitest";

import { followText, markAt, marksOf, nextMark, offsetOf, placeOf, toLinePlaces } from "./lines";

const TEXT = "One wrng word.\nAll right.\n\nTwo baad wrds here.";
const place = (word: string) => {
  const start = TEXT.indexOf(word);
  return { start, end: start + word.length, vietnamese: false };
};
const marks = marksOf(TEXT, toLinePlaces(TEXT, ["wrng", "baad", "wrds"].map(place)));

/** The marked words, by the lines of a text. */
const shown = (text: string) => {
  const lines = text.split("\n");
  return [...followText(marks, lines)].flatMap(([line, found]) =>
    found.map(({ start, end }) => `${line}:${lines[line]!.slice(start, end)}`),
  );
};

describe("spelling marks", () => {
  it("are kept by line", () => {
    expect(shown(TEXT)).toEqual(["0:wrng", "3:baad", "3:wrds"]);
  });

  it.each([
    ["typing before them", TEXT.replace("One", "Oneness"), ["0:wrng", "3:baad", "3:wrds"]],
    ["typing between them", TEXT.replace("baad ", "baad big "), ["0:wrng", "3:baad", "3:wrds"]],
    ["typing in one", TEXT.replace("baad", "bad"), ["0:wrng", "3:wrds"]],
    ["typing at the end of one", TEXT.replace("wrng", "wrngs"), ["3:baad", "3:wrds"]],
    ["a new line above", `Zero\n${TEXT}`, ["1:wrng", "4:baad", "4:wrds"]],
    ["a line gone", TEXT.replace("All right.\n", ""), ["0:wrng", "2:baad", "2:wrds"]],
    ["another text", "Nothing\nof it\nis left", []],
  ])("follow %s", (_, text, expected) => {
    expect(shown(text)).toEqual(expected);
  });

  it("are found from the caret, and one after the other", () => {
    const word = (mark: ReturnType<typeof markAt>) =>
      mark && TEXT.split("\n")[mark.line]!.slice(mark.start, mark.end);
    const at = (offset: number) => placeOf(TEXT, offset);
    expect(word(markAt(marks.byLine, at(TEXT.indexOf("wrng"))))).toBe("wrng");
    expect(word(markAt(marks.byLine, at(TEXT.indexOf("wrng") + 4)))).toBe("wrng");
    expect(markAt(marks.byLine, at(TEXT.indexOf("All")))).toBeNull();
    expect(word(nextMark(marks.byLine, at(0)))).toBe("wrng");
    expect(word(nextMark(marks.byLine, at(TEXT.indexOf("wrng"))))).toBe("baad");
    expect(word(nextMark(marks.byLine, at(TEXT.indexOf("baad") + 4)))).toBe("wrds");
    expect(word(nextMark(marks.byLine, at(TEXT.length)))).toBe("wrng");
    expect(nextMark(new Map(), at(0))).toBeNull();
  });

  it("turns offsets into places and back", () => {
    for (let offset = 0; offset <= TEXT.length; offset += 1) {
      expect(offsetOf(TEXT, placeOf(TEXT, offset))).toBe(offset);
    }
  });
});

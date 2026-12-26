import { describe, expect, it } from "vitest";

import {
  COVER_LETTER_PUBLISHERS,
  STATEMENTS,
  coverLetterFilename,
  letterAdvice,
  letterLanguage,
  letterText,
  missingParts,
  newCoverLetter,
  parseCoverLetter,
  publisherAdvice,
  repeats,
  type CoverLetter,
  type LetterSource,
} from "./cover-letter";
import { coverLetterCopy } from "./cover-letter-i18n";

const DAY = new Date(2026, 11, 26);
const PROFILE = { name: "Lan Tran", email: "lan@uni.edu", affiliation: "Can Tho University" };
const PAPER: LetterSource = {
  title: "Soil moisture sensors",
  abstract: "",
  journal: "Journal of Tests",
  publisher: "",
};
const NOTHING: LetterSource = { title: "", abstract: "", journal: "", publisher: "" };

const FULL: CoverLetter = {
  ...newCoverLetter(PROFILE),
  editor: "Dr. Ada Lovelace",
  study: "We asked whether cheap sensors last.",
  findings: "They do.",
  fit: "Your readers build them.",
  notes: "A preprint is on arXiv.",
  statements: ["original", "approved"],
};

describe("the letter", () => {
  it("has every part in order", () => {
    expect(letterText(FULL, PAPER, DAY)).toBe(
      [
        "26 December 2026",
        "Dr. Ada Lovelace\nJournal of Tests",
        "Dear Dr. Ada Lovelace,",
        "Please find enclosed the manuscript “Soil moisture sensors”, submitted as a research article for consideration in Journal of Tests.",
        "We asked whether cheap sensors last.",
        "They do.",
        "Your readers build them.",
        "A preprint is on arXiv.",
        "The manuscript has not been published elsewhere and is not under consideration by another journal. All authors have approved the manuscript and agree with its submission to Journal of Tests.",
        "Thank you for considering this manuscript.",
        "Sincerely,\nLan Tran\nCorresponding author\nCan Tho University\nlan@uni.edu",
      ].join("\n\n"),
    );
  });

  it("is written in Vietnamese for a Vietnamese paper, unless told otherwise", () => {
    const source = { ...PAPER, title: "Cảm biến độ ẩm đất", journal: "Tạp chí Thử nghiệm" };
    expect(letterLanguage(FULL, source)).toBe("vi");
    expect(letterLanguage({ ...FULL, language: "en" }, source)).toBe("en");
    expect(letterLanguage(FULL, { ...PAPER, title: "Đorđe și măsurători: garçon, señal" })).toBe(
      "en",
    );
    expect(letterText({ ...FULL, editor: "" }, source, DAY)).toContain(
      [
        "Ngày 26 tháng 12 năm 2026",
        "Tạp chí Thử nghiệm",
        "Kính gửi Ban biên tập,",
        "Xin gửi tới Tạp chí Thử nghiệm bản thảo “Cảm biến độ ẩm đất” (bài nghiên cứu), kính mong quý tạp chí xem xét đăng.",
      ].join("\n\n"),
    );
  });

  it.each(["en", "vi"] as const)(
    "leaves out what is not written, without blanks (%s)",
    (language) => {
      const text = letterText({ ...newCoverLetter(null), language }, NOTHING, DAY);
      expect(text).not.toMatch(/undefined|null|\[|“”|\(\)| {2}| [,.]|\n{3}/);
      expect(text.split("\n\n")).toHaveLength(5);
    },
  );

  it("promises nothing the author did not tick", () => {
    const text = letterText({ ...FULL, statements: [] }, PAPER, DAY);
    expect(text).not.toMatch(/published elsewhere|approved|competing/);
  });

  it("follows the paper until the author types a title or a journal", () => {
    const own = { ...FULL, title: "My  own\ntitle", journal: "Other" };
    expect(letterText(own, PAPER, DAY)).toContain(
      "“My own title”, submitted as a research article for consideration in Other.",
    );
  });
});

describe("what is missing", () => {
  it("is named, and nothing else", () => {
    expect(missingParts(FULL, PAPER)).toEqual([]);
    expect(missingParts(newCoverLetter(null), NOTHING)).toEqual([
      "title",
      "journal",
      "study",
      "findings",
      "fit",
      "name",
    ]);
  });

  it("counts the sentences the publisher wants, and only those", () => {
    const letter = { ...FULL, statements: [] };
    const from = (publisher: string) => missingParts(letter, { ...PAPER, publisher });
    expect(from("Springer Science+Business Media")).toEqual(["original", "approved"]);
    expect(from("Taylor & Francis")).toEqual(["original"]);
    expect(from("Elsevier BV")).toEqual([]);
    expect(from("Some University Press")).toEqual([]);
  });
});

it("the publisher's advice goes away when the author names another journal", () => {
  const source = { ...PAPER, publisher: "Springer Nature" };
  expect(letterAdvice(FULL, source)?.id).toBe("springerNature");
  expect(letterAdvice({ ...FULL, journal: " Journal of  Tests " }, source)?.id).toBe(
    "springerNature",
  );
  const other = { ...FULL, statements: [], journal: "Another Journal" };
  expect(letterAdvice(other, source)).toBeNull();
  expect(missingParts(other, source)).toEqual([]);
});

describe("publishers", () => {
  it.each([
    ["Elsevier BV", "elsevier"],
    ["Springer Nature", "springerNature"],
    ["Nature Portfolio", "springerNature"],
    ["BioMed Central", "springerNature"],
    ["Taylor & Francis", "taylorFrancis"],
    ["Routledge", "taylorFrancis"],
    ["BMJ", "bmj"],
    ["Nature Conservation Society", undefined],
    ["", undefined],
  ])("%s", (name, id) => {
    expect(publisherAdvice(name)?.id).toBe(id);
  });

  it("have a page to read and a text in both languages", () => {
    for (const { id, url } of COVER_LETTER_PUBLISHERS) {
      expect(new URL(url).protocol).toBe("https:");
      for (const locale of ["en", "vi"] as const) {
        expect(coverLetterCopy(locale).advice[id]).not.toBe("");
      }
    }
  });
});

describe("a saved letter", () => {
  it("comes back as it was", () => {
    expect(parseCoverLetter(JSON.parse(JSON.stringify(FULL)))).toEqual(FULL);
    const own: CoverLetter = {
      ...FULL,
      language: "vi",
      title: "T",
      journal: "",
      articleType: "case",
    };
    expect(parseCoverLetter(JSON.parse(JSON.stringify(own)))).toEqual(own);
  });

  it("is refused or repaired when it is not one", () => {
    for (const value of [null, undefined, "x", 3, []]) expect(parseCoverLetter(value)).toBeNull();
    const broken = {
      study: 5,
      name: "a".repeat(999),
      statements: ["approved", "x", 1],
      articleType: "?",
      language: "fr",
      title: {},
    };
    expect(parseCoverLetter(broken)).toEqual({
      ...newCoverLetter(null),
      name: "a".repeat(200),
      statements: ["approved"],
    });
  });

  it("starts without any statement", () => {
    expect(newCoverLetter(PROFILE).statements).toEqual([]);
    expect(STATEMENTS).toHaveLength(3);
  });
});

describe("a sentence from the abstract", () => {
  const abstract =
    "We tested five cheap sensors in rice fields for two years and found that all of them lasted.";

  it("is noticed after a dozen words in a row, whatever the capitals and commas", () => {
    expect(
      repeats(
        "Here: we tested five cheap sensors, in rice fields, for two years and found it.",
        abstract,
      ),
    ).toBe(true);
    expect(repeats("We tested five cheap sensors in rice fields for two seasons.", abstract)).toBe(
      false,
    );
    expect(repeats("", abstract)).toBe(false);
    expect(repeats(abstract, "")).toBe(false);
  });

  it("works for Vietnamese in either form of its letters", () => {
    const vi = "Chúng tôi thử năm cảm biến giá rẻ trên ruộng lúa trong hai năm liền";
    expect(repeats(vi.normalize("NFD"), vi.normalize("NFC"))).toBe(true);
  });
});

it("the file is named after the paper", () => {
  expect(coverLetterFilename("Độ ẩm đất: 5 cảm biến")).toBe(
    "cover-letter-do-am-dat-5-cam-bien.docx",
  );
  expect(coverLetterFilename("")).toBe("cover-letter.docx");
});

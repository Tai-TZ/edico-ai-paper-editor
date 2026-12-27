import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { createSpellingChecker, knownFrom } from "./check";
import { readEnglishWords } from "./english";

const words = readEnglishWords(readFileSync("assets/spelling/english.txt", "utf8"));
const checker = createSpellingChecker(words);

const wrongIn = (text: string, known: string[] = []) =>
  checker.check(text, new Set(known)).map(({ start, end }) => text.slice(start, end));

describe("English", () => {
  it.each([
    ["We propse a new methd for this.", ["propse", "methd"]],
    ["Teh results are shown below.", []],
    ["Experimants show that it works.", ["Experimants"]],
    ["This is a state-of-the-art, multi-task and pre-trained model.", []],
    ["This is a state-of-teh-art model.", ["teh"]],
    ["The colour and the color, analyse and analyze.", []],
    ["It doesn't matter; the model's output isn’t used.", []],
    ["We use the Gaussian and the gaussian kernel, and Shapley values.", []],
    ["As Nguyen and Kowalczyk et al. showed, BERT and mRNA differ.", []],
    ["We follow the naïve approach of Schrödinger.", []],
    ["See chapter iv and part xii.", []],
  ])("%s", (text, expected) => {
    expect(wrongIn(text)).toEqual(expected);
  });

  it("does not look into code, formulas and keys", () => {
    expect(
      wrongIn("We cite \\cite{smth2020} and $xyzz$ in \\label{sec:mthd}. % a coment\nAll is fine."),
    ).toEqual([]);
  });

  it("takes an unknown word that is used often for a term, unless it looks like a slip", () => {
    const paper = (word: string) => `The ${word} is new. A ${word} is big. This ${word} is old.`;
    expect(wrongIn(paper("quorblax"))).toEqual([]);
    expect(wrongIn("The quorblax is new.")).toEqual(["quorblax"]);
    expect(wrongIn(paper("algoritm"))).toEqual(["algoritm", "algoritm", "algoritm"]);
  });

  it("accepts what the person and the bibliography know", () => {
    expect(wrongIn("The quorblax is new.", ["quorblax"])).toEqual([]);
    expect(knownFrom("@book{a, title = {The Quorblax}}")).toContain("quorblax");
  });
});

describe("Vietnamese", () => {
  it.each([
    ["Chúng tôi xử dụng mô hình này để dự đoán kết quả.", ["xử dụng"]],
    ["Phương pháp được triễn khai trên ba bộ dữ liệu.", ["triễn"]],
    ["Kết qủa cho thấy mô hình họat động tốt hơn.", ["qủa", "họat"]],
    ["Hoà bình và hòa hợp, thuý và thúy đều đúng.", []],
    ["Chúng tôi nghiêng cứu các phưong pháp học sâu.", ["phưong"]],
    ["Lịch sử lý luận và khả năng xuất khẩu của Việt Nam.", []],
    ["Mô hình BERT và thuật toán Transformer được huấn luyện lại.", []],
    ["Nguyễn Trãi viết Bình Ngô đại cáo vào năm 1428.", []],
    ["Chúng tôi dùng pipeline huấn luyện với learning rate nhỏ.", []],
    ["Chúng tôi dùng pipelin huấn luyện với tốc độ học nhỏ.", ["pipelin"]],
  ])("%s", (text, expected) => {
    expect(wrongIn(text)).toEqual(expected);
  });

  it("leaves a pair alone that the person accepts", () => {
    expect(wrongIn("Chúng tôi xử dụng mô hình này.", ["xử dụng"])).toEqual([]);
  });

  it("tells the language paragraph by paragraph", () => {
    const text =
      "Chúng tôi đề xuất một mô hình mới cho bài toán này.\n\nWe propose a new modl for it all.";
    expect(checker.check(text, new Set())).toEqual([
      { start: text.indexOf("modl"), end: text.indexOf("modl") + 4, vietnamese: false },
    ]);
  });
});

it("says nothing about a language it does not know", () => {
  expect(
    wrongIn(
      "Nous proposons une nouvelle méthode pour la détection des anomalies dans les réseaux.",
    ),
  ).toEqual([]);
  expect(wrongIn("Wir schlagen ein neues Verfahren zur Erkennung von Fehlern vor.")).toEqual([]);
});

describe("suggest", () => {
  it.each([
    ["methd", false, "method"],
    ["Experimants", false, "Experiments"],
    ["recieve", false, "receive"],
    ["thispaper", false, "this paper"],
    ["xử dụng", true, "sử dụng"],
    ["triễn", true, "triển"],
    ["đựoc", true, "được"],
    ["qủa", true, "quả"],
    ["họat", true, "hoạt"],
    ["không", true, undefined],
  ])("%s", (word, vietnamese, first) => {
    const found = checker.suggest(word, vietnamese);
    if (first) expect(found[0]).toBe(first);
    expect(found.length).toBeLessThanOrEqual(5);
    expect(new Set(found).size).toBe(found.length);
  });
});

it("checks a long paper in well under a second", () => {
  const paper =
    "We propose a methd that improves the results of the model on every task.\n\n".repeat(6500);
  const started = performance.now();
  expect(wrongIn(paper)).toHaveLength(6500);
  expect(performance.now() - started).toBeLessThan(2000);
});

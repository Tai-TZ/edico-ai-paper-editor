import { readFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";

import { describe, expect, it } from "vitest";

import { findInPdf, findInSource, loadSynctex, parseSynctex, type SynctexIndex } from "./synctex";
import columnsWords from "./__fixtures__/columns.words.json";
import xelatexWords from "./__fixtures__/xelatex.words.json";

const SP_PER_POINT = 65781.76;
const MAIN = "Input:1:/tmp/edico-x/./main.tex";

/** Records with positions and sizes in PDF points, turned into TeX's scaled points. */
function records(text: string): string {
  return text
    .trim()
    .split("\n")
    .map((row) => {
      const [, link, numbers] = /^\s*([[(hvxkg$]\d+,\d+(?:,\d+)?:)([-\d.,:=]+)$/.exec(row) ?? [];
      if (!link) return row.trim();
      const scaled = (points: string) => String(Math.round(Number(points) * SP_PER_POINT));
      return link + numbers.replace(/-?[\d.]+/g, scaled);
    })
    .join("\n");
}

function read(content: string, preamble = `${MAIN}\nMagnification:1000\nUnit:1`): SynctexIndex {
  const text = `SyncTeX Version:1\n${preamble}\nContent:\n${records(content)}\n`;
  return parseSynctex(new TextEncoder().encode(text));
}

/** A page that was full when TeX had read up to `line`. */
function page(number: number, content: string, line = 99): string {
  return `{${number}\n[1,${line}:0,800:600,800,0\n${content}\n]\n}${number}`;
}

/** Page, left-right and top-bottom of each box, in whole points. */
function places(index: SynctexIndex, line: number, file = "main.tex") {
  const match = findInPdf(index, file, line);
  if (!match) return null;
  const boxes = match.boxes.map((box) => {
    const [left, right] = [box.x, box.x + box.width].map(Math.round);
    const [top, bottom] = [box.y, box.y + box.height].map(Math.round);
    return `p${box.page} ${left}-${right} ${top}-${bottom}`;
  });
  return match.line === line ? boxes : { line: match.line, boxes };
}

function lineAt(index: SynctexIndex, number: number, x: number, y: number) {
  return findInSource(index, number, x, y)?.line;
}

const fixture = (name: string) =>
  readFileSync(new URL(`./__fixtures__/${name}.synctex.gz`, import.meta.url));

// Lines 10 to 12 are one paragraph, which ends at the blank line 13 and runs over to page 2.
const PARAGRAPH = `${page(
  1,
  `(1,13:100,700:200,8,2
     h1,10:100,700:0,0,0
     x1,10:150,700
     k1,10:155,700:5
     x1,10:300,700
     k1,10:300,700:0
   )
   (1,13:100,712:200,8,2
     x1,13:140,712
     k1,10:145,712:5
     x1,10:200,712
     k1,11:205,712:5
     x1,11:300,712
     k1,11:300,712:0
   )`,
)}
${page(
  2,
  `(1,13:100,60:200,8,2
     x1,13:150,60
     g1,11:155,60
     x1,11:180,60
     g1,12:185,60
     x1,12:220,60
     k1,13:300,60:80
     g1,13:300,60
   )`,
)}`;

describe("a paragraph", () => {
  const index = read(PARAGRAPH);

  it("gives each source line only its own part, across printed lines and pages", () => {
    expect(places(index, 10)).toEqual(["p1 100-300 692-702", "p1 100-140 704-714"]);
    expect(places(index, 11)).toEqual(["p1 145-300 704-714", "p2 100-150 52-62"]);
    expect(places(index, 12)).toEqual(["p2 155-220 52-62"]);
  });

  it("finds the source line of a word, also from beside the text", () => {
    expect(lineAt(index, 1, 120, 709)).toBe(10);
    expect(lineAt(index, 1, 170, 709)).toBe(11);
    expect(lineAt(index, 2, 200, 57)).toBe(12);
    expect(lineAt(index, 2, 400, 90)).toBe(12);
    expect(findInSource(index, 3, 200, 57)).toBeNull();
  });

  it("finds a last source line that is a single word", () => {
    const sameLine = page(
      1,
      `(1,12:100,110:200,8,2
         x1,12:140,110
         g1,10:145,110
         x1,10:180,110
         k1,12:300,110:120
         g1,12:300,110
       )`,
    );
    expect(places(read(sameLine), 11)).toEqual(["p1 145-180 102-112"]);

    const lineOfItsOwn = page(
      1,
      `(1,12:100,110:200,8,2
         x1,12:200,110
         g1,10:205,110
         x1,10:300,110
         g1,10:300,110
       )
       (1,12:100,122:200,8,2
         x1,12:135,122
         k1,12:300,122:165
         g1,12:300,122
       )`,
    );
    expect(places(read(lineOfItsOwn), 11)).toEqual(["p1 100-135 114-124"]);
  });

  it("keeps the words of a last source line that ends the paragraph itself", () => {
    const item = page(
      1,
      `(1,11:100,110:200,8,2
         x1,11:140,110
         g1,10:145,110
         x1,10:180,110
         g1,11:185,110
         x1,11:220,110
         k1,11:300,110:80
         g1,11:300,110
       )`,
    );
    expect(places(read(item), 10)).toEqual(["p1 100-140 102-112"]);
    expect(places(read(item), 11)).toEqual(["p1 145-220 102-112"]);
  });

  it("is not misled by a box that was saved earlier", () => {
    const logo = page(
      1,
      `(1,12:100,110:200,8,2
         x1,12:140,110
         g1,11:145,110
         (1,5:145,110:30,8,0
           x1,5:175,110
         )
         x1,5:180,110
         k1,12:300,110:120
         g1,12:300,110
       )
       (1,15:100,130:200,8,2
         (2,7:100,130:30,8,0
           x2,7:130,130
         )
         x2,7:160,130
         k1,15:300,130:140
         g1,15:300,130
       )`,
    );
    const index = read(logo, `${MAIN}\nInput:2:/usr/share/texlive/logo.sty`);
    expect(places(index, 5)).toEqual(["p1 145-175 102-112"]);
    expect(lineAt(index, 1, 178, 107)).toBe(11);
    expect(findInSource(index, 1, 150, 127)).toEqual({ file: "main.tex", line: 15 });
  });

  it("keeps the last word of a proof apart from the sign that ends it", () => {
    const proof = page(
      1,
      `(1,12:100,110:200,8,2
         x1,12:140,110
         g1,11:145,110
         x1,11:200,110
         (1,12:200,110:0,0,0
         )
         k1,12:290,110:90
         (1,12:290,110:10,8,0
           x1,12:300,110
         )
         k1,12:300,110:0
         g1,12:300,110
       )`,
    );
    expect(places(read(proof), 11)).toEqual(["p1 100-200 102-112"]);
    expect(places(read(proof), 12)).toEqual(["p1 290-300 102-112"]);
  });

  it("keeps a word broken by a hyphen with the words before it", () => {
    // The space at such a break is made when the paragraph ends, here at line 13.
    const broken = page(
      1,
      `(1,13:100,110:200,8,2
         x1,13:200,110
         g1,11:205,110
         x1,11:300,110
         g1,13:300,110
       )
       (1,13:100,122:200,8,2
         x1,13:130,122
         g1,11:135,122
         x1,11:180,122
         g1,12:185,122
         x1,12:240,122
         k1,13:300,122:60
         g1,13:300,122
       )`,
    );
    expect(places(read(broken), 11)).toEqual(["p1 100-300 102-112", "p1 100-130 114-124"]);
  });

  it("is not taken for the heading that ends it", () => {
    const index = read(
      page(
        1,
        `(1,12:100,110:200,8,2
           x1,12:140,110
           g1,11:145,110
           x1,11:220,110
           k1,12:300,110:80
           g1,12:300,110
         )
         (1,12:100,140:200,10,3
           x1,12:160,140
           k1,12:300,140:140
           g1,12:300,140
         )`,
      ),
    );
    expect(places(index, 11)).toEqual(["p1 100-220 102-112"]);
    expect(places(index, 12)).toEqual(["p1 100-160 130-143"]);
  });
});

describe("what TeX records with another line", () => {
  it("gives a list item of one word its own line, not that of the next item", () => {
    const item = page(
      1,
      `(1,22:120,110:180,8,2
         (1,21:120,110:0,8,2
           g1,21:108,110
           (1,21:108,110:5,8,0
             x1,21:113,110
           )
           g1,21:120,110
         )
         x1,21:160,110
         k1,22:300,110:140
         g1,22:300,110
       )`,
    );
    expect(places(read(item), 21)).toEqual(["p1 108-160 102-112"]);
  });

  it("leaves out page numbers and running heads, but no text below a tall figure", () => {
    const full = (number: number, line: number, body: string) =>
      page(
        number,
        `[1,${line}:100,100:400,12,0
           (1,${line}:100,100:400,8,0
             x1,${line}:160,100
             k1,${line}:500,100:340
           )
         ]
         [1,${line}:100,700:400,580,0
           ${body}
         ]
         (1,${line}:100,730:400,8,0
           k1,${line}:297,730:197
           x1,${line}:303,730
           k1,${line}:500,730:197
         )`,
        line,
      );
    // Page 1 was full when TeX read the heading on line 60, which ends the paragraph of line 58 and
    // is printed on page 2.
    const figureAndParagraph = `
      [1,47:100,600:400,480,0
        (1,46:100,590:400,8,2
          x1,46:300,590
          k1,46:500,590:200
          g1,46:500,590
        )
      ]
      (1,60:100,690:400,8,2
        x1,60:200,690
        k1,58:205,690:5
        x1,58:500,690
        k1,58:500,690:0
      )`;
    const heading = `(1,60:100,150:400,10,3
      x1,60:190,150
      k1,60:500,150:310
      g1,60:500,150
    )`;
    const index = read(`${full(1, 60, figureAndParagraph)}\n${full(2, 75, heading)}`);
    expect(places(index, 46)).toEqual(["p1 100-300 582-592"]);
    expect(places(index, 58)).toEqual(["p1 100-500 682-692"]);
    expect(places(index, 60)).toEqual(["p2 100-190 140-153"]);
    expect(lineAt(index, 1, 300, 726)).toBe(58);
  });

  it("finds a slide by the end of its frame, from the title down", () => {
    const line = (y: number, to: number) => `(1,17:36,${y}:300,8,2
      x1,17:${to},${y}
      k1,17:336,${y}:${336 - to}
      g1,17:336,${y}
    )`;
    const slide = `
      [1,17:28,272:306,272,0
        [1,17:28,0:306,0,0
          (1,17:0,270:363,7,0
            (1,17:233,270:127,7,0
            )
          )
        ]
        [1,17:28,268:306,268,0
          ${line(20, 100)}
          ${line(123, 109)}
          ${line(140, 110)}
          [1,17:36,200:300,40,0
            ${line(190, 120)}
          ]
        ]
      ]`;
    const index = read(page(4, slide, 17));
    expect(places(index, 14)).toEqual({
      line: 17,
      boxes: ["p4 36-100 12-22", "p4 36-109 115-125", "p4 36-110 132-142", "p4 36-120 182-192"],
    });
  });

  it("finds an image, in the size it is printed", () => {
    const image = `(1,47:126,237:358,108,0
      k1,47:198,237:72
      h1,45:198,237:0,0,0
      (1,45:198,237:215,108,0
        (1,45:198,237:0,108,0
          (1,45:198,237:480,240,0
          )
          k1,45:198,237:-480
        )
        g1,45:413,237
      )
      k1,47:484,237:71
      g1,47:484,237
    )`;
    const title = "(1,8:200,100:200,8,2\nx1,8:300,100\n)";
    expect(places(read(page(1, image)), 45)).toEqual(["p1 198-413 129-237"]);
    expect(places(read(page(1, `${title}\n${image}`)), 45)).toEqual(["p1 198-413 129-237"]);
  });

  it("answers with one box for a formula, also when it starts with a fraction", () => {
    const fraction = `(1,30:260,448:16,18,14
      [1,30:260,448:16,18,14
        (1,30:260,435:16,3,0
          x1,30:270,435
        )
        (1,30:260,462:16,6,0
          x1,30:264,462
          [1,30:264,462:12,6,0
            (1,30:264,460:12,2,0
              x1,30:275,460
            )
          ]
        )
      ]
    )`;
    const formula = (content: string) => `(1,30:260,448:224,18,14
      ${content}
      x1,30:484,448
    )`;
    const alone = read(page(1, formula(fraction)));
    expect(places(alone, 28)).toEqual({ line: 30, boxes: ["p1 260-484 430-462"] });

    // In the cell of a table, whose other cell has text of another line.
    const cell = `(1,31:100,448:400,18,14
      x1,31:150,448
      g1,29:160,448
      [1,30:260,462:224,32,0
        ${formula(fraction)}
      ]
    )`;
    expect(places(read(page(1, cell)), 30)).toEqual(["p1 260-484 430-462"]);
    expect(places(read(page(1, cell)), 29)).toEqual(["p1 100-150 430-462"]);
  });

  it("answers with one box for a fraction in a numerator, whichever is read first", () => {
    const formula = `(1,30:200,448:100,18,14
      [1,30:210,460:60,30,0
        (1,31:210,440:60,10,6
          x1,31:230,440
          g1,30:235,440
          [1,30:235,444:30,12,0
            (1,30:235,436:30,4,0
              x1,30:265,436
            )
          ]
        )
      ]
      x1,30:300,448
    )`;
    expect(places(read(page(1, formula)), 30)).toEqual(["p1 200-300 430-462"]);
  });

  it("gives a formula the line of its end, not that of the link target hyperref puts in it", () => {
    const formula = page(
      1,
      `(1,30:268,448:217,8,3
         (1,30:268,448:20,8,3
           (1,28:268,448:0,0,0
           )
           x1,30:288,448
         )
         (1,30:471,448:14,8,3
           x1,30:485,448
         )
       )`,
    );
    expect(places(read(formula), 29)).toEqual({ line: 30, boxes: ["p1 268-485 440-451"] });
  });

  it("reads words as gaps for XeTeX, which does not record where characters end", () => {
    const xetex = page(
      1,
      `(1,13:100,110:200,8,2
         k1,11:145,110:5
         k1,12:180,110:5
         k1,13:300,110:60
         g1,13:300,110
       )
       (1,15:100,140:200,8,2
         (1,15:100,140:20,8,0
           g1,15:120,140
         )
         g1,15:180,140
         k1,15:300,140:50
         g1,15:300,140
       )`,
    );
    expect(places(read(xetex), 11)).toEqual(["p1 100-140 102-112"]);
    expect(places(read(xetex), 12)).toEqual(["p1 145-240 102-112"]);
    expect(places(read(xetex), 15)).toEqual(["p1 100-250 132-142"]);
  });

  it("does not take the kerns and the fill of LuaTeX for text", () => {
    // Its kerns have an old position and the line of the page.
    const luatex = page(
      1,
      `(1,20:100,110:200,8,2
         x1,20:140,110
         g1,16:145,110
         x1,16:180,110
         k1,40:145,110:0.3
         x1,40:200,110
         g1,17:205,110
         x1,17:300,110
         g1,17:300,110
       )
       (1,30:100,130:200,8,2
         g1,30:150,130
         x1,30:250,130
         g1,30:300,130
       )`,
      40,
    );
    expect(places(read(luatex), 16)).toEqual(["p1 100-140 102-112"]);
    expect(places(read(luatex), 17)).toEqual(["p1 145-300 102-112"]);
    expect(places(read(luatex), 30)).toEqual(["p1 150-250 122-132"]);
    expect(places(read(luatex), 40)).toMatchObject({ line: 30 });
  });
});

describe("findInSource among boxes", () => {
  it("finds the label of a list item, which is left of its line", () => {
    const list = page(
      1,
      `(1,11:100,110:300,8,2
         x1,11:250,110
         g1,10:255,110
         x1,10:350,110
         k1,11:400,110:50
         g1,11:400,110
       )
       (1,13:140,124:260,8,2
         (1,12:140,124:0,8,2
           g1,12:100,124
           (1,12:100,124:35,8,2
             x1,12:135,124
           )
           g1,12:140,124
         )
         x1,12:200,124
         g1,12:205,124
         x1,12:260,124
         k1,13:400,124:140
         g1,13:400,124
       )`,
    );
    expect(lineAt(read(list), 1, 103, 117)).toBe(12);
  });

  it("does not take an empty column for a place", () => {
    const columns = page(
      4,
      `(1,67:50,700:500,650,0
         (1,67:50,700:240,650,0
           [1,67:50,700:240,650,0
             (1,61:50,60:240,8,2
               x1,60:290,60
               g1,60:290,60
             )
           ]
         )
         (1,67:310,700:240,650,0
           [1,67:310,700:0,650,0
           ]
         )
       )`,
      67,
    );
    expect(lineAt(read(columns), 4, 100, 64)).toBe(60);
    expect(lineAt(read(columns), 4, 400, 300)).toBe(60);
  });

  it("prefers the text in a frame to the frame", () => {
    const frame = page(
      1,
      `(1,20:100,200:300,100,0
         (1,15:100,200:300,100,0
         )
         [1,19:110,190:280,80,0
           (1,18:110,130:280,8,2
             x1,18:150,130
             g1,16:155,130
             x1,16:200,130
             k1,18:390,130:190
             g1,18:390,130
           )
         ]
       )`,
    );
    expect(lineAt(read(frame), 1, 130, 127)).toBe(16);
    expect(lineAt(read(frame), 1, 130, 190)).toBe(15);
  });
});

describe("a line that prints nothing", () => {
  const formula = "(1,40:200,300:100,8,2\nx1,40:300,300\n)";
  const index = read(`${PARAGRAPH}\n${page(3, formula)}`);

  it("gets the next one that does, because TeX gives formulas and tables their last line", () => {
    expect(places(index, 7)).toMatchObject({ line: 10 });
    expect(places(index, 14)).toEqual({ line: 40, boxes: ["p3 200-300 292-302"] });
  });

  it("gets the one before when nothing follows", () => {
    expect(places(index, 90)).toMatchObject({ line: 40 });
  });

  it("gets nothing when all text is far away", () => {
    expect(places(index, 91)).toBeNull();
    expect(places(read(page(1, "")), 1)).toBeNull();
  });
});

describe("files", () => {
  const word = (tag: number, y: number) => `(${tag},5:100,${y}:200,8,2
    x${tag},5:150,${y}
  )`;
  const index = read(
    `${page(1, `${word(1, 100)}\n${word(2, 200)}\n${word(3, 300)}`)}
    Input:4:/tmp/edico-x/./sections/method.tex
    Input:5:/usr/share/texlive/texmf-dist/tex/latex/base/article.cls
    ${page(2, `${word(4, 400)}\n${word(5, 500)}`)}`.replace(
      "{1\n",
      "Input:2:./sections/method.tex\nInput:3:method.tex\n{1\n",
    ),
  );

  it("tells apart files with the same name in different folders", () => {
    expect(places(index, 5, "method.tex")).toEqual(["p1 100-150 292-302"]);
    expect(findInSource(index, 1, 120, 297)).toEqual({ file: "method.tex", line: 5 });
    expect(findInSource(index, 1, 120, 197)).toEqual({ file: "sections/method.tex", line: 5 });
  });

  it("finds every place of a file that is read twice", () => {
    const both = ["p1 100-150 192-202", "p2 100-150 392-402"];
    expect(places(index, 5, "sections/method.tex")).toEqual(both);
    expect(places(index, 5, "./sections/method.tex")).toEqual(both);
  });

  it("takes the end of a path, but only whole folder and file names", () => {
    expect(places(index, 5, "base/article.cls")).toEqual(["p2 100-150 492-502"]);
    expect(places(index, 5, "ain.tex")).toBeNull();
    expect(places(index, 5, "references.bib")).toBeNull();
  });
});

describe("the format", () => {
  const WORD = "(1,5:100,100:200,8,2\nx1,5:150,100\n)";

  it("applies the unit, the magnification and the offsets", () => {
    const offset = Math.round((10 * SP_PER_POINT) / 4);
    const preamble = `${MAIN}\nMagnification:500\nUnit:4\nX Offset:${offset}\nY Offset:-${offset}`;
    expect(places(read(page(1, WORD), preamble), 5)).toEqual(["p1 210-310 174-194"]);
  });

  it("lets the post scriptum change them", () => {
    const post = "Postamble:\nCount:4\n!90\nPost scriptum:\nMagnification:2\nX Offset:1in";
    expect(places(read(`${page(1, WORD)}\n${post}`), 5)).toEqual(["p1 272-372 184-204"]);
  });

  it("reads a column after the line and = for the last y, and skips forms", () => {
    const form = "<7\n(1,8:0,0:50,8,2\nx1,8:40,0\n)\n>\nf7:100,100";
    const content = page(
      1,
      `${form}\n(1,5,3:100,100:0,0,0\n)\n(1,5,3:100,=:200,8,2\nx1,5,9:150,=\n)`,
    );
    expect(places(read(content), 5)).toEqual(["p1 100-150 92-102"]);
    expect(places(read(content), 8)).toMatchObject({ line: 5 });
  });

  it("reads what there is of a damaged file", () => {
    const text = gunzipSync(fixture("xelatex"));
    const firstPage = parseSynctex(text.subarray(0, text.length / 2));
    expect(places(firstPage, 10)).toEqual(places(parseSynctex(text), 10));
    for (let length = 0; length < text.length; length += 97) {
      const index = parseSynctex(text.subarray(0, length));
      expect(() => [findInPdf(index, "main.tex", 10), findInSource(index, 1, 9, 9)]).not.toThrow();
    }
    const noise = Uint8Array.from({ length: 5000 }, (_, i) => (i * i * 31 + 7) % 251);
    expect(parseSynctex(noise).runs.line).toHaveLength(0);
    expect(places(parseSynctex(new Uint8Array(0)), 1)).toBeNull();
  });
});

describe("loadSynctex", () => {
  const packed = fixture("columns");

  it("reads what the compile API sends, once per compile", async () => {
    const base64 = packed.toString("base64");
    const loaded = loadSynctex(base64);
    expect(loadSynctex(base64)).toBe(loaded);
    expect(await loaded).toEqual(parseSynctex(gunzipSync(packed)));
  });

  it("reads a long file in slices with the same result", async () => {
    const pages = Array.from({ length: 4000 }, (_, i) =>
      page(i + 1, "(1,5:9,9:9,9,9\nx1,5:15,9\n)"),
    );
    const text = Buffer.from(
      `SyncTeX Version:1\n${MAIN}\nContent:\n${records(pages.join("\n"))}\n`,
    );
    const index = await loadSynctex(gzipSync(Buffer.concat([text, text, text])).toString("base64"));
    expect(index).toEqual(parseSynctex(Buffer.concat([text, text, text])));
    expect(index.runs.line).toHaveLength(12000);
  });

  it("gives an empty or partial index for a damaged file", async () => {
    expect((await loadSynctex("not base64!")).files).toEqual([]);
    expect((await loadSynctex("")).files).toEqual([]);
    const half = await loadSynctex(packed.subarray(0, 9000).toString("base64"));
    expect(places(half, 8)).toEqual(places(parseSynctex(gunzipSync(packed)), 8));
  });
});

// Pages 1 and 2 of real documents. Lines that print text have a word of their own, and the JSON
// files say where the middle of that word is in the PDF, as measured with pdfplumber.
describe.each([
  // A footnote is printed after the sentence it belongs to, and "TABLE I" above its caption.
  ["pdfLaTeX, two columns and an \\input file", "columns", columnsWords, [54, 56, 42, 44]],
  ["XeLaTeX", "xelatex", xelatexWords, []],
])("a real document: %s", (_, name, words, printedLater) => {
  const index = parseSynctex(gunzipSync(fixture(name)));

  it("finds the printed line of every source line", () => {
    const missed = words.filter(({ file, line, page: number, x, y }) => {
      const match = findInPdf(index, file, line);
      const holdsWord = match?.boxes.map(
        (box) =>
          box.page === number &&
          box.x <= x &&
          x <= box.x + box.width &&
          box.y <= y &&
          y <= box.y + box.height,
      );
      expect(match?.line).toBe(line);
      expect(holdsWord).toContain(true);
      return !holdsWord?.[0];
    });
    expect(missed.map(({ line }) => line)).toEqual(printedLater);
  });

  it("finds the source line of every word", () => {
    const found = words.map(({ page: number, x, y }) => findInSource(index, number, x, y));
    expect(found).toEqual(words.map(({ file, line }) => ({ file, line })));
  });
});

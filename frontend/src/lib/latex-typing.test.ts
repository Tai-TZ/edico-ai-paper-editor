import { describe, expect, it } from "vitest";

import {
  erasePair,
  inMath,
  indent,
  newLine,
  outdent,
  toggleComment,
  toggleStyle,
  typePair,
  type TextState,
  type TextStyle,
} from "./latex-typing";

/** "a [b] c" → "a b c" with "b" selected; "a| b" → a caret. */
function read(marked: string): TextState {
  const caret = marked.indexOf("|");
  if (caret >= 0) {
    return { text: marked.slice(0, caret) + marked.slice(caret + 1), start: caret, end: caret };
  }
  const start = marked.indexOf("«");
  const end = marked.indexOf("»") - 1;
  return { text: marked.replace("«", "").replace("»", ""), start, end };
}

function show(state: TextState | "no" | null): string | null {
  if (state === null || state === "no") return state;
  const { text, start, end } = state;
  if (start === end) return `${text.slice(0, start)}|${text.slice(start)}`;
  return `${text.slice(0, start)}«${text.slice(start, end)}»${text.slice(end)}`;
}

const styled = (marked: string, style: TextStyle = "bold") =>
  show(toggleStyle(read(marked), style));

describe("inMath", () => {
  it.each([
    ["a $x|$ b", true],
    ["a $x$ b|", false],
    ["costs \\$5 or|", false],
    ["\\(x|\\)", true],
    ["\\[ x \\] y|", false],
    ["$$x|$$", true],
    ["\\begin{align*}\n x &= |", true],
    ["\\begin{equation}x\\end{equation} |", false],
    ["\\begin{itemize} |", false],
    ["$x \\text{ for |}$", false],
    ["$x \\text{ for } y|$", true],
    ["% it's $5\nand|", false],
    ["$x % a |", false],
    ["% a $x|", true],
    // An empty line ends a formula that was never closed.
    ["one $ sign\n\nnext|", false],
    ["one $ sign\n \t\nnext|", false],
    ["one $ sign\nnext|", true],
    ["\n|", false],
  ])("%j is %s", (marked, expected) => {
    const { text, start } = read(marked);
    expect(inMath(text, start)).toBe(expected);
  });
});

describe("toggleStyle", () => {
  it.each([
    ["a «big» win", "a \\textbf{«big»} win"],
    ["a« big »win", "a \\textbf{«big»} win"],
    ["see $«x»$", "see $\\mathbf{«x»}$"],
    ["$x \\text{ «if» }$", "$x \\text{ \\textbf{«if»} }$"],
    ["a |b", "a \\textbf{|}b"],
    ["$|$", "$\\mathbf{|}$"],
    // The word around the caret, in Vietnamese too
    ["một ph|ương pháp", "một \\textbf{ph|ương} pháp"],
  ])("%j becomes bold", (before, after) => {
    expect(styled(before)).toBe(after);
  });

  it.each([
    ["a \\textbf{«big»} win", "a «big» win"],
    ["a «\\textbf{big}» win", "a «big» win"],
    ["a \\textbf{b|ig} win", "a b|ig win"],
    ["a \\textbf{very «big»} win", "a very «big» win"],
    ["\\textbf{a \\emph{«b»}}", "a \\emph{«b»}"],
    ["$\\boldsymbol{«x»}$", "$«x»$"],
    ["a \\textbf{|} b", "a | b"],
    ["{ % a \\textbf{«b»}", "{ % a «b»"],
  ])("%j is no longer bold", (before, after) => {
    expect(styled(before)).toBe(after);
  });

  it("steps out of what was just typed in bold", () => {
    expect(styled("a \\textbf{big|} win")).toBe("a \\textbf{big}| win");
  });

  it("knows italic by its three names", () => {
    expect(styled("«a»", "italic")).toBe("\\textit{«a»}");
    expect(styled("\\emph{«a»}", "italic")).toBe("«a»");
    expect(styled("$\\mathit{«a»}$", "italic")).toBe("$«a»$");
    expect(styled("\\textbf{«a»}", "italic")).toBe("\\textbf{\\textit{«a»}}");
  });

  it("is undone by the same key, whatever was selected", () => {
    for (const marked of [
      "a «big» win",
      "«one\n\ntwo»",
      "«Method & Accuracy \\\\»",
      "«\\item one\n\\item[b] two»",
    ]) {
      const once = toggleStyle(read(marked), "bold") as TextState;
      expect(once.text).not.toBe(read(marked).text);
      expect((toggleStyle(once, "bold") as TextState).text).toBe(read(marked).text);
    }
  });

  it.each([
    ["«one\n\ntwo»", "«\\textbf{one}\n\n\\textbf{two}»"],
    [
      "«Method & R\\&D & $F_1$ \\\\ \\midrule»",
      "«\\textbf{Method} & \\textbf{R\\&D} & \\textbf{$F_1$}» \\\\ \\midrule",
    ],
    ["«\\item one\n  \\item[b] two»", "\\item «\\textbf{one}\n  \\item[b] \\textbf{two}»"],
  ])("gives each part of %j its own command", (before, after) => {
    const { text } = toggleStyle(read(before), "bold") as TextState;
    expect(text).toBe(after.replace(/[«»]/g, ""));
  });

  it.each([
    "«a} b»",
    "a \\textbf{«b} c»",
    "«\\section{A}\ntext»",
    "«a\n% note»",
    "«a $x» $",
    "\\al|pha",
    "«\\begin{center}»",
  ])("does nothing where LaTeX would break: %j", (marked) => {
    expect(styled(marked)).toBe("no");
  });
});

describe("toggleComment", () => {
  const toggled = (marked: string) => show(toggleComment(read(marked)));

  it.each([
    ["a|b\nc", "% a|b\nc"],
    ["«a\n    b\n\n  c»\nd", "% «a\n%     b\n\n%   c»\nd"],
    ["  «a\n    b»", "  % «a\n  %   b»"],
    ["|", "% |"],
    // The line the selection only reaches the start of
    ["«a\n»b", "% «a\n»b"],
    ["% a\n«% b\nc»", "% a\n% «% b\n% c»"],
  ])("%j is commented out", (before, after) => {
    expect(toggled(before)).toBe(after);
  });

  it.each([
    ["% a|b", "a|b"],
    ["%a|b", "a|b"],
    ["%% a|", "% a|"],
    ["  % «a\n\n  %   b»", "  «a\n\n    b»"],
    ["|% a", "|a"],
  ])("%j is brought back", (before, after) => {
    expect(toggled(before)).toBe(after);
  });
});

describe("indentation", () => {
  it("moves the selected lines, and types spaces without a selection", () => {
    expect(show(indent(read("a|b")))).toBe("a  |b");
    expect(show(indent(read("«a\n\nb»\nc")))).toBe("  «a\n\n  b»\nc");
  });

  it("goes back one step at a time", () => {
    expect(show(outdent(read("    a|")))).toBe("  a|");
    expect(show(outdent(read("«\ta\n b\nc»")))).toBe("«a\nb\nc»");
    expect(outdent(read("a|"))).toBeNull();
  });
});

describe("newLine", () => {
  const entered = (marked: string, plain = false) => show(newLine(read(marked), plain));

  it("keeps the indentation, and leaves a plain line to the browser", () => {
    expect(entered("  a|")).toBe("  a\n  |");
    expect(entered("  a| b")).toBe("  a\n  | b");
    expect(entered("  a «b» c")).toBe("  a \n  | c");
    expect(entered("a|")).toBeNull();
    expect(entered("|  a")).toBeNull();
  });

  it("goes on with the list", () => {
    expect(entered("  \\item one|\n\\end{itemize}")).toBe(
      "  \\item one\n  \\item |\n\\end{itemize}",
    );
    expect(entered("\\item[A] one|")).toBe("\\item[A] one\n\\item[|] ");
    expect(entered("\\item one|", true)).toBeNull();
    expect(entered("\\item o|ne")).toBeNull();
    expect(entered("\\itemsep 0pt|")).toBeNull();
  });

  it("ends the list on an item that stayed empty", () => {
    expect(entered("\\item one\n  \\item |\n\\end{itemize}\nnext")).toBe(
      "\\item one\n\\end{itemize}\n|\nnext",
    );
    expect(entered("  \\item[a] b\n  \\item[|] \n\\end{description}")).toBe(
      "  \\item[a] b\n\\end{description}\n|",
    );
    expect(entered("  \\item |\n  \\item b")).toBe("  |\n  \\item b");
    expect(entered("a\n  \\begin{itemize}\n    \\item |\n  \\end{itemize}\nb")).toBe("a\n  |\nb");
    expect(entered("\\item |")).toBe("|");
  });

  it("closes an environment that is still open", () => {
    expect(entered("  \\begin{itemize}|")).toBe(
      "  \\begin{itemize}\n    \\item |\n  \\end{itemize}",
    );
    expect(entered("\\begin{tabular}[t]{lcc}|")).toBe(
      "\\begin{tabular}[t]{lcc}\n  |\n\\end{tabular}",
    );
    expect(entered("\\begin{align*}|\nx\n\\end{align*}")).toBeNull();
  });
});

describe("typePair", () => {
  const typed = (marked: string, char: string) => show(typePair(read(marked), char));

  it("closes a brace where nothing follows", () => {
    expect(typed("\\cite|", "{")).toBe("\\cite{|}");
    expect(typed("a | b", "{")).toBe("a {|} b");
    expect(typed("|word", "{")).toBeNull();
    expect(typed("\\|", "{")).toBeNull();
    expect(typed("\\\\|", "{")).toBe("\\\\{|}");
  });

  it("steps over the brace that is there, unless one is missing", () => {
    expect(typed("\\cite{a|}", "}")).toBe("\\cite{a}|");
    expect(typed("\\a{\\b{c|}", "}")).toBeNull();
    expect(typed("last line|}", "}")).toBe("last line}|");
    expect(typed("a|", "}")).toBeNull();
  });

  it("opens and closes a formula", () => {
    expect(typed("let |", "$")).toBe("let $|$");
    expect(typed("let $x|$", "$")).toBe("let $x$|");
    expect(typed("let $x|", "$")).toBeNull();
    expect(typed("$|$", "$")).toBe("$$|");
    expect(typed("$$ x |", "$")).toBeNull();
  });

  it("leaves money and code alone", () => {
    expect(typed("US|", "$")).toBeNull();
    expect(typed("\\|", "$")).toBeNull();
    expect(typed("|x", "$")).toBeNull();
    expect(typed("\\begin{lstlisting}\necho |", "$")).toBeNull();
  });

  it("goes around what is selected", () => {
    expect(typed("a «b» c", "$")).toBe("a $«b»$ c");
    expect(typed("a «b» c", "(")).toBe("a («b») c");
    expect(typed("a «b» c", "[")).toBe("a [«b»] c");
    expect(typed("a «b» c", "x")).toBeNull();
  });

  // The keys [ and ] type letters on a Vietnamese keyboard.
  it.each(["[", "(", "]", "a"])("types %s as it is", (char) => {
    expect(typed("a |", char)).toBeNull();
  });
});

describe("erasePair", () => {
  const erased = (marked: string) => show(erasePair(read(marked)));

  it("takes an empty pair, and only that", () => {
    expect(erased("\\cite{|}")).toBe("\\cite|");
    expect(erased("a $|$")).toBe("a |");
    expect(erased("{a|}")).toBeNull();
    expect(erased("\\{|}")).toBeNull();
    expect(erased("$x$|$y$")).toBeNull();
    expect(erased("|")).toBeNull();
  });
});

describe("in a long text", () => {
  it.each([
    ["one paragraph", "word $x$ \\textbf{b} {".repeat(20_000)],
    ["backslashes", "\\".repeat(300_000)],
    ["comments", "% a ".repeat(75_000)],
    ["begins", "\\begin{".repeat(40_000)],
    ["spaces", `\\item[${" ".repeat(200_000)}`],
    ["short lines", "a\n".repeat(100_000)],
  ])("answers at once: %s", (_, text) => {
    const state = { text, start: text.length, end: text.length };
    const before = performance.now();
    toggleStyle(state, "bold");
    toggleStyle({ text, start: 0, end: text.length }, "bold");
    toggleComment({ text, start: 0, end: text.length });
    newLine(state);
    typePair(state, "$");
    erasePair(state);
    expect(performance.now() - before).toBeLessThan(1500);
  });
});

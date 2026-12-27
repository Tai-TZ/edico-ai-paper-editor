import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { getChatSlashCommands } from "@/lib/chat-commands-i18n";
import { paletteToolText } from "@/lib/palette-tools-i18n";
import { TOOLS_TABS } from "../types";
import { searchEntries } from "./search";
import { PALETTE_TOOLS, chatTools, toolIndex, type PaletteTool, type ToolTarget } from "./tools";

const TOOLS: readonly PaletteTool[] = PALETTE_TOOLS;
const LOCALES = ["en", "vi"] as const;

/** Every value the tools have for one kind of target: the tabs, the commands, the headings. */
function targets<K extends string>(key: K): string[] {
  return TOOLS.flatMap(({ target }: { target: ToolTarget }) =>
    key in target ? [String((target as Record<K, unknown>)[key])] : [],
  );
}

describe("palette tools", () => {
  it("cover every tab of the tools panel", () => {
    expect([...new Set(targets("tab"))].sort()).toEqual([...TOOLS_TABS].sort());
  });

  it.each(LOCALES)("cover every chat command (%s)", (locale) => {
    const commands = getChatSlashCommands(locale).map(({ command }) => command);
    expect(targets("chat").sort()).toEqual(commands.sort());
  });

  it("point at headings that exist in the panels", () => {
    const sources = join(process.cwd(), "src");
    const markup = readdirSync(sources, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => readFileSync(join(sources, file), "utf8"))
      .join("\n");
    for (const heading of targets("heading")) expect(markup).toContain(`id="${heading}"`);
  });

  it("have one id each, and a text in both languages", () => {
    const ids = TOOLS.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const locale of LOCALES) {
      expect(Object.keys(paletteToolText(locale)).sort()).toEqual([...ids].sort());
    }
  });

  it.each(LOCALES)("are described in a few plain words (%s)", (locale) => {
    const texts = Object.values(paletteToolText(locale));
    for (const { title, text } of texts) {
      expect(title.length, title).toBeLessThanOrEqual(48);
      expect(text.length, text).toBeLessThanOrEqual(90);
      expect(`${title} ${text}`).not.toMatch(/[—–·]/);
    }
    const titles = texts.map(({ title }) => title);
    expect(new Set(titles).size).toBe(titles.length);
  });

  it("offer about five tools for each purpose in the first map", () => {
    const counts = new Map<string, number>();
    for (const { group, map } of TOOLS) {
      if (map) counts.set(group, (counts.get(group) ?? 0) + 1);
    }
    expect([...counts.keys()].sort()).toEqual(["check", "find", "submit", "write"]);
    for (const count of counts.values()) expect(count).toBe(5);
  });
});

describe("chat commands", () => {
  it("are listed by a slash, and narrowed by what follows", () => {
    expect(chatTools("/").length).toBe(getChatSlashCommands("en").length);
    expect(chatTools(" /LOGIC")).toEqual(["logicQuick", "logicFull"]);
    expect(chatTools("/logic full")).toEqual(["logicFull"]);
    expect(chatTools("/ask")).toEqual(["askLiterature"]);
  });

  it("are not guessed from other text", () => {
    expect(chatTools("ask")).toEqual([]);
    expect(chatTools("/nothing")).toEqual([]);
  });
});

describe("finding a tool", () => {
  const index = toolIndex();
  const first = (query: string) => searchEntries(index, query).ids[0];

  it.each([
    // By name, or the start of it
    ["compile", "compile"],
    ["word wrap", "lineWrap"],
    ["long lines", "lineWrap"],
    ["comp", "compile"],
    ["save", "save"],
    ["bold", "bold"],
    ["italics", "italic"],
    ["comment out", "commentOut"],
    ["undo", "undo"],
    ["share", "share"],
    ["preflight", "preflight"],
    ["logic", "logic"],
    ["comment", "comments"],
    // In a newcomer's words
    ["apa", "formatReferences"],
    ["bibliography style", "formatReferences"],
    ["works cited", "formatReferences"],
    ["doi", "addReference"],
    ["how do i add a citation", "addReference"],
    ["zotero", "importReferences"],
    ["fake references", "verifyCitations"],
    ["retracted", "referenceHealth"],
    ["similar papers", "relatedWork"],
    ["literature review", "researchTopic"],
    ["research gap", "topicGaps"],
    ["how do i make a table", "insertTable"],
    ["excel", "insertTable"],
    ["insert picture", "insertImage"],
    ["figure", "insertImage"],
    ["upload", "uploadFiles"],
    ["new file", "newFile"],
    ["create a file", "newFile"],
    ["split into files", "newFile"],
    ["grammar", "quickEdit"],
    ["spell check", "nextMisspelling"],
    ["typo", "nextMisspelling"],
    ["red underline", "spelling"],
    ["rewrite", "quickEdit"],
    ["how many words", "wordCount"],
    ["make a pdf", "compile"],
    ["latex error", "fixCompile"],
    ["does not compile", "fixCompile"],
    ["download pdf", "downloadPdf"],
    ["docx", "downloadWord"],
    ["upload to arxiv", "downloadSource"],
    ["which journal", "whereToSubmit"],
    ["where can i publish", "whereToSubmit"],
    ["checklist", "preflight"],
    ["cover letter", "coverLetter"],
    ["letter to the editor", "coverLetter"],
    ["anonymous", "preflight"],
    ["rebuttal", "replyReviewers"],
    ["track changes", "markedChanges"],
    ["restore old version", "versions"],
    ["invite my supervisor", "share"],
    ["chatgpt", "aiStatement"],
    ["viva", "defense"],
    ["deadline", "planDeadline"],
    ["equation", "askDico"],
    ["beginner", "firstPaper"],
    ["write", "firstPaper"],
    ["dark mode", "theme"],
    ["vietnamese", "language"],
    ["price", "plan"],
    ["new paper", "projects"],
    // With a slip of the finger
    ["refrence list", "formatReferences"],
    ["complie", "compile"],
  ])("English: %s", (query, id) => {
    expect(first(query)).toBe(id);
  });

  it.each([
    ["dinh dang tai lieu tham khao", "formatReferences"],
    ["định dạng tài liệu tham khảo", "formatReferences"],
    ["kieu trich dan", "formatReferences"],
    ["them tai lieu tham khao", "addReference"],
    ["nhap tai lieu", "importReferences"],
    ["trich dan gia", "verifyCitations"],
    ["kiem tra trich dan", "verifyCitations"],
    ["bai bi rut", "referenceHealth"],
    ["tim bai bao", "relatedWork"],
    ["tổng quan tài liệu", "researchTopic"],
    ["tong quan nghien cuu", "researchTopic"],
    ["khoang trong nghien cuu", "topicGaps"],
    ["chon de tai", "topicGaps"],
    ["chen bang", "insertTable"],
    ["bang", "insertTable"],
    ["lam sao de them bang", "insertTable"],
    ["lam sao de trich dan mot bai bao", "addReference"],
    ["thêm ảnh", "insertImage"],
    ["ảnh", "insertImage"],
    ["chen hinh", "insertImage"],
    ["tải lên", "uploadFiles"],
    ["tep moi", "newFile"],
    ["tạo file mới", "newFile"],
    ["tach chuong", "newFile"],
    ["ngu phap", "quickEdit"],
    ["viet lai", "quickEdit"],
    ["dem tu", "wordCount"],
    ["bao nhieu tu", "wordCount"],
    ["bien dich", "compile"],
    ["tao pdf", "compile"],
    ["loi", "fixCompile"],
    ["loi bien dich", "fixCompile"],
    ["tai ve", "downloadPdf"],
    ["tải pdf", "downloadPdf"],
    ["ban word", "downloadWord"],
    ["nop o dau", "whereToSubmit"],
    ["tap chi", "whereToSubmit"],
    ["kiem tra truoc khi nop", "preflight"],
    ["thu gui toa soan", "coverLetter"],
    ["thư ngỏ", "coverLetter"],
    ["tra loi phan bien", "replyReviewers"],
    ["danh dau thay doi", "markedChanges"],
    ["khoi phuc ban cu", "versions"],
    ["moi dong tac gia", "share"],
    ["chia se", "share"],
    ["khai bao ai", "aiStatement"],
    ["bao ve luan van", "defense"],
    ["han nop", "planDeadline"],
    ["nguoi moi", "firstPaper"],
    ["che do toi", "theme"],
    ["tieng anh", "language"],
    ["nang cap", "plan"],
    ["bai moi", "projects"],
    ["in dam", "bold"],
    ["chữ nghiêng", "italic"],
    ["an dong", "commentOut"],
    ["hoan tac", "undo"],
    ["luu", "save"],
  ])("Vietnamese: %s", (query, id) => {
    expect(first(query)).toBe(id);
  });
});

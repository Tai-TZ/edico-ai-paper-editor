import { afterEach, describe, expect, it, vi } from "vitest";

import { editField } from "@/lib/edit-field";

/** A field in a browser that types what `execCommand` says, or, without `types`, ignores it. */
function fakeField(value: string, types = true) {
  let [from, to] = [0, 0];
  const field = {
    value,
    setSelectionRange(start: number, end: number) {
      [from, to] = [start, end];
    },
  };
  const execCommand = vi.fn((_command: string, _ui?: boolean, text = "") => {
    if (types) field.value = field.value.slice(0, from) + text + field.value.slice(to);
    return types;
  });
  vi.stubGlobal("document", { execCommand });
  const setText = vi.fn((text: string) => {
    field.value = text;
  });
  return { field: field as unknown as HTMLTextAreaElement, execCommand, setText };
}

afterEach(() => vi.unstubAllGlobals());

describe("editField", () => {
  it.each([
    ["a b", "a \\textbf{b}", "insertText"],
    ["a \\item b", "a b", "delete"],
    ["one two", "one 2 two", "insertText"],
    ["a 😀 b", "a 😁 b", "insertText"],
  ])("types %j into %j", (before, after, command) => {
    const { field, execCommand, setText } = fakeField(before);
    editField(field, after, setText);
    expect(field.value).toBe(after);
    expect(execCommand.mock.calls.map(([name]) => name)).toEqual([command]);
    expect(setText).not.toHaveBeenCalled();
  });

  it("does nothing when the text is there already", () => {
    const { field, execCommand, setText } = fakeField("same");
    editField(field, "same", setText);
    expect(execCommand).not.toHaveBeenCalled();
    expect(setText).not.toHaveBeenCalled();
  });

  it("sets the text where the browser does not type it", () => {
    const { field, setText } = fakeField("a", false);
    editField(field, "ab", setText);
    expect(setText).toHaveBeenCalledExactlyOnceWith("ab");
  });

  it("sets the text when much of it changes", () => {
    const { field, execCommand, setText } = fakeField("line\n".repeat(1000));
    editField(field, "% line\n".repeat(1000), setText);
    expect(execCommand).not.toHaveBeenCalled();
    expect(setText).toHaveBeenCalledOnce();
  });
});

import { EditorSelection, EditorState, type TransactionSpec } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { ensureSyntaxTree } from "@codemirror/language";
import { linkChange, linkText, listIndentChange, taskChange, wrapChange } from "../src/commands.ts";
import { notepadMarkdown } from "../src/language.ts";

function state(doc: string, anchor = 0, head = anchor) {
  return EditorState.create({
    doc,
    selection: EditorSelection.single(anchor, head),
    extensions: EditorState.allowMultipleSelections.of(true),
  });
}

function parsed(doc: string, anchor = 0) {
  const start = EditorState.create({
    doc,
    selection: { anchor },
    extensions: notepadMarkdown(),
  });
  ensureSyntaxTree(start, start.doc.length, 5000);
  return start;
}

function apply(start: EditorState, spec: TransactionSpec | null) {
  if (spec === null) return null;
  const next = start.update(spec).state;
  const { from, to } = next.selection.main;
  return { doc: next.doc.toString(), from, to };
}

describe("tasks from the keyboard", () => {
  it("ticks a task, gives a list item a box and turns a plain line into a task", () => {
    expect(apply(state("- [ ] ship", 4), taskChange(state("- [ ] ship", 4)))?.doc).toBe(
      "- [x] ship",
    );
    expect(apply(state("1. ship"), taskChange(state("1. ship")))?.doc).toBe("1. [ ] ship");
    expect(apply(state("  ship"), taskChange(state("  ship")))?.doc).toBe("  - [ ] ship");
  });

  it("works on every line a selection touches and skips blank lines and headings", () => {
    const start = state("- [ ] a\n- [x] b", 0, 12);
    expect(apply(start, taskChange(start))?.doc).toBe("- [x] a\n- [ ] b");
    const mixed = "# Plan\n\nship";
    const all = state(mixed, 0, mixed.length);
    expect(apply(all, taskChange(all))?.doc).toBe("# Plan\n\n- [ ] ship");
  });

  it("keeps a quote's marks in front of a new box", () => {
    expect(apply(state("> quote"), taskChange(state("> quote")))?.doc).toBe("> - [ ] quote");
    expect(apply(state("> - item"), taskChange(state("> - item")))?.doc).toBe("> - [ ] item");
  });
});

describe("code stays as written", () => {
  it("never ticks or nests a list inside a fenced block", () => {
    const doc = "```\n- [ ] one\n- two\n```";
    expect(taskChange(parsed(doc, 6))).toBeNull();
    expect(listIndentChange(parsed(doc, doc.indexOf("two")), 1)).toBeNull();
  });
});

describe("nesting list items", () => {
  it("finds the sibling above through its continuation lines", () => {
    const doc = "- one\n  continued\n- two";
    const start = state(doc, doc.length);
    expect(apply(start, listIndentChange(start, 1))?.doc).toBe("- one\n  continued\n  - two");
  });

  it("brings children along across blank lines", () => {
    const doc = "- one\n- two\n\n  - child\n- three";
    const start = state(doc, doc.indexOf("two"));
    expect(apply(start, listIndentChange(start, 1))?.doc).toBe(
      "- one\n  - two\n\n    - child\n- three",
    );
  });

  it("nests an item under its sibling's text and brings its children along", () => {
    const doc = "- one\n- two\n  - child\n- three";
    const start = state(doc, doc.indexOf("two"));
    expect(apply(start, listIndentChange(start, 1))?.doc).toBe(
      "- one\n  - two\n    - child\n- three",
    );
  });

  it("nests under a numbered sibling by the width of its number", () => {
    const start = state("1. one\n2. two", 9);
    expect(apply(start, listIndentChange(start, 1))?.doc).toBe("1. one\n   2. two");
  });

  it("lets Tab move focus on with nowhere to nest, and on lines that are not a list", () => {
    expect(listIndentChange(state("- one"), 1)).toBeNull();
    expect(listIndentChange(state("- one"), -1)).toBeNull();
    expect(listIndentChange(state("plain text"), 1)).toBeNull();
  });

  it("nests across the blank lines of a loose list", () => {
    const doc = "- a\n\n- b";
    const start = state(doc, doc.length);
    expect(apply(start, listIndentChange(start, 1))?.doc).toBe("- a\n\n  - b");
  });

  it("lifts an item to its parent's level", () => {
    const doc = "- one\n  - two\n    - deep";
    const start = state(doc, doc.indexOf("two"));
    expect(apply(start, listIndentChange(start, -1))?.doc).toBe("- one\n- two\n  - deep");
  });
});

describe("wrapping a selection", () => {
  it("wraps, then unwraps from either side", () => {
    const doc = "make it bold";
    const start = state(doc, 8, 12);
    const wrapped = apply(start, wrapChange(start, "**"))!;
    expect(wrapped).toEqual({ doc: "make it **bold**", from: 10, to: 14 });
    const inner = state(wrapped.doc, wrapped.from, wrapped.to);
    expect(apply(inner, wrapChange(inner, "**"))?.doc).toBe(doc);
    const outer = state(wrapped.doc, 8, 16);
    expect(apply(outer, wrapChange(outer, "**"))?.doc).toBe(doc);
  });

  it("adds italic to bold rather than taking a star off it", () => {
    const doc = "x **bold** y";
    const inner = state(doc, 4, 8);
    expect(apply(inner, wrapChange(inner, "*"))?.doc).toBe("x ***bold*** y");
    const whole = state(doc, 2, 10);
    expect(apply(whole, wrapChange(whole, "*"))?.doc).toBe("x ***bold*** y");
    expect(apply(inner, wrapChange(inner, "**"))?.doc).toBe("x bold y");
    const both = state("***both***", 3, 7);
    expect(apply(both, wrapChange(both, "*"))?.doc).toBe("**both**");
  });

  it("puts the cursor between the marks when nothing is selected", () => {
    const start = state("a ", 2);
    expect(apply(start, wrapChange(start, "*"))).toEqual({ doc: "a **", from: 3, to: 3 });
  });

  it("keeps brackets in a label as text and fences an address that has them", () => {
    expect(linkText("a]b", "https://x.test/a)b").link).toBe("[a\\]b](<https://x.test/a)b>)");
    expect(linkText("plain", "https://x.test").link).toBe("[plain](https://x.test)");
  });

  it("turns a selection into a link and selects its address", () => {
    const start = state("see docs", 4, 8);
    expect(apply(start, linkChange(start, "https://x.test"))).toEqual({
      doc: "see [docs](https://x.test)",
      from: 11,
      to: 25,
    });
  });
});

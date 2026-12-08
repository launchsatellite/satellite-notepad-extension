import { ensureSyntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { describe, expect, it } from "vitest";
import { notepadMarkdown } from "../src/language.ts";
import {
  activeLines,
  linkAt,
  type Piece,
  pieces,
  tables,
  toggleTask,
} from "../src/live-preview.ts";

function setup(doc: string, cursor: number | null = null) {
  const state = EditorState.create({
    doc,
    selection: { anchor: cursor ?? 0 },
    extensions: notepadMarkdown(),
  });
  ensureSyntaxTree(state, state.doc.length, 5000);
  const found = pieces(
    state,
    [{ from: 0, to: state.doc.length }],
    activeLines(state, cursor !== null),
  );
  return { state, found };
}

function hiddenText(doc: string, cursor: number | null = null) {
  const { state, found } = setup(doc, cursor);
  return found
    .filter((p): p is Extract<Piece, { kind: "hide" }> => p.kind === "hide")
    .map((p) => state.sliceDoc(p.from, p.to));
}

describe("which marks hide", () => {
  it("hides every mark while the editor has no focus", () => {
    expect(hiddenText("# Title\n\nSome **bold**, *soft*, ~~gone~~ and `code`.")).toEqual([
      "# ",
      "**",
      "**",
      "*",
      "*",
      "~~",
      "~~",
      "`",
      "`",
    ]);
  });

  it("shows the marks on the line with the cursor only", () => {
    const doc = "# Title\n**bold** here";
    expect(hiddenText(doc, 2)).toEqual(["**", "**"]);
    expect(hiddenText(doc, doc.length)).toEqual(["# "]);
  });

  it("shows the marks on every line a selection touches", () => {
    const doc = "# One\n## Two\n### Three";
    const { state, found } = setup(doc, 0);
    const wide = EditorState.create({ doc: state.doc, selection: { anchor: 0, head: 8 } });
    expect(activeLines(wide, true)).toEqual(new Set([1, 2]));
    expect(found.filter((p) => p.kind === "hide")).toHaveLength(2);
  });

  it("keeps a link's text and hides its target", () => {
    const doc = "See [the RFC](https://example.com/rfc) now";
    expect(hiddenText(doc)).toEqual(["[", "](https://example.com/rfc)"]);
    expect(hiddenText(doc, 2)).toEqual([]);
  });

  it("hides quote marks and fences, labels a fence's language and draws blocks per line", () => {
    const doc = "> quoted\n\n```ts\nconst a = 1\n```";
    const { found } = setup(doc);
    expect(hiddenText(doc)).toEqual(["> ", "```"]);
    expect(
      found.filter((p) => p.kind === "label").map((p) => p.kind === "label" && p.text),
    ).toEqual(["ts"]);
    const lines = found.filter((p) => p.kind === "line").map((p) => p.kind === "line" && p.cls);
    expect(lines).toEqual([
      "cm-np-quote",
      "cm-np-fence cm-np-fence-first",
      "cm-np-fence",
      "cm-np-fence cm-np-fence-last",
    ]);
  });

  it("hides a highlight's marks", () => {
    const { found } = setup("a ==bright== b");
    expect(hiddenText("a ==bright== b")).toEqual(["==", "=="]);
    expect(found.some((p) => p.kind === "mark" && p.cls === "cm-np-highlight")).toBe(true);
  });

  it("draws bullets, numbers and tasks as hanging markers at their depth", () => {
    const doc = "- plain\n  - [x] done\n- [ ] open\n1. first";
    const { state, found } = setup(doc);
    const markers = found.filter(
      (p): p is Extract<Piece, { kind: "marker" }> => p.kind === "marker",
    );
    expect(markers.map((p) => p.marker)).toEqual([
      { variant: "bullet" },
      { variant: "task", checked: true },
      { variant: "task", checked: false },
      { variant: "number", text: "1." },
    ]);
    expect(markers.map((p) => state.sliceDoc(p.from, p.to))).toEqual([
      "- ",
      "  - [x] ",
      "- [ ] ",
      "1. ",
    ]);
    const depths = found.filter((p) => p.kind === "line" && p.cls === "cm-np-item");
    expect(depths.map((p) => p.kind === "line" && p.depth)).toEqual([0, 1, 0, 0]);
    expect(found.some((p) => p.kind === "mark" && p.cls === "cm-np-done")).toBe(true);
  });

  it("shows a list item's raw marker on the cursor line", () => {
    const { found } = setup("- [ ] open", 3);
    expect(found.filter((p) => p.kind === "marker")).toEqual([]);
    expect(found.filter((p) => p.kind === "line" && p.cls === "cm-np-item")).toEqual([]);
  });

  it("draws a rule away from the cursor", () => {
    expect(setup("a\n\n---\n").found.filter((p) => p.kind === "rule")).toHaveLength(1);
    expect(setup("a\n\n---\n", 4).found.filter((p) => p.kind === "rule")).toHaveLength(0);
  });
});

describe("task toggle", () => {
  it("ticks an open task and clears a done one", () => {
    const open = EditorState.create({ doc: "- [ ] ship" });
    const done = open.update(toggleTask(open, 2)!).state;
    expect(done.doc.toString()).toBe("- [x] ship");
    expect(done.update(toggleTask(done, 2)!).state.doc.toString()).toBe("- [ ] ship");
  });

  it("ignores anything that is not a task marker", () => {
    expect(toggleTask(EditorState.create({ doc: "- ship" }), 2)).toBeNull();
  });

  it("finds a task behind an indented quote", () => {
    const quoted = EditorState.create({ doc: ">   - [ ] item" });
    expect(quoted.update(toggleTask(quoted, 0)!).state.doc.toString()).toBe(">   - [x] item");
  });

  it("finds the task from anywhere on its line", () => {
    const nested = EditorState.create({ doc: "  1. [ ] ship it" });
    expect(nested.update(toggleTask(nested, 0)!).state.doc.toString()).toBe("  1. [x] ship it");
  });
});

describe("links", () => {
  it("finds the web address under the pointer", () => {
    const { state } = setup(
      "[RFC](https://example.com) and https://satellite.test/x and [local](notes.md)",
    );
    expect(linkAt(state, 2)).toBe("https://example.com");
    expect(linkAt(state, 35)).toBe("https://satellite.test/x");
    expect(linkAt(state, 60)).toBeNull();
    expect(linkAt(state, 28)).toBeNull();
  });
});

describe("tables and images", () => {
  const doc = "| a | b |\n| - | - |\n| 1 | x \\| y |\n\n![logo](logo.png)";

  it("draws a table as a grid away from the cursor and leaves images as text", () => {
    const { state, found } = setup(doc);
    expect(tables(state, new Set())).toEqual([
      {
        from: 0,
        to: doc.indexOf("\n\n"),
        rows: [
          ["a", "b"],
          ["1", "x | y"],
        ],
        align: [null, null],
      },
    ]);
    expect(found.some((p) => p.kind === "line" && p.cls === "cm-np-table")).toBe(false);
    expect(found.some((p) => p.kind === "mark" && p.cls === "cm-np-image")).toBe(true);
    expect(found.some((p) => p.kind === "mark" && p.cls === "cm-np-link")).toBe(false);
  });

  it("keeps alignment, cuts rows to the header and splits after an even run of backslashes", () => {
    const { state } = setup("| a | b |\n| :-: | --: |\n| x \\\\| y | z |");
    expect(tables(state, new Set())[0]).toMatchObject({
      rows: [
        ["a", "b"],
        ["x \\\\", "y"],
      ],
      align: ["center", "right"],
    });
  });

  it("leaves a table with formatting in its cells as styled text", () => {
    const { state } = setup("| a | b |\n| - | - |\n| **1** | 2 |");
    expect(tables(state, new Set())).toEqual([]);
  });

  it("leaves a table inside a quote as text", () => {
    const { state } = setup("> | a | b |\n> | - | - |\n> | 1 | 2 |");
    expect(tables(state, new Set())).toEqual([]);
  });

  it("sets a table in mono with its pipes dimmed while the cursor is in it", () => {
    const { state, found } = setup(doc, 2);
    expect(tables(state, new Set([1]))).toEqual([]);
    const lines = found.filter((p) => p.kind === "line").map((p) => p.kind === "line" && p.cls);
    expect(lines.filter((cls) => cls === "cm-np-table")).toHaveLength(3);
    expect(lines).toContain("cm-np-table-head");
    expect(found.some((p) => p.kind === "mark" && p.cls === "cm-np-table-mark")).toBe(true);
  });
});

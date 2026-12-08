import { EditorSelection, type EditorState, type TransactionSpec } from "@codemirror/state";
import { type Command, EditorView } from "@codemirror/view";
import { toggleTask } from "./live-preview.ts";

const listLine = /^(\s*)([-*+]|\d+[.)])(\s+)/;

interface ListLine {
  indent: number;
  content: number;
}

function listAt(text: string): ListLine | null {
  const match = listLine.exec(text);
  if (!match) return null;
  return { indent: match[1]!.length, content: match[0].length };
}

function indentOf(text: string) {
  return /^\s*/.exec(text)![0].length;
}

function selectedLines(state: EditorState): number[] {
  const lines = new Set<number>();
  for (const range of state.selection.ranges) {
    const last = state.doc.lineAt(range.to).number;
    for (let n = state.doc.lineAt(range.from).number; n <= last; n++) lines.add(n);
  }
  return [...lines].sort((a, b) => a - b);
}

// Each selected line ticks its task, a list item gains a box, and any other line becomes a task.
export function taskChange(state: EditorState): TransactionSpec | null {
  const changes = [];
  for (const n of selectedLines(state)) {
    const line = state.doc.line(n);
    const toggle = toggleTask(state, line.from);
    if (toggle) {
      changes.push(toggle.changes);
      continue;
    }
    const list = listAt(line.text);
    if (list) changes.push({ from: line.from + list.content, insert: "[ ] " });
    else {
      const at = line.from + indentOf(line.text);
      changes.push({ from: at, insert: "- [ ] " });
    }
  }
  return changes.length === 0 ? null : { changes: changes as TransactionSpec["changes"] };
}

// Moves the selected list items, and the items nested under the last, one level in or out.
export function listIndentChange(state: EditorState, direction: 1 | -1): TransactionSpec | null {
  const doc = state.doc;
  const lines = selectedLines(state);
  const firstList = lines.find((n) => listAt(doc.line(n).text));
  if (firstList === undefined) return null;
  const own = listAt(doc.line(firstList).text)!;

  let target: number | null = null;
  for (let n = firstList - 1; n >= 1; n--) {
    const text = doc.line(n).text;
    if (text.trim() === "") break;
    const above = listAt(text);
    if (!above) {
      if (indentOf(text) < own.indent || direction === 1) break;
      continue;
    }
    if (direction === 1) {
      if (above.indent === own.indent) {
        target = own.indent + (above.content - above.indent);
        break;
      }
      if (above.indent < own.indent) break;
    } else if (above.indent < own.indent) {
      target = above.indent;
      break;
    }
  }
  if (direction === -1 && target === null && own.indent > 0) target = 0;
  if (target === null) return { changes: [] };
  const delta = target - own.indent;

  const last = lines[lines.length - 1]!;
  const lastIndent = indentOf(doc.line(last).text);
  let end = last;
  while (end < doc.lines) {
    const text = doc.line(end + 1).text;
    if (text.trim() === "" || indentOf(text) <= lastIndent) break;
    end++;
  }

  const changes = [];
  for (let n = firstList; n <= end; n++) {
    const line = doc.line(n);
    if (line.text.trim() === "") continue;
    if (delta > 0) changes.push({ from: line.from, insert: " ".repeat(delta) });
    else {
      const take = Math.min(-delta, indentOf(line.text));
      if (take > 0) changes.push({ from: line.from, to: line.from + take });
    }
  }
  return { changes };
}

// Wraps each selection in a mark, or takes the mark off when it is already there.
export function wrapChange(state: EditorState, mark: string): TransactionSpec {
  return state.changeByRange((range) => {
    const size = mark.length;
    const text = state.sliceDoc(range.from, range.to);
    const outside =
      state.sliceDoc(range.from - size, range.from) === mark &&
      state.sliceDoc(range.to, range.to + size) === mark;
    if (!range.empty && outside)
      return {
        changes: [
          { from: range.from - size, to: range.from },
          { from: range.to, to: range.to + size },
        ],
        range: EditorSelection.range(range.from - size, range.to - size),
      };
    if (text.length >= size * 2 && text.startsWith(mark) && text.endsWith(mark))
      return {
        changes: { from: range.from, to: range.to, insert: text.slice(size, -size) },
        range: EditorSelection.range(range.from, range.to - size * 2),
      };
    return {
      changes: [
        { from: range.from, insert: mark },
        { from: range.to, insert: mark },
      ],
      range: EditorSelection.range(range.from + size, range.to + size),
    };
  });
}

// Turns each selection into a link and selects where its address goes.
export function linkChange(state: EditorState, url = ""): TransactionSpec {
  return state.changeByRange((range) => {
    const text = state.sliceDoc(range.from, range.to);
    const insert = `[${text}](${url})`;
    const at = range.from + text.length + 3;
    return {
      changes: { from: range.from, to: range.to, insert },
      range: range.empty
        ? EditorSelection.cursor(range.from + 1)
        : EditorSelection.range(at, at + url.length),
    };
  });
}

const run =
  (change: (state: EditorState) => TransactionSpec | null): Command =>
  (view) => {
    if (!view.state.facet(EditorView.editable)) return false;
    const spec = change(view.state);
    if (spec === null) return false;
    view.dispatch(view.state.update(spec, { scrollIntoView: true, userEvent: "input" }));
    return true;
  };

export const notepadKeymap = [
  { key: "Mod-Enter", run: run(taskChange) },
  { key: "Tab", run: run((state) => listIndentChange(state, 1)) },
  { key: "Shift-Tab", run: run((state) => listIndentChange(state, -1)) },
  { key: "Mod-b", run: run((state) => wrapChange(state, "**")) },
  { key: "Mod-i", run: run((state) => wrapChange(state, "*")) },
  { key: "Mod-k", run: run((state) => linkChange(state)) },
];

export const pasteLink = EditorView.domEventHandlers({
  paste(event, view) {
    const text = event.clipboardData?.getData("text/plain").trim() ?? "";
    const { main } = view.state.selection;
    if (main.empty || !/^https?:\/\/\S+$/i.test(text)) return false;
    if (view.state.doc.lineAt(main.from).number !== view.state.doc.lineAt(main.to).number)
      return false;
    event.preventDefault();
    const spec = view.state.changeByRange((range) => {
      const label = view.state.sliceDoc(range.from, range.to);
      const insert = `[${label}](${text})`;
      return {
        changes: { from: range.from, to: range.to, insert },
        range: EditorSelection.cursor(range.from + insert.length),
      };
    });
    view.dispatch(view.state.update(spec, { userEvent: "input.paste" }));
    return true;
  },
});

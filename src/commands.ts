import { syntaxTree } from "@codemirror/language";
import { EditorSelection, type EditorState, type TransactionSpec } from "@codemirror/state";
import { type Command, EditorView } from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";
import { toggleTask } from "./live-preview.ts";

const listLine = /^(\s*)([-*+]|\d+[.)])(\s+)/;
const quotePrefix = /^\s*(?:>\s?)*/;
const blockCode = new Set(["FencedCode", "CodeBlock"]);
const codeNodes = new Set(["FencedCode", "CodeBlock", "InlineCode", "Link", "URL", "Autolink"]);

function insideAny(state: EditorState, pos: number, names: ReadonlySet<string>) {
  for (
    let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, 1);
    node;
    node = node.parent
  )
    if (names.has(node.name)) return true;
  return false;
}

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

// Each selected line ticks its task, a list item gains a box, and any other text line becomes a
// task, keeping a quote's marks in front. Blank lines, headings and code stay as they are.
export function taskChange(state: EditorState): TransactionSpec | null {
  const changes = [];
  for (const n of selectedLines(state)) {
    const line = state.doc.line(n);
    const prefix = quotePrefix.exec(line.text)![0].length;
    if (insideAny(state, line.from + prefix, blockCode)) continue;
    const toggle = toggleTask(state, line.from);
    if (toggle) {
      changes.push(toggle.changes);
      continue;
    }
    const rest = line.text.slice(prefix);
    if (rest.trim() === "" || rest.startsWith("#")) continue;
    const list = listAt(rest);
    if (list) changes.push({ from: line.from + prefix + list.content, insert: "[ ] " });
    else changes.push({ from: line.from + prefix + indentOf(rest), insert: "- [ ] " });
  }
  return changes.length === 0 ? null : { changes: changes as TransactionSpec["changes"] };
}

// Moves the selected list items, and the items nested under the last, one level in or out.
export function listIndentChange(state: EditorState, direction: 1 | -1): TransactionSpec | null {
  const doc = state.doc;
  const lines = selectedLines(state);
  const firstList = lines.find(
    (n) => listAt(doc.line(n).text) && !insideAny(state, doc.line(n).from, blockCode),
  );
  if (firstList === undefined) return null;
  const own = listAt(doc.line(firstList).text)!;

  let target: number | null = null;
  for (let n = firstList - 1; n >= 1; n--) {
    const text = doc.line(n).text;
    if (text.trim() === "") continue;
    const above = listAt(text);
    if (!above) {
      // A deeper line continues the item above it, anything else ends the search.
      const indent = indentOf(text);
      if (indent < own.indent || (direction === 1 && indent === own.indent)) break;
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
  if (target === null) return null;
  const delta = target - own.indent;

  const last = lines[lines.length - 1]!;
  const lastIndent = indentOf(doc.line(last).text);
  let end = last;
  while (end < doc.lines) {
    const text = doc.line(end + 1).text;
    if (text.trim() !== "" && indentOf(text) <= lastIndent) break;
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

// How many of the mark's character run together from pos, going forward or back.
function runOf(state: EditorState, pos: number, step: 1 | -1, char: string) {
  let count = 0;
  for (;;) {
    const at = step === 1 ? pos + count : pos - count - 1;
    if (at < 0 || state.sliceDoc(at, at + 1) !== char) return count;
    count++;
  }
}

// Wraps each selection in a mark, or takes the mark off when it is already there. A run of
// three stars is bold and italic, so either mark comes off it and the other stays.
export function wrapChange(state: EditorState, mark: string): TransactionSpec {
  const char = mark[0]!;
  const size = mark.length;
  const carries = (count: number) => count === size || count === 3;
  return state.changeByRange((range) => {
    const left = runOf(state, range.from, -1, char);
    const right = runOf(state, range.to, 1, char);
    if (!range.empty && carries(left) && carries(right))
      return {
        changes: [
          { from: range.from - size, to: range.from },
          { from: range.to, to: range.to + size },
        ],
        range: EditorSelection.range(range.from - size, range.to - size),
      };
    const opens = runOf(state, range.from, 1, char);
    const closes = runOf(state, range.to, -1, char);
    if (range.to - range.from > opens + closes && carries(opens) && carries(closes))
      return {
        changes: [
          { from: range.from, to: range.from + size },
          { from: range.to - size, to: range.to },
        ],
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

// A label keeps its brackets as text, and an address with brackets or spaces goes in angle brackets.
export function linkText(label: string, url: string) {
  const text = label.replace(/[[\]\\]/g, (char) => `\\${char}`);
  const address = /[()<>\s]/.test(url) ? `<${url.replace(/[<>]/g, encodeURIComponent)}>` : url;
  return { text, address, link: `[${text}](${address})` };
}

// Turns each selection into a link and selects where its address goes.
export function linkChange(state: EditorState, url = ""): TransactionSpec {
  return state.changeByRange((range) => {
    const { text, address, link } = linkText(state.sliceDoc(range.from, range.to), url);
    const at = range.from + text.length + 3;
    return {
      changes: { from: range.from, to: range.to, insert: link },
      range: range.empty
        ? EditorSelection.cursor(range.from + 1)
        : EditorSelection.range(at, at + address.length),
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
    if (insideAny(view.state, main.from, codeNodes)) return false;
    if (view.state.doc.lineAt(main.from).number !== view.state.doc.lineAt(main.to).number)
      return false;
    event.preventDefault();
    const spec = view.state.changeByRange((range) => {
      const insert = linkText(view.state.sliceDoc(range.from, range.to), text).link;
      return {
        changes: { from: range.from, to: range.to, insert },
        range: EditorSelection.cursor(range.from + insert.length),
      };
    });
    view.dispatch(view.state.update(spec, { userEvent: "input.paste" }));
    return true;
  },
});

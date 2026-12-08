import { syntaxTree } from "@codemirror/language";
import {
  type EditorState,
  type Range,
  StateEffect,
  StateField,
  type TransactionSpec,
} from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";

export type Marker =
  | { variant: "bullet" }
  | { variant: "number"; text: string }
  | { variant: "task"; checked: boolean };

export type Piece =
  | { kind: "hide"; from: number; to: number }
  | { kind: "mark"; from: number; to: number; cls: string }
  | { kind: "line"; at: number; cls: string; depth?: number }
  | { kind: "marker"; from: number; to: number; marker: Marker }
  | { kind: "label"; from: number; to: number; text: string }
  | { kind: "rule"; from: number; to: number };

const inlineStyles: Record<string, string> = {
  Emphasis: "cm-np-em",
  StrongEmphasis: "cm-np-strong",
  Strikethrough: "cm-np-strike",
  Highlight: "cm-np-highlight",
  InlineCode: "cm-np-code",
};

const inlineMarks = new Set(["EmphasisMark", "StrikethroughMark", "HighlightMark"]);
const taskLine = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+)\[([ xX])\]/;

export function activeLines(state: EditorState, focused: boolean): Set<number> {
  const lines = new Set<number>();
  if (!focused) return lines;
  for (const range of state.selection.ranges) {
    const last = state.doc.lineAt(range.to).number;
    for (let n = state.doc.lineAt(range.from).number; n <= last; n++) lines.add(n);
  }
  return lines;
}

function touches(state: EditorState, node: { from: number; to: number }, active: Set<number>) {
  const last = state.doc.lineAt(node.to).number;
  for (let n = state.doc.lineAt(node.from).number; n <= last; n++) if (active.has(n)) return true;
  return false;
}

const inlineMarkup = new Set([...Object.keys(inlineStyles), "Link", "Autolink", "URL", "Image"]);

// A table draws as a grid only when it starts its lines and holds plain text, so one inside a
// quote, or with formatting in its cells, stays as styled text.
function drawsAsGrid(state: EditorState, node: SyntaxNode, active: Set<number>) {
  const line = state.doc.lineAt(node.from);
  if (!/^\s*$/.test(state.sliceDoc(line.from, node.from))) return false;
  if (touches(state, node, active)) return false;
  let plain = true;
  node.toTree().iterate({
    enter: ({ name }) => {
      if (inlineMarkup.has(name)) plain = false;
      return plain;
    },
  });
  return plain;
}

function listDepth(item: SyntaxNode): number {
  let depth = -1;
  for (let node: SyntaxNode | null = item.parent; node; node = node.parent)
    if (node.name === "BulletList" || node.name === "OrderedList") depth++;
  return Math.max(depth, 0);
}

export function pieces(
  state: EditorState,
  ranges: readonly { from: number; to: number }[],
  active: Set<number>,
): Piece[] {
  const doc = state.doc;
  const out: Piece[] = [];
  const isActive = (pos: number) => active.has(doc.lineAt(pos).number);
  const hide = (from: number, to: number, withSpace = false) => {
    if (withSpace && doc.sliceString(to, to + 1) === " ") to++;
    if (!isActive(from) && doc.lineAt(from).number === doc.lineAt(to).number) {
      out.push({ kind: "hide", from, to });
    }
  };
  const eachLine = (node: SyntaxNode, from: number, to: number, cls: (n: number) => string) => {
    const first = doc.lineAt(Math.max(node.from, from)).number;
    const last = doc.lineAt(Math.min(node.to, to)).number;
    for (let n = first; n <= last; n++)
      out.push({ kind: "line", at: doc.line(n).from, cls: cls(n) });
  };
  const listMark = (mark: SyntaxNode) => {
    const item = mark.parent!;
    const line = doc.lineAt(mark.from);
    const task = item.getChild("Task")?.getChild("TaskMarker") ?? null;
    const taskMarker = task && doc.lineAt(task.from).number === line.number ? task : null;
    const checked =
      taskMarker !== null && doc.sliceString(taskMarker.from + 1, taskMarker.from + 2) !== " ";
    if (checked) out.push({ kind: "mark", from: taskMarker.to, to: line.to, cls: "cm-np-done" });
    if (isActive(mark.from)) return;
    // A list item that starts its line hangs, so wrapped lines sit under its text.
    const hangs = /^\s*$/.test(doc.sliceString(line.from, mark.from));
    let to = taskMarker ? taskMarker.to : mark.to;
    if (doc.sliceString(to, to + 1) === " ") to++;
    const marker: Marker = taskMarker
      ? { variant: "task", checked }
      : item.parent?.name === "OrderedList"
        ? { variant: "number", text: doc.sliceString(mark.from, mark.to) }
        : { variant: "bullet" };
    out.push({ kind: "marker", from: hangs ? line.from : mark.from, to, marker });
    if (hangs) out.push({ kind: "line", at: line.from, cls: "cm-np-item", depth: listDepth(item) });
  };

  for (const { from, to } of ranges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: ({ name, node }) => {
        const parent = node.parent?.name ?? "";
        const heading = /^(ATX|Setext)Heading(\d)$/.exec(name);
        if (heading) {
          out.push({ kind: "line", at: doc.lineAt(node.from).from, cls: `cm-np-h${heading[2]}` });
        } else if (name === "HeaderMark") {
          hide(node.from, node.to, true);
        } else if (inlineStyles[name]) {
          out.push({ kind: "mark", from: node.from, to: node.to, cls: inlineStyles[name] });
        } else if (inlineMarks.has(name)) {
          hide(node.from, node.to);
        } else if (name === "CodeMark") {
          if (parent === "InlineCode") hide(node.from, node.to);
          else if (parent === "FencedCode") {
            const line = doc.lineAt(node.from);
            const info = node.nextSibling?.name === "CodeInfo" ? node.nextSibling : null;
            if (info && !isActive(node.from))
              out.push({
                kind: "label",
                from: node.from,
                to: line.to,
                text: doc.sliceString(info.from, info.to),
              });
            else hide(node.from, line.to);
          }
        } else if (name === "FencedCode" || name === "CodeBlock") {
          const firstLine = doc.lineAt(node.from).number;
          const lastLine = doc.lineAt(node.to).number;
          eachLine(node, from, to, (n) =>
            [
              "cm-np-fence",
              n === firstLine && "cm-np-fence-first",
              n === lastLine && "cm-np-fence-last",
            ]
              .filter(Boolean)
              .join(" "),
          );
        } else if (name === "Blockquote") {
          eachLine(node, from, to, () => "cm-np-quote");
        } else if (name === "Table") {
          if (drawsAsGrid(state, node, active)) return false;
          eachLine(node, from, to, () => "cm-np-table");
        } else if (name === "TableHeader") {
          out.push({ kind: "line", at: doc.lineAt(node.from).from, cls: "cm-np-table-head" });
        } else if (name === "TableDelimiter") {
          out.push({ kind: "mark", from: node.from, to: node.to, cls: "cm-np-table-mark" });
        } else if (name === "Image") {
          out.push({ kind: "mark", from: node.from, to: node.to, cls: "cm-np-image" });
          return false;
        } else if (name === "QuoteMark") {
          hide(node.from, node.to, true);
        } else if (name === "ListMark" && parent === "ListItem") {
          listMark(node);
        } else if (name === "HorizontalRule") {
          if (!isActive(node.from)) out.push({ kind: "rule", from: node.from, to: node.to });
        } else if (name === "Link" || name === "Autolink") {
          const [open, close] = node.getChildren("LinkMark");
          if (open && close) {
            out.push({ kind: "mark", from: open.to, to: close.from, cls: "cm-np-link" });
            hide(open.from, open.to);
            hide(close.from, name === "Link" ? node.to : close.to);
          }
          return false;
        } else if (name === "URL") {
          out.push({ kind: "mark", from: node.from, to: node.to, cls: "cm-np-link" });
        }
        return undefined;
      },
    });
  }
  return out;
}

export function toggleTask(state: EditorState, pos: number): TransactionSpec | null {
  const line = state.doc.lineAt(pos);
  const match = taskLine.exec(line.text);
  if (!match) return null;
  const at = line.from + match[1]!.length + 1;
  return { changes: { from: at, to: at + 1, insert: match[2] === " " ? "x" : " " } };
}

export function linkAt(state: EditorState, pos: number): string | null {
  for (const side of [1, -1] as const) {
    for (
      let node: SyntaxNode | null = syntaxTree(state).resolveInner(pos, side);
      node;
      node = node.parent
    ) {
      if (node.name !== "Link" && node.name !== "Autolink" && node.name !== "URL") continue;
      const url = node.name === "URL" ? node : node.getChild("URL");
      if (!url) return null;
      const text = state.sliceDoc(url.from, url.to);
      return /^https?:\/\//i.test(text) ? text : null;
    }
  }
  return null;
}

export type Align = "left" | "center" | "right" | null;

export interface Table {
  from: number;
  to: number;
  rows: string[][];
  align: Align[];
}

// Splits a row at its pipes, where a pipe after an odd run of backslashes is text.
export function tableCells(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let slashes = 0;
  for (const char of line.trim()) {
    if (char === "|" && slashes % 2 === 0) {
      cells.push(cell);
      cell = "";
    } else cell += char;
    slashes = char === "\\" ? slashes + 1 : 0;
  }
  cells.push(cell);
  if (cells[0]!.trim() === "") cells.shift();
  if (cells.length > 0 && cells[cells.length - 1]!.trim() === "") cells.pop();
  return cells.map((each) => each.trim().replace(/\\\|/g, "|"));
}

function alignOf(cell: string): Align {
  const left = cell.startsWith(":");
  const right = cell.endsWith(":");
  return left && right ? "center" : right ? "right" : left ? "left" : null;
}

export function tables(state: EditorState, active: Set<number>): Table[] {
  const out: Table[] = [];
  syntaxTree(state).iterate({
    enter: ({ name, node }) => {
      if (name !== "Table") return undefined;
      if (drawsAsGrid(state, node, active)) {
        const first = state.doc.lineAt(node.from);
        const last = state.doc.lineAt(node.to);
        const header = tableCells(first.text);
        const align = tableCells(state.doc.line(first.number + 1).text)
          .slice(0, header.length)
          .map(alignOf);
        const rows = [header];
        for (let n = first.number + 2; n <= last.number; n++)
          rows.push(tableCells(state.doc.line(n).text).slice(0, header.length));
        out.push({ from: first.from, to: last.to, rows, align });
      }
      return false;
    },
  });
  return out;
}

class MarkerWidget extends WidgetType {
  readonly marker: Marker;
  constructor(marker: Marker) {
    super();
    this.marker = marker;
  }
  override eq(other: MarkerWidget) {
    return JSON.stringify(other.marker) === JSON.stringify(this.marker);
  }
  override toDOM(view: EditorView) {
    const slot = document.createElement("span");
    slot.className = "cm-np-marker";
    const shape = document.createElement("span");
    slot.append(shape);
    const marker = this.marker;
    if (marker.variant === "bullet") shape.className = "cm-np-bullet";
    else if (marker.variant === "number") {
      shape.className = "cm-np-number";
      shape.textContent = marker.text;
    } else {
      shape.className = `cm-np-task${marker.checked ? " is-checked" : ""}`;
      shape.setAttribute("role", "checkbox");
      shape.setAttribute("aria-checked", String(marker.checked));
      shape.tabIndex = 0;
      const toggle = (event: Event) => {
        event.preventDefault();
        if (!view.state.facet(EditorView.editable)) return;
        const spec = toggleTask(view.state, view.posAtDOM(slot));
        if (spec) view.dispatch(spec);
      };
      shape.addEventListener("mousedown", toggle);
      shape.addEventListener("keydown", (event) => {
        if (event.key === " ") toggle(event);
      });
    }
    return slot;
  }
  override ignoreEvent() {
    return this.marker.variant === "task";
  }
}

class TextWidget extends WidgetType {
  readonly cls: string;
  readonly text: string;
  constructor(cls: string, text = "") {
    super();
    this.cls = cls;
    this.text = text;
  }
  override eq(other: TextWidget) {
    return other.cls === this.cls && other.text === this.text;
  }
  override toDOM() {
    const shape = document.createElement("span");
    shape.className = this.cls;
    shape.textContent = this.text;
    return shape;
  }
}

class TableWidget extends WidgetType {
  readonly rows: string[][];
  readonly align: Align[];
  constructor(rows: string[][], align: Align[]) {
    super();
    this.rows = rows;
    this.align = align;
  }
  override eq(other: TableWidget) {
    return JSON.stringify([other.rows, other.align]) === JSON.stringify([this.rows, this.align]);
  }
  override toDOM(view: EditorView) {
    const wrap = document.createElement("div");
    wrap.className = "cm-np-grid";
    const table = document.createElement("table");
    const width = this.rows[0]?.length ?? 0;
    this.rows.forEach((row, index) => {
      const tr = document.createElement("tr");
      for (let i = 0; i < width; i++) {
        const cell = document.createElement(index === 0 ? "th" : "td");
        cell.textContent = row[i] ?? "";
        const align = this.align[i];
        if (align) cell.style.textAlign = align;
        tr.append(cell);
      }
      table.append(tr);
    });
    wrap.append(table);
    wrap.addEventListener("mousedown", (event) => {
      event.preventDefault();
      if (!view.state.facet(EditorView.editable)) return;
      view.dispatch({ selection: { anchor: view.posAtDOM(wrap) } });
      view.focus();
    });
    return wrap;
  }
}

const hidden = Decoration.replace({});
const rule = Decoration.replace({ widget: new TextWidget("cm-np-rule") });

function build(view: EditorView): DecorationSet {
  const active = activeLines(view.state, view.hasFocus);
  const decorations: Range<Decoration>[] = [];
  const seen = new Set<string>();
  for (const piece of pieces(view.state, view.visibleRanges, active)) {
    const key = JSON.stringify(piece);
    if (seen.has(key)) continue;
    seen.add(key);
    if (piece.kind === "line")
      decorations.push(
        Decoration.line({
          class: piece.cls,
          attributes:
            piece.depth === undefined ? undefined : { style: `--np-depth: ${piece.depth}` },
        }).range(piece.at),
      );
    else if (piece.kind === "mark") {
      if (piece.to > piece.from)
        decorations.push(Decoration.mark({ class: piece.cls }).range(piece.from, piece.to));
    } else if (piece.kind === "hide") decorations.push(hidden.range(piece.from, piece.to));
    else if (piece.kind === "rule") decorations.push(rule.range(piece.from, piece.to));
    else if (piece.kind === "label")
      decorations.push(
        Decoration.replace({ widget: new TextWidget("cm-np-lang", piece.text) }).range(
          piece.from,
          piece.to,
        ),
      );
    else
      decorations.push(
        Decoration.replace({ widget: new MarkerWidget(piece.marker) }).range(piece.from, piece.to),
      );
  }
  return Decoration.set(decorations, true);
}

const setFocus = StateEffect.define<boolean>();

// A replaced state starts unfocused while the editor may still hold focus, so say which it is.
export function syncFocus(view: EditorView) {
  view.dispatch({ effects: setFocus.of(view.hasFocus) });
}

const focused = StateField.define<boolean>({
  create: () => false,
  update(value, tr) {
    for (const effect of tr.effects) if (effect.is(setFocus)) return effect.value;
    return value;
  },
});

function tableDecorations(state: EditorState): DecorationSet {
  const active = activeLines(state, state.field(focused));
  return Decoration.set(
    tables(state, active).map(({ from, to, rows, align }) =>
      Decoration.replace({ widget: new TableWidget(rows, align), block: true }).range(from, to),
    ),
  );
}

// Block widgets have to come from state, so the tables live in a field beside the plugin.
const tableField = StateField.define<DecorationSet>({
  create: tableDecorations,
  update(value, tr) {
    if (
      tr.docChanged ||
      tr.selection ||
      tr.effects.some((effect) => effect.is(setFocus)) ||
      syntaxTree(tr.startState) !== syntaxTree(tr.state)
    )
      return tableDecorations(tr.state);
    return value;
  },
  provide: (field) => EditorView.decorations.from(field),
});

const preview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = build(view);
    }
    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        update.selectionSet ||
        update.focusChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = build(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

export const livePreview = [
  focused,
  EditorView.focusChangeEffect.of((_state, focusing) => setFocus.of(focusing)),
  tableField,
  preview,
];

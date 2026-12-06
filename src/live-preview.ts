import { syntaxTree } from "@codemirror/language";
import type { EditorState, Range, TransactionSpec } from "@codemirror/state";
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
} from "@codemirror/view";
import type { SyntaxNode } from "@lezer/common";

export type Piece =
  | { kind: "hide"; from: number; to: number }
  | { kind: "mark"; from: number; to: number; cls: string }
  | { kind: "line"; at: number; cls: string }
  | { kind: "task"; from: number; to: number; checked: boolean }
  | { kind: "bullet"; from: number; to: number }
  | { kind: "rule"; from: number; to: number };

const inlineStyles: Record<string, string> = {
  Emphasis: "cm-np-em",
  StrongEmphasis: "cm-np-strong",
  Strikethrough: "cm-np-strike",
  InlineCode: "cm-np-code",
};

const inlineMarks = new Set(["EmphasisMark", "StrikethroughMark"]);

export function activeLines(state: EditorState, focused: boolean): Set<number> {
  const lines = new Set<number>();
  if (!focused) return lines;
  for (const range of state.selection.ranges) {
    const last = state.doc.lineAt(range.to).number;
    for (let n = state.doc.lineAt(range.from).number; n <= last; n++) lines.add(n);
  }
  return lines;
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
          else if (parent === "FencedCode") hide(node.from, doc.lineAt(node.from).to);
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
          const ordered = node.parent?.parent?.name === "OrderedList";
          const task = node.parent?.getChild("Task");
          if (task) hide(node.from, node.to, true);
          else if (!ordered && !isActive(node.from))
            out.push({ kind: "bullet", from: node.from, to: node.to });
        } else if (name === "TaskMarker") {
          const checked = doc.sliceString(node.from + 1, node.from + 2) !== " ";
          if (!isActive(node.from))
            out.push({ kind: "task", from: node.from, to: node.to, checked });
          if (checked)
            out.push({
              kind: "mark",
              from: node.to,
              to: doc.lineAt(node.to).to,
              cls: "cm-np-done",
            });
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

export function toggleTask(state: EditorState, at: number): TransactionSpec | null {
  const marker = state.sliceDoc(at, at + 3);
  if (!/^\[[ xX]\]$/.test(marker)) return null;
  return { changes: { from: at + 1, to: at + 2, insert: marker[1] === " " ? "x" : " " } };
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

class TaskWidget extends WidgetType {
  readonly checked: boolean;
  constructor(checked: boolean) {
    super();
    this.checked = checked;
  }
  override eq(other: TaskWidget) {
    return other.checked === this.checked;
  }
  override toDOM(view: EditorView) {
    const box = document.createElement("span");
    box.className = `cm-np-task${this.checked ? " is-checked" : ""}`;
    box.setAttribute("role", "checkbox");
    box.setAttribute("aria-checked", String(this.checked));
    box.tabIndex = 0;
    const toggle = (event: Event) => {
      event.preventDefault();
      if (!view.state.facet(EditorView.editable)) return;
      const spec = toggleTask(view.state, view.posAtDOM(box));
      if (spec) view.dispatch(spec);
    };
    box.addEventListener("mousedown", toggle);
    box.addEventListener("keydown", (event) => {
      if (event.key === " ") toggle(event);
    });
    return box;
  }
  override ignoreEvent() {
    return true;
  }
}

class ShapeWidget extends WidgetType {
  readonly cls: string;
  constructor(cls: string) {
    super();
    this.cls = cls;
  }
  override eq(other: ShapeWidget) {
    return other.cls === this.cls;
  }
  override toDOM() {
    const shape = document.createElement("span");
    shape.className = this.cls;
    return shape;
  }
}

const hidden = Decoration.replace({});
const bullet = Decoration.replace({ widget: new ShapeWidget("cm-np-bullet") });
const rule = Decoration.replace({ widget: new ShapeWidget("cm-np-rule") });
const unchecked = Decoration.replace({ widget: new TaskWidget(false) });
const checked = Decoration.replace({ widget: new TaskWidget(true) });

function build(view: EditorView): DecorationSet {
  const active = activeLines(view.state, view.hasFocus);
  const decorations: Range<Decoration>[] = [];
  const seen = new Set<string>();
  for (const piece of pieces(view.state, view.visibleRanges, active)) {
    const key = JSON.stringify(piece);
    if (seen.has(key)) continue;
    seen.add(key);
    if (piece.kind === "line")
      decorations.push(Decoration.line({ class: piece.cls }).range(piece.at));
    else if (piece.kind === "mark") {
      if (piece.to > piece.from)
        decorations.push(Decoration.mark({ class: piece.cls }).range(piece.from, piece.to));
    } else if (piece.kind === "hide") decorations.push(hidden.range(piece.from, piece.to));
    else if (piece.kind === "bullet") decorations.push(bullet.range(piece.from, piece.to));
    else if (piece.kind === "rule") decorations.push(rule.range(piece.from, piece.to));
    else decorations.push((piece.checked ? checked : unchecked).range(piece.from, piece.to));
  }
  return Decoration.set(decorations, true);
}

export const livePreview = ViewPlugin.fromClass(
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

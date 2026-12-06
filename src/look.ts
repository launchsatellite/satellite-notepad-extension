import { EditorView } from "@codemirror/view";

const mono = { fontFamily: "var(--font-mono)", fontSize: "12px" };

export const look = EditorView.theme({
  "&": { height: "100%", color: "var(--fg2)", backgroundColor: "transparent" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--font-sans)", fontSize: "13px", lineHeight: "1.6" },
  ".cm-content": { padding: "14px 10px 40px", caretColor: "var(--accent)" },
  ".cm-line": { padding: "0 6px" },
  ".cm-cursor, .cm-dropCursor": { borderLeft: "1.5px solid var(--accent)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection":
    { backgroundColor: "var(--sel)" },
  ".cm-placeholder": { color: "var(--dim)" },

  ".cm-np-h1, .cm-np-h2, .cm-np-h3, .cm-np-h4, .cm-np-h5, .cm-np-h6": { color: "var(--fg)", fontWeight: "600" },
  ".cm-np-h1": { fontSize: "17px", paddingTop: "6px" },
  ".cm-np-h2": { fontSize: "15px", paddingTop: "4px" },
  ".cm-np-h3": { fontSize: "13.5px", paddingTop: "2px" },
  ".cm-np-strong": { color: "var(--fg)", fontWeight: "600" },
  ".cm-np-em": { fontStyle: "italic" },
  ".cm-np-strike, .cm-np-done": { textDecoration: "line-through", color: "var(--dim)" },
  ".cm-np-code": { ...mono, color: "var(--fg)", backgroundColor: "var(--hover)", padding: "1px 4px", borderRadius: "4px" },
  ".cm-np-fence": { ...mono, color: "var(--fg)", backgroundColor: "var(--hover)", padding: "0 10px" },
  ".cm-np-fence-first": { borderTopLeftRadius: "6px", borderTopRightRadius: "6px" },
  ".cm-np-fence-last": { borderBottomLeftRadius: "6px", borderBottomRightRadius: "6px" },
  ".cm-np-quote": { borderLeft: "2px solid var(--ctl)", paddingLeft: "10px", color: "var(--dim)" },
  ".cm-np-link": {
    color: "var(--fg)",
    textDecoration: "underline",
    textDecorationColor: "var(--dim)",
    textUnderlineOffset: "3px",
  },
  ".cm-np-rule": { display: "inline-block", width: "100%", verticalAlign: "middle", borderTop: "1px solid var(--line)" },
  ".cm-np-bullet": {
    display: "inline-block",
    width: "4px",
    height: "4px",
    margin: "0 7px 0 3px",
    verticalAlign: "middle",
    backgroundColor: "var(--dim)",
  },
  ".cm-np-task": {
    display: "inline-grid",
    placeItems: "center",
    boxSizing: "border-box",
    width: "13px",
    height: "13px",
    margin: "0 7px 0 1px",
    verticalAlign: "-2px",
    border: "1.5px solid var(--ctl)",
    borderRadius: "3px",
    cursor: "pointer",
  },
  ".cm-np-task.is-checked": { backgroundColor: "var(--accent)", borderColor: "var(--accent)" },
  ".cm-np-task.is-checked::after": {
    content: '""',
    width: "6px",
    height: "3px",
    borderLeft: "1.5px solid var(--on-accent)",
    borderBottom: "1.5px solid var(--on-accent)",
    transform: "rotate(-45deg) translate(0, -1px)",
  },
});

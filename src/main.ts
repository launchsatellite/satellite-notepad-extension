import "./style.css";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { notepadMarkdown } from "./language";
import { linkAt, livePreview } from "./live-preview";
import { look } from "./look";
import { createNote, type Status } from "./note";

const SAVED_FOR = 1500;

async function start() {
  if (import.meta.env.DEV && !window.satellite) (await import("./dev-satellite")).installDevSatellite();
  const satellite = window.satellite;
  const host = document.getElementById("note")!;
  const empty = document.getElementById("empty")!;
  const readout = document.getElementById("readout")!;
  let editable = false;
  let readoutTimer: ReturnType<typeof setTimeout> | undefined;

  const extensions = () => [
    history(),
    keymap.of([...defaultKeymap, ...historyKeymap]),
    notepadMarkdown(),
    EditorView.lineWrapping,
    EditorView.editable.of(editable),
    EditorView.contentAttributes.of({ "aria-label": "Note", spellcheck: "true" }),
    placeholder("Write what's next…"),
    livePreview,
    look,
    EditorView.updateListener.of((update) => {
      if (update.docChanged) note.changed();
    }),
    EditorView.domEventHandlers({
      mousedown(event, view) {
        if (!(event.metaKey || event.ctrlKey)) return false;
        const pos = view.posAtCoords(event);
        const url = pos === null ? null : linkAt(view.state, pos);
        if (!url) return false;
        event.preventDefault();
        void satellite.open(url);
        return true;
      },
      blur() {
        void note.flush();
      },
    }),
  ];

  const view = new EditorView({ parent: host, state: EditorState.create({ extensions: extensions() }) });
  const reset = (text: string) => view.setState(EditorState.create({ doc: text, extensions: extensions() }));

  const say = (text: string, forMs?: number) => {
    clearTimeout(readoutTimer);
    readout.textContent = text;
    if (forMs) readoutTimer = setTimeout(() => (readout.textContent = ""), forMs);
  };

  const show = (status: Status) => {
    const wasEditable = editable;
    editable = status === "ready" || status === "saved" || status === "unsaved";
    if (editable !== wasEditable) reset(view.state.doc.toString());
    empty.hidden = status !== "no-project";
    host.hidden = status === "no-project";
    if (status === "saved") say("SAVED", SAVED_FOR);
    else if (status === "unsaved") say("NOT SAVED");
    else if (status === "unreadable") say("CAN'T READ THE NOTE");
    else say("");
  };

  const note = createNote({
    store: satellite.store,
    editor: { text: () => view.state.doc.toString(), replace: reset, focused: () => view.hasFocus },
    currentProject: async () => (await satellite.context()).project?.id ?? null,
    onStatus: show,
  });

  satellite.onContext((context) => note.open(context.project?.id ?? null));
  satellite.store.onChange((change) => note.storeChanged(change));
  const flush = () => void note.flush();
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush());
  window.addEventListener("pagehide", flush);
  window.addEventListener("blur", flush);
  note.open((await satellite.context()).project?.id ?? null);
}

void start();

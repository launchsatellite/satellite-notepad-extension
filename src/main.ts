import "./style.css";
import type { SatelliteContext } from "../types/satellite.d.ts";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { EditorState } from "@codemirror/state";
import { EditorView, keymap, placeholder } from "@codemirror/view";
import { notepadMarkdown } from "./language.ts";
import { linkAt, livePreview, syncFocus } from "./live-preview.ts";
import { look } from "./look.ts";
import { notepadKeymap, pasteLink } from "./commands.ts";
import { createNote, type Status } from "./note.ts";

const SAVED_FOR = 1500;

async function start() {
  const satellite = window.satellite;
  const host = document.getElementById("note")!;
  const empty = document.getElementById("empty")!;
  const readout = document.getElementById("readout")!;
  let editable = false;
  let readoutTimer: ReturnType<typeof setTimeout> | undefined;

  const extensions = () => [
    history(),
    keymap.of([...notepadKeymap, ...defaultKeymap, ...historyKeymap]),
    notepadMarkdown(),
    EditorView.lineWrapping,
    EditorView.editable.of(editable),
    EditorView.contentAttributes.of({ "aria-label": "Note", spellcheck: "true" }),
    placeholder("Write what's next…"),
    livePreview,
    pasteLink,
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

  const view = new EditorView({
    parent: host,
    state: EditorState.create({ extensions: extensions() }),
  });
  const reset = (text: string) => {
    view.setState(EditorState.create({ doc: text, extensions: extensions() }));
    syncFocus(view);
  };

  const say = (text: string, forMs?: number) => {
    clearTimeout(readoutTimer);
    readout.textContent = text;
    if (forMs) readoutTimer = setTimeout(() => (readout.textContent = ""), forMs);
  };

  // Whether the editor holds the opened project's note yet, so a note that can't be read never
  // leaves the last project's text in its place.
  let holdsOpening = false;

  const show = (status: Status) => {
    const wasEditable = editable;
    editable = status === "ready" || status === "saved" || status === "unsaved";
    if (editable !== wasEditable) reset(view.state.doc.toString());
    if (editable) holdsOpening = true;
    empty.hidden = status !== "no-project";
    host.hidden = status === "no-project" || (status === "unreadable" && !holdsOpening);
    if (status === "saved") say("SAVED", SAVED_FOR);
    else if (status === "unsaved") say("NOT SAVED");
    else if (status === "unreadable") say("CAN'T READ THE NOTE");
    else say("");
  };

  const note = createNote({
    store: satellite.store,
    editor: { text: () => view.state.doc.toString(), replace: reset },
    onStatus: show,
  });

  const open = (context: SatelliteContext) => {
    holdsOpening = false;
    note.open(context.project?.id ?? null);
  };
  satellite.onContext(open);
  satellite.store.onChange((change) => note.storeChanged(change));
  satellite.onHide(() => note.flush());
  window.addEventListener("blur", () => void note.flush());
  open(await satellite.context());
}

void start();

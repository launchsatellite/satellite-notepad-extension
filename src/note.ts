import type { SatelliteStore, StoreChange } from "../types/satellite.d.ts";

export const NOTE = "note.md";
export const SAVE_DELAY = 500;

export type Status = "no-project" | "loading" | "ready" | "saved" | "unsaved" | "unreadable";

export interface NoteEditor {
  text(): string;
  replace(text: string): void;
}

export interface NoteOptions {
  store: Pick<SatelliteStore, "read" | "write">;
  editor: NoteEditor;
  onStatus: (status: Status) => void;
}

// Every read and write names its project, so a save that lands after a switch still goes to the
// note it was typed in. A change on disk never replaces unsaved typing, the next save wins. A save that fails after the switch keeps its text here until that
// project comes back.
export function createNote({ store, editor, onStatus }: NoteOptions) {
  let project: string | null | undefined;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let loads = 0;
  const unsaved = new Map<string, string>();

  const stopTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };

  async function load(id: string) {
    const load = ++loads;
    onStatus("loading");
    try {
      const text = await store.read(NOTE, { project: id });
      if (load !== loads) return;
      editor.replace(text ?? "");
      onStatus("ready");
    } catch {
      if (load === loads) onStatus("unreadable");
    }
  }

  async function flush() {
    stopTimer();
    if (!dirty || !project) return;
    const id = project;
    const text = editor.text();
    dirty = false;
    try {
      await store.write(NOTE, text, { project: id });
      if (project === id && !dirty) onStatus("saved");
    } catch {
      if (project !== id) {
        unsaved.set(id, text);
        return;
      }
      dirty = true;
      onStatus("unsaved");
    }
  }

  function changed() {
    if (!project) return;
    dirty = true;
    stopTimer();
    timer = setTimeout(() => void flush(), SAVE_DELAY);
  }

  function open(id: string | null) {
    if (id === project) return;
    void flush();
    loads++;
    project = id;
    if (id === null) {
      onStatus("no-project");
      return;
    }
    const text = unsaved.get(id);
    if (text === undefined) {
      void load(id);
      return;
    }
    unsaved.delete(id);
    editor.replace(text);
    onStatus("ready");
    changed();
  }

  function storeChanged(change: StoreChange) {
    if (change.name !== NOTE || change.shared || !project || change.project !== project) return;
    if (dirty) return;
    void load(project);
  }

  return { open, changed, flush, storeChanged, isDirty: () => dirty };
}

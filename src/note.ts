import type { SatelliteStore, StoreChange } from "../types/satellite";

export const NOTE = "note.md";
export const SAVE_DELAY = 500;

export type Status = "no-project" | "loading" | "ready" | "saved" | "unsaved" | "unreadable";

export interface NoteEditor {
  text(): string;
  replace(text: string): void;
  focused(): boolean;
}

export interface NoteOptions {
  store: Pick<SatelliteStore, "read" | "write">;
  editor: NoteEditor;
  currentProject: () => Promise<string | null>;
  onStatus: (status: Status) => void;
}

// The store always writes to the project selected in Satellite right now, so a note is only
// written after checking that its project is still the selected one. Text that missed its
// project waits here as a draft and is saved when that project comes back.
export function createNote({ store, editor, currentProject, onStatus }: NoteOptions) {
  let project: string | null | undefined;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let loads = 0;
  const drafts = new Map<string, string>();

  const stopTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };

  async function load(id: string) {
    const load = ++loads;
    onStatus("loading");
    try {
      const text = await store.read(NOTE);
      if (load !== loads || project !== id) return;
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
      if ((await currentProject()) !== id) {
        drafts.set(id, text);
        return;
      }
      await store.write(NOTE, text);
      if (!dirty) onStatus("saved");
    } catch {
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
    if (dirty && project) drafts.set(project, editor.text());
    dirty = false;
    stopTimer();
    loads++;
    project = id;
    if (id === null) {
      onStatus("no-project");
      return;
    }
    const draft = drafts.get(id);
    if (draft === undefined) {
      void load(id);
      return;
    }
    drafts.delete(id);
    editor.replace(draft);
    onStatus("ready");
    changed();
  }

  function storeChanged(change: StoreChange) {
    if (change.name !== NOTE || change.shared || !project) return;
    if (dirty || editor.focused()) return;
    void load(project);
  }

  return { open, changed, flush, storeChanged, isDirty: () => dirty };
}

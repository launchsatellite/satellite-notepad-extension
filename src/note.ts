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
// note it was typed in. Satellite handles one extension's calls in the order they were posted, so
// each save goes out at once with the text of that moment and the newest one lands last.
//
// One rule keeps typing safe. A read never replaces text typed after it started, and never applies
// while a project has a draft, text sent and not yet confirmed or text whose save failed. A draft
// stays until a save of it succeeds, and a project that opens with one shows it.
export function createNote({ store, editor, onStatus }: NoteOptions) {
  let project: string | null | undefined;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let loads = 0;
  let edits = 0;
  let saves = 0;
  const drafts = new Map<string, { text: string; save: number; failed: boolean }>();
  const writing = new Set<Promise<void>>();

  const stopTimer = () => {
    clearTimeout(timer);
    timer = undefined;
  };

  async function load(id: string) {
    const load = ++loads;
    const startEdits = edits;
    try {
      const text = await store.read(NOTE, { project: id });
      if (load !== loads || project !== id) return;
      if (edits === startEdits && !dirty && !drafts.has(id)) editor.replace(text ?? "");
      onStatus("ready");
    } catch {
      if (load === loads && project === id) onStatus("unreadable");
    }
  }

  async function save(id: string, text: string) {
    const save = ++saves;
    drafts.set(id, { text, save, failed: false });
    try {
      await store.write(NOTE, text, { project: id });
      if (drafts.get(id)?.save !== save) return;
      drafts.delete(id);
      if (project === id && !dirty) onStatus("saved");
    } catch {
      if (drafts.get(id)?.save !== save) return;
      drafts.set(id, { text, save, failed: true });
      if (project === id) {
        dirty = true;
        onStatus("unsaved");
      }
    }
  }

  async function flush() {
    stopTimer();
    if (dirty && project) {
      dirty = false;
      const write = save(project, editor.text());
      writing.add(write);
      void write.finally(() => writing.delete(write));
    }
    await Promise.all(writing);
  }

  function changed() {
    if (!project) return;
    edits++;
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
    const draft = drafts.get(id);
    if (draft === undefined) {
      onStatus("loading");
      void load(id);
      return;
    }
    editor.replace(draft.text);
    onStatus("ready");
    if (draft.failed) changed();
  }

  function storeChanged(change: StoreChange) {
    if (change.name !== NOTE || change.shared || !project || change.project !== project) return;
    void load(project);
  }

  return { open, changed, flush, storeChanged, isDirty: () => dirty };
}

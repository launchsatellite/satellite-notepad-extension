import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreOptions } from "../types/satellite.d.ts";
import { createNote, NOTE, SAVE_DELAY, type Status } from "../src/note.ts";

function setup() {
  const files = new Map<string, string>();
  const writes: { project: string | undefined; text: string }[] = [];
  const store = {
    read: vi.fn(
      async (name: string, options?: StoreOptions) =>
        files.get(`${options?.project}/${name}`) ?? null,
    ),
    write: vi.fn(async (name: string, text: string, options?: StoreOptions) => {
      writes.push({ project: options?.project, text });
      files.set(`${options?.project}/${name}`, text);
    }),
  };
  const editor = { value: "", hasFocus: false };
  const statuses: Status[] = [];
  const note = createNote({
    store,
    editor: {
      text: () => editor.value,
      replace: (text) => {
        editor.value = text;
      },
      focused: () => editor.hasFocus,
    },
    onStatus: (status) => statuses.push(status),
  });
  const type = (text: string) => {
    editor.value = text;
    note.changed();
  };
  return { files, store, editor, statuses, note, type, writes };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("saving", () => {
  it("loads the project's note when it opens", async () => {
    const t = setup();
    t.files.set(`alpha/${NOTE}`, "# Next up");
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("# Next up");
    expect(t.statuses).toEqual(["loading", "ready"]);
  });

  it("saves once, half a second after the last change", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.type("a");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY - 100);
    t.type("ab");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY - 1);
    expect(t.store.write).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(t.writes).toEqual([{ project: "alpha", text: "ab" }]);
    expect(t.statuses.at(-1)).toBe("saved");
  });

  it("flushes at once when the page hides and does nothing when clean", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    await t.note.flush();
    expect(t.store.write).not.toHaveBeenCalled();
    t.type("draft");
    await t.note.flush();
    expect(t.writes).toEqual([{ project: "alpha", text: "draft" }]);
    await vi.runAllTimersAsync();
    expect(t.store.write).toHaveBeenCalledTimes(1);
  });

  it("saves text typed before a switch to its own project", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.type("alpha thoughts");
    t.files.set(`beta/${NOTE}`, "beta note");
    t.note.open("beta");
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("beta note");
    expect(t.writes).toEqual([{ project: "alpha", text: "alpha thoughts" }]);
  });

  it("brings back text whose save failed after a switch", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.store.write.mockRejectedValueOnce(new Error("failed"));
    t.type("alpha only");
    t.note.open("beta");
    await vi.runAllTimersAsync();
    expect(t.writes).toEqual([]);
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("alpha only");
    expect(t.writes).toEqual([{ project: "alpha", text: "alpha only" }]);
  });

  it("shows the empty state without a project and ignores typing", async () => {
    const t = setup();
    t.note.open(null);
    t.note.changed();
    await vi.runAllTimersAsync();
    expect(t.statuses).toEqual(["no-project"]);
    expect(t.store.write).not.toHaveBeenCalled();
  });

  it("marks a failed save as unsaved and tries again on the next change", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.store.write.mockRejectedValueOnce(new Error("limit"));
    t.type("big");
    await vi.runAllTimersAsync();
    expect(t.statuses.at(-1)).toBe("unsaved");
    expect(t.note.isDirty()).toBe(true);
    t.type("smaller");
    await vi.runAllTimersAsync();
    expect(t.statuses.at(-1)).toBe("saved");
  });
});

describe("changes on disk", () => {
  it("reloads its own note unless the cursor is in it", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.files.set(`alpha/${NOTE}`, "from disk");
    t.editor.hasFocus = true;
    t.note.storeChanged({ name: NOTE, shared: false, project: "alpha" });
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("");
    t.editor.hasFocus = false;
    t.note.storeChanged({ name: "other.md", shared: false, project: "alpha" });
    t.note.storeChanged({ name: NOTE, shared: true, project: null });
    t.note.storeChanged({ name: NOTE, shared: false, project: "beta" });
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("");
    t.note.storeChanged({ name: NOTE, shared: false, project: "alpha" });
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("from disk");
  });
});

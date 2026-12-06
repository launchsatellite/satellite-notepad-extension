import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNote, NOTE, SAVE_DELAY, type Status } from "../src/note";

function setup() {
  const files = new Map<string, string>();
  let selected: string | null = "alpha";
  const writes: { project: string | null; text: string }[] = [];
  const store = {
    read: vi.fn(async (name: string) => files.get(`${selected}/${name}`) ?? null),
    write: vi.fn(async (name: string, text: string) => {
      writes.push({ project: selected, text });
      files.set(`${selected}/${name}`, text);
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
    currentProject: async () => selected,
    onStatus: (status) => statuses.push(status),
  });
  const type = (text: string) => {
    editor.value = text;
    note.changed();
  };
  const select = (id: string | null) => {
    selected = id;
    note.open(id);
  };
  const selectInHost = (id: string | null) => {
    selected = id;
  };
  return { files, store, editor, statuses, note, type, select, selectInHost, writes };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("saving", () => {
  it("loads the project's note when it opens", async () => {
    const t = setup();
    t.files.set(`alpha/${NOTE}`, "# Next up");
    t.select("alpha");
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("# Next up");
    expect(t.statuses).toEqual(["loading", "ready"]);
  });

  it("saves once, half a second after the last change", async () => {
    const t = setup();
    t.select("alpha");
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
    t.select("alpha");
    await vi.runAllTimersAsync();
    await t.note.flush();
    expect(t.store.write).not.toHaveBeenCalled();
    t.type("draft");
    await t.note.flush();
    expect(t.writes).toEqual([{ project: "alpha", text: "draft" }]);
    await vi.runAllTimersAsync();
    expect(t.store.write).toHaveBeenCalledTimes(1);
  });

  it("keeps text typed before a switch and saves it to its own project", async () => {
    const t = setup();
    t.select("alpha");
    await vi.runAllTimersAsync();
    t.type("alpha thoughts");
    t.files.set(`beta/${NOTE}`, "beta note");
    t.select("beta");
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("beta note");
    expect(t.writes).toEqual([]);
    t.select("alpha");
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("alpha thoughts");
    expect(t.writes).toEqual([{ project: "alpha", text: "alpha thoughts" }]);
  });

  it("never writes into a project Satellite switched to before the view heard of it", async () => {
    const t = setup();
    t.select("alpha");
    await vi.runAllTimersAsync();
    t.type("alpha only");
    t.selectInHost("beta");
    await vi.runAllTimersAsync();
    expect(t.writes).toEqual([]);
    t.select("beta");
    await vi.runAllTimersAsync();
    expect(t.writes).toEqual([]);
    t.select("alpha");
    await vi.runAllTimersAsync();
    expect(t.writes).toEqual([{ project: "alpha", text: "alpha only" }]);
  });

  it("shows the empty state without a project and ignores typing", async () => {
    const t = setup();
    t.select(null);
    t.note.changed();
    await vi.runAllTimersAsync();
    expect(t.statuses).toEqual(["no-project"]);
    expect(t.store.write).not.toHaveBeenCalled();
  });

  it("marks a failed save as unsaved and tries again on the next change", async () => {
    const t = setup();
    t.select("alpha");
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
  it("reloads unless the cursor is in the note or it has unsaved text", async () => {
    const t = setup();
    t.select("alpha");
    await vi.runAllTimersAsync();
    t.files.set(`alpha/${NOTE}`, "from disk");
    t.editor.hasFocus = true;
    t.note.storeChanged({ name: NOTE, shared: false });
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("");
    t.editor.hasFocus = false;
    t.note.storeChanged({ name: "other.md", shared: false });
    t.note.storeChanged({ name: NOTE, shared: true });
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("");
    t.note.storeChanged({ name: NOTE, shared: false });
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("from disk");
  });
});

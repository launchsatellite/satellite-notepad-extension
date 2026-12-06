import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoreOptions } from "../types/satellite.d.ts";
import { createNote, NOTE, SAVE_DELAY, type Status } from "../src/note.ts";

function setup() {
  const files = new Map<string, string>();
  const writes: { project: string | undefined; text: string }[] = [];
  // Like Satellite, the store handles calls strictly in the order they were made.
  let order: Promise<unknown> = Promise.resolve();
  const inOrder = <T>(call: () => T | Promise<T>): Promise<T> => {
    const done = order.then(call);
    order = done.catch(() => {});
    return done;
  };
  const store = {
    read: vi.fn((name: string, options?: StoreOptions) =>
      inOrder(() => files.get(`${options?.project}/${name}`) ?? null),
    ),
    write: vi.fn((name: string, text: string, options?: StoreOptions) =>
      inOrder(() => {
        writes.push({ project: options?.project, text });
        files.set(`${options?.project}/${name}`, text);
      }),
    ),
  };
  const editor = { value: "" };
  const statuses: Status[] = [];
  const note = createNote({
    store,
    editor: {
      text: () => editor.value,
      replace: (text) => {
        editor.value = text;
      },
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
  it("reloads its own note while nothing typed is unsaved", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.files.set(`alpha/${NOTE}`, "from disk");
    t.note.storeChanged({ name: "other.md", shared: false, project: "alpha" });
    t.note.storeChanged({ name: NOTE, shared: true, project: null });
    t.note.storeChanged({ name: NOTE, shared: false, project: "beta" });
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("");
    t.note.storeChanged({ name: NOTE, shared: false, project: "alpha" });
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("from disk");
  });

  it("keeps unsaved typing over a change on disk, and the next save wins", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.type("typed");
    t.files.set(`alpha/${NOTE}`, "from disk");
    t.note.storeChanged({ name: NOTE, shared: false, project: "alpha" });
    await vi.advanceTimersByTimeAsync(SAVE_DELAY);
    expect(t.editor.value).toBe("typed");
    expect(t.files.get(`alpha/${NOTE}`)).toBe("typed");
  });
});

describe("saves in order", () => {
  it("ends with the newest text when two saves go out in a row", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.type("first");
    const first = t.note.flush();
    t.type("second");
    const second = t.note.flush();
    await Promise.all([first, second]);
    expect(t.writes.map((w) => w.text)).toEqual(["first", "second"]);
    expect(t.files.get(`alpha/${NOTE}`)).toBe("second");
  });

  it("reads A's new text after A, B and back to A before A's save resolved", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.type("alpha new");
    t.note.open("beta");
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("alpha new");
    expect(t.statuses.at(-1)).toBe("saved");
  });
});

describe("a read never replaces typing", () => {
  it("ignores a read when typing came after it started or a draft is waiting", async () => {
    const t = setup();
    t.files.set(`alpha/${NOTE}`, "on disk");
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.files.set(`alpha/${NOTE}`, "changed on disk");
    t.note.storeChanged({ name: NOTE, shared: false, project: "alpha" });
    t.type("typed while reading");
    await vi.advanceTimersByTimeAsync(0);
    expect(t.editor.value).toBe("typed while reading");

    t.store.write.mockRejectedValueOnce(new Error("failed"));
    await vi.runAllTimersAsync();
    expect(t.note.isDirty()).toBe(true);
    t.note.storeChanged({ name: NOTE, shared: false, project: "alpha" });
    await vi.runAllTimersAsync();
    expect(t.editor.value).toBe("typed while reading");
  });
});

describe("hiding and switching", () => {
  it("saves to the original project when the switch comes inside the 500ms window", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.type("alpha words");
    await vi.advanceTimersByTimeAsync(SAVE_DELAY / 2);
    t.note.open("beta");
    await vi.runAllTimersAsync();
    expect(t.writes).toEqual([{ project: "alpha", text: "alpha words" }]);
  });

  it("flushes the pending save in the promise onHide gets", async () => {
    const t = setup();
    t.note.open("alpha");
    await vi.runAllTimersAsync();
    t.type("last words");
    const onHide = () => t.note.flush();
    await onHide();
    expect(t.writes).toEqual([{ project: "alpha", text: "last words" }]);
  });
});

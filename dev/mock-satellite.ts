// An approximation of Satellite's /_satellite/view.js for working in a browser with npm run dev.
// The store lives in localStorage, the two projects are made up and the bar at the bottom left switches the
// theme and the project. Satellite serves the real runtime to every view, so check there too.

import type {
  Satellite,
  SatelliteContext,
  SatelliteError,
  SatelliteTheme,
  StoreChange,
  StoreOptions,
} from "../types/satellite.d.ts";
import manifest from "../satellite-extension.json";

type Listener<T> = (value: T) => void;

const prefix = `satellite-mock:${manifest.id}:`;
const namePattern = /^(?=.{1,64}$)[a-z0-9][a-z0-9._-]*\.(?:md|json|txt)$/;
const projects = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Orbit", folder: "/orbit" },
  { id: "00000000-0000-4000-8000-000000000002", name: "Relay", folder: "/relay" },
];

function contextFor(id: string | null): SatelliteContext {
  const project = projects.find((each) => each.id === id) ?? null;
  if (project === null) return { project: null, workspace: null };
  return { project, workspace: { name: "main", folder: project.folder, branch: "main" } };
}

let context: SatelliteContext = contextFor(projects[0]?.id ?? null);
let theme: SatelliteTheme = {
  type: localStorage.getItem(`${prefix}theme`) === "light" ? "light" : "dark",
};
const contextListeners = new Set<Listener<SatelliteContext>>();
const themeListeners = new Set<Listener<SatelliteTheme>>();
const storeListeners = new Set<Listener<StoreChange>>();
const hideListeners = new Set<() => void | Promise<void>>();

function subscribe<T>(listeners: Set<Listener<T>>, listener: Listener<T>): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function fail(code: SatelliteError["code"], message: string): SatelliteError {
  return Object.assign(new Error(message), { code });
}

function key(name: string, options?: StoreOptions): string {
  if (!namePattern.test(name)) throw fail("invalid", `${name} is not a store name.`);
  if (options?.shared) return `${prefix}shared/${name}`;
  const projectId = options?.project ?? context.project?.id;
  if (projectId === undefined) throw fail("no-project", "No project is selected.");
  if (!projects.some((each) => each.id === projectId)) {
    throw fail("not-found", `No project has the id ${projectId}.`);
  }
  return `${prefix}${projectId}/${name}`;
}

function applyTheme(): void {
  document.documentElement.dataset["theme"] = theme.type;
}

function drawBar(): void {
  const bar = document.createElement("div");
  bar.setAttribute(
    "style",
    "position:fixed;inset:auto auto 8px 8px;display:flex;align-items:center;gap:6px;z-index:9",
  );
  const note = document.createElement("span");
  note.className = "sat-label";
  note.textContent = "Mock, approximate";
  const themeButton = document.createElement("button");
  themeButton.className = "sat-button sat-small";
  const picker = document.createElement("select");
  picker.className = "sat-input";
  picker.setAttribute("aria-label", "Project");
  picker.style.height = "24px";
  picker.style.padding = "0 6px";
  for (const { id, name } of [...projects, { id: "", name: "No project" }]) {
    picker.append(new Option(name, id));
  }
  picker.value = context.project?.id ?? "";
  const label = () => {
    themeButton.textContent = theme.type === "dark" ? "Light" : "Dark";
  };
  themeButton.addEventListener("click", () => {
    theme = { type: theme.type === "dark" ? "light" : "dark" };
    localStorage.setItem(`${prefix}theme`, theme.type);
    applyTheme();
    themeListeners.forEach((listener) => listener(theme));
    label();
  });
  picker.addEventListener("change", () => {
    context = contextFor(picker.value || null);
    contextListeners.forEach((listener) => listener(context));
  });
  label();
  bar.append(note, themeButton, picker);
  document.body.append(bar);
}

// Satellite handles one extension's store calls strictly in the order they were posted.
let storeQueue: Promise<unknown> = Promise.resolve();
function inOrder<T>(call: () => T): Promise<T> {
  const done = storeQueue.then(call);
  storeQueue = done.catch(() => {});
  return done;
}

const satellite: Satellite = {
  apiVersion: 1,
  extensionId: manifest.id,
  viewId: manifest.views[0]?.id ?? "main",
  context: async () => context,
  onContext: (listener) => subscribe(contextListeners, listener),
  theme: () => theme,
  onTheme: (listener) => subscribe(themeListeners, listener),
  store: {
    read: (name, options) => inOrder(() => localStorage.getItem(key(name, options))),
    write: (name, text, options) =>
      inOrder(() => {
        if (new TextEncoder().encode(text).length > 1024 * 1024) {
          throw fail("limit", `${name} is over 1 MiB.`);
        }
        localStorage.setItem(key(name, options), text);
      }),
    list: (options) =>
      inOrder(() => {
        const start = key("x.txt", options).slice(0, -"x.txt".length);
        return Object.keys(localStorage)
          .filter((each) => each.startsWith(start) && !each.slice(start.length).includes("/"))
          .map((each) => each.slice(start.length))
          .sort();
      }),
    remove: (name, options) => inOrder(() => localStorage.removeItem(key(name, options))),
    onChange: (listener) => subscribe(storeListeners, listener),
  },
  copy: (text) => navigator.clipboard.writeText(text),
  open: async (url) => {
    if (!/^https?:\/\//.test(url)) throw fail("refused", "Only http and https open.");
    if (confirm(`Open ${url}?`)) window.open(url, "_blank", "noopener");
  },
  onHide: (listener) => {
    hideListeners.add(listener);
    return () => hideListeners.delete(listener);
  },
  helper: null,
};

// Satellite waits for these before it removes the frame. A browser closing the tab doesn't wait,
// so here they only start.
window.addEventListener("pagehide", () => hideListeners.forEach((listener) => void listener()));

window.addEventListener("storage", (event) => {
  if (event.key === null || !event.key.startsWith(prefix)) return;
  const rest = event.key.slice(prefix.length);
  const slash = rest.indexOf("/");
  if (slash === -1) return;
  const scope = rest.slice(0, slash);
  const shared = scope === "shared";
  const change = { name: rest.slice(slash + 1), shared, project: shared ? null : scope };
  storeListeners.forEach((listener) => listener(change));
});

applyTheme();
window.satellite = satellite;
if (document.body) drawBar();
else document.addEventListener("DOMContentLoaded", drawBar);

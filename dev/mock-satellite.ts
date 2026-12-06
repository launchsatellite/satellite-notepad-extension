// An approximation of Satellite's /_satellite/view.js for working in a browser with npm run dev.
// The store lives in localStorage, the project is made up and the bar at the bottom switches the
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
const namePattern = /^[a-z0-9][a-z0-9._-]{0,59}\.(md|json|txt)$/;
const project = { id: "00000000-0000-4000-8000-000000000001", name: "Orbit", folder: "/orbit" };
const workspace = { name: "main", folder: "/orbit", branch: "main" };

let context: SatelliteContext = { project, workspace };
let theme: SatelliteTheme = {
  type: localStorage.getItem(`${prefix}theme`) === "light" ? "light" : "dark",
};
const contextListeners = new Set<Listener<SatelliteContext>>();
const themeListeners = new Set<Listener<SatelliteTheme>>();
const storeListeners = new Set<Listener<StoreChange>>();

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
  return `${prefix}${projectId}/${name}`;
}

function applyTheme(): void {
  document.documentElement.dataset["theme"] = theme.type;
}

function drawBar(): void {
  const bar = document.createElement("div");
  bar.setAttribute(
    "style",
    "position:fixed;inset:auto 8px 8px auto;display:flex;gap:6px;z-index:9",
  );
  const note = document.createElement("span");
  note.className = "sat-label";
  note.textContent = "Mock of Satellite, approximate";
  const themeButton = document.createElement("button");
  const projectButton = document.createElement("button");
  for (const button of [themeButton, projectButton]) button.className = "sat-button sat-small";
  const label = () => {
    themeButton.textContent = theme.type === "dark" ? "Light" : "Dark";
    projectButton.textContent = context.project ? "No project" : "Orbit";
  };
  themeButton.addEventListener("click", () => {
    theme = { type: theme.type === "dark" ? "light" : "dark" };
    localStorage.setItem(`${prefix}theme`, theme.type);
    applyTheme();
    themeListeners.forEach((listener) => listener(theme));
    label();
  });
  projectButton.addEventListener("click", () => {
    context = context.project ? { project: null, workspace: null } : { project, workspace };
    contextListeners.forEach((listener) => listener(context));
    label();
  });
  label();
  bar.append(note, themeButton, projectButton);
  document.body.append(bar);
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
    read: async (name, options) => localStorage.getItem(key(name, options)),
    write: async (name, text, options) => {
      if (new TextEncoder().encode(text).length > 1024 * 1024) {
        throw fail("limit", `${name} is over 1 MiB.`);
      }
      localStorage.setItem(key(name, options), text);
    },
    list: async (options) => {
      const start = key("x.txt", options).slice(0, -"x.txt".length);
      return Object.keys(localStorage)
        .filter((each) => each.startsWith(start) && !each.slice(start.length).includes("/"))
        .map((each) => each.slice(start.length))
        .sort();
    },
    remove: async (name, options) => localStorage.removeItem(key(name, options)),
    onChange: (listener) => subscribe(storeListeners, listener),
  },
  copy: (text) => navigator.clipboard.writeText(text),
  open: async (url) => {
    if (!/^https?:\/\//.test(url)) throw fail("refused", "Only http and https open.");
    if (confirm(`Open ${url}?`)) window.open(url, "_blank", "noopener");
  },
  helper: null,
};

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

// An approximation of Satellite's /_satellite/view.js for working in a browser with npm run dev.
// The store lives in localStorage, the two projects are made up and the bar at the bottom left switches the
// theme and the project. Satellite serves the real runtime to every view, so check there too.

import type {
  Satellite,
  SatelliteContext,
  SatelliteErrorCode,
  SatelliteHelper,
  SatelliteTheme,
  StoreChange,
  StoreOptions,
} from "../types/satellite.d.ts";
import manifest from "../satellite-extension.json";

type Listener<T> = (value: T) => void;

const prefix = `satellite-mock:${manifest.id}:`;
const namePattern = /^(?=.{1,64}$)[a-z0-9][a-z0-9._-]*\.(?:md|json|txt)$/;
const fileBytes = 1024 * 1024;
const projects = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Orbit", folder: "/orbit" },
  { id: "00000000-0000-4000-8000-000000000002", name: "Relay", folder: "/relay" },
];
// The tokens Satellite hands a view, from its app tokens. Paired grounds are left out here.
const tokenNames = [
  "bg",
  "win",
  "side",
  "raised",
  "sel",
  "hover",
  "line",
  "ctl",
  "fg",
  "fg2",
  "dim",
  "sigfg",
  "add",
  "addfg",
  "del",
  "delfg",
  "accent",
  "signal",
  "pri-bg",
  "pri-fg",
  "volt",
  "volt-edge",
  "lilac",
  "lilac-edge",
  "working",
  "idle",
  "danger",
  "on-accent",
  "shadow",
  "selection",
];

class SatelliteError extends Error {
  readonly code: SatelliteErrorCode;
  constructor(code: SatelliteErrorCode, message: string) {
    super(message);
    this.name = "SatelliteError";
    this.code = code;
  }
}

function contextFor(id: string | null): SatelliteContext {
  const project = projects.find((each) => each.id === id) ?? null;
  if (project === null) return { project: null, workspace: null };
  return { project, workspace: { name: "main", folder: project.folder, branch: "main" } };
}

let context: SatelliteContext = contextFor(projects[0]?.id ?? null);
function savedTheme(): SatelliteTheme["type"] {
  try {
    return localStorage.getItem(`${prefix}theme`) === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

let themeType = savedTheme();
let theme: SatelliteTheme = Object.freeze({ type: themeType, tokens: Object.freeze({}) });
let declined = false;
let asking = false;
const contextListeners = new Set<Listener<SatelliteContext>>();
const themeListeners = new Set<Listener<SatelliteTheme>>();
const storeListeners = new Set<Listener<StoreChange>>();
const hideListeners = new Set<() => unknown>();

function subscribe<T>(listeners: Set<Listener<T>>, listener: Listener<T>): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function key(name: string, options?: StoreOptions): string {
  if (!namePattern.test(name)) {
    throw new SatelliteError(
      "refused",
      "A stored file needs a plain lowercase name ending in .md, .json or .txt, at most 64 characters.",
    );
  }
  if (options?.shared) return `${prefix}shared/${name}`;
  const projectId = options?.project ?? context.project?.id;
  if (projectId === undefined) throw new SatelliteError("no-project", "No project is selected.");
  if (!projects.some((each) => each.id === projectId)) {
    throw new SatelliteError("not-found", "That project isn't in Satellite anymore.");
  }
  return `${prefix}${projectId}/${name}`;
}

function applyTheme(): void {
  const root = document.documentElement;
  root.dataset["theme"] = themeType;
  root.style.colorScheme = themeType;
  const styles = getComputedStyle(root);
  const tokens: Record<string, string> = {};
  for (const name of tokenNames) {
    const value = styles.getPropertyValue(`--${name}`).trim();
    if (value !== "") tokens[name] = value;
  }
  theme = Object.freeze({ type: themeType, tokens: Object.freeze(tokens) });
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
    themeButton.textContent = themeType === "dark" ? "Light" : "Dark";
  };
  themeButton.addEventListener("click", () => {
    themeType = themeType === "dark" ? "light" : "dark";
    try {
      localStorage.setItem(`${prefix}theme`, themeType);
    } catch {
      // Only the choice for the next load is lost.
    }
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

// Satellite handles one extension's store calls strictly in the order they were made.
let storeQueue: Promise<unknown> = Promise.resolve();
function inOrder<T>(call: () => T): Promise<T> {
  const done = storeQueue.then(call);
  storeQueue = done.catch(() => {});
  return done;
}

// A browser runs no helper, so a declared one answers as a helper that isn't running.
const helper: SatelliteHelper = Object.freeze({
  send: async () => {
    throw new SatelliteError("refused", "The helper isn't running in the browser mock.");
  },
  onMessage: () => () => {},
  onExit: () => () => {},
  restart: async () => {
    throw new SatelliteError("failed", "The browser mock runs no helper.");
  },
});

const satellite: Satellite = Object.freeze({
  apiVersion: 1,
  extensionId: manifest.id,
  viewId: manifest.views[0]?.id ?? "main",
  context: async () => context,
  onContext: (listener: Listener<SatelliteContext>) => subscribe(contextListeners, listener),
  theme: () => theme,
  onTheme: (listener: Listener<SatelliteTheme>) => subscribe(themeListeners, listener),
  store: Object.freeze({
    read: (name: string, options?: StoreOptions) =>
      inOrder(() => localStorage.getItem(key(name, options))),
    write: (name: string, text: string, options?: StoreOptions) =>
      inOrder(() => {
        if (new TextEncoder().encode(text).length > fileBytes) {
          throw new SatelliteError("limit", "A stored file can be 1 MiB at most.");
        }
        localStorage.setItem(key(name, options), text);
      }),
    list: (options?: StoreOptions) =>
      inOrder(() => {
        const start = key("x.txt", options).slice(0, -"x.txt".length);
        return Object.keys(localStorage)
          .filter((each) => each.startsWith(start) && !each.slice(start.length).includes("/"))
          .map((each) => each.slice(start.length))
          .sort();
      }),
    remove: (name: string, options?: StoreOptions) =>
      inOrder(() => localStorage.removeItem(key(name, options))),
    onChange: (listener: Listener<StoreChange>) => subscribe(storeListeners, listener),
  }),
  copy: (text: string) =>
    navigator.clipboard.writeText(text).catch(() => {
      throw new SatelliteError(
        "refused",
        "A view can copy only right after you press something in it.",
      );
    }),
  open: async (url: string) => {
    const address = URL.parse(url);
    if (address === null || (address.protocol !== "https:" && address.protocol !== "http:")) {
      throw new SatelliteError("invalid", "A view can open only http or https addresses.");
    }
    if (declined) throw new SatelliteError("refused", "You declined a link from this view.");
    if (asking) throw new SatelliteError("refused", "A link from this view is already asking.");
    asking = true;
    setTimeout(() => {
      try {
        if (confirm(`Open ${address.href}?`)) window.open(address.href, "_blank", "noopener");
        else declined = true;
      } finally {
        asking = false;
      }
    });
  },
  onHide: (listener: () => unknown) => {
    hideListeners.add(listener);
    return () => {
      hideListeners.delete(listener);
    };
  },
  helper: "helper" in manifest ? helper : null,
});

// Satellite waits for these, up to a second, before it removes the frame. A closing tab doesn't
// wait, so here they only start.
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
Object.defineProperty(window, "satellite", {
  value: satellite,
  writable: false,
  configurable: false,
  enumerable: true,
});
if (document.body) drawBar();
else document.addEventListener("DOMContentLoaded", drawBar);

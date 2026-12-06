import type { Satellite, SatelliteContext, StoreChange } from "../types/satellite";

// Development only. Under `npm run dev` there is no Satellite around the page, so this stands in
// for window.satellite with a store in localStorage. Pick the project with ?project=<id>, an empty
// value meaning none, and edit the same project in a second tab to see a change made elsewhere.
// The build drops this file, since main.ts loads it only when import.meta.env.DEV is true.

const tokens = `:root{--bg:#08080a;--hover:#131315;--sel:#18181b;--line:#1c1c1f;--ctl:#2e2e33;
--fg:#ededea;--fg2:#b4b4b8;--dim:#82828a;--accent:#6a4bff;--on-accent:#fff;
--font-sans:"Funnel Sans",system-ui,sans-serif;--font-mono:"Geist Mono",ui-monospace,monospace;
--font-pixel:"Geist Pixel",ui-monospace,monospace}
html,body{margin:0;height:100%;background:var(--bg);color:var(--fg);font:13px var(--font-sans)}`;

export function installDevSatellite() {
  const style = document.createElement("style");
  style.textContent = tokens;
  document.head.append(style);

  const param = new URLSearchParams(location.search).get("project");
  const id = param === null ? "demo" : param || null;
  const context: SatelliteContext = {
    project: id ? { id, name: id, folder: `/dev/${id}` } : null,
    workspace: null,
  };
  const key = (name: string, shared?: boolean) => `dev:${shared ? "shared" : id}:${name}`;
  const needProject = (shared?: boolean) => {
    if (!shared && !id) throw Object.assign(new Error("No project is selected."), { code: "no-project" });
  };
  const changes = new Set<(change: StoreChange) => void>();
  window.addEventListener("storage", (event) => {
    const match = event.key && /^dev:([^:]+):(.+)$/.exec(event.key);
    if (!match || (match[1] !== id && match[1] !== "shared")) return;
    for (const listener of changes) listener({ name: match[2], shared: match[1] === "shared" });
  });

  const satellite: Satellite = {
    apiVersion: 1,
    extensionId: "satellite.notepad",
    viewId: "note",
    context: async () => context,
    onContext: () => () => {},
    theme: () => ({ type: "dark" }),
    onTheme: () => () => {},
    store: {
      read: async (name, options) => (needProject(options?.shared), localStorage.getItem(key(name, options?.shared))),
      write: async (name, text, options) => (needProject(options?.shared), localStorage.setItem(key(name, options?.shared), text)),
      list: async () => [],
      remove: async (name, options) => localStorage.removeItem(key(name, options?.shared)),
      onChange: (listener) => (changes.add(listener), () => changes.delete(listener)),
    },
    copy: (text) => navigator.clipboard.writeText(text),
    open: async (url) => void window.open(url, "_blank", "noopener"),
    helper: null,
  };
  window.satellite = satellite;
}

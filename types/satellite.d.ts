// The view API of Satellite extensions, apiVersion 1. Satellite serves the runtime at
// /_satellite/view.js and the stylesheet at /_satellite/theme.css on every extension origin,
// extension://<id>/.

export interface SatelliteProject {
  id: string; // stable UUID of the project in Satellite
  name: string;
  folder: string;
}

export interface SatelliteWorkspace {
  name: string;
  folder: string;
  branch: string | null;
}

export interface SatelliteContext {
  project: SatelliteProject | null; // null while no project is selected
  workspace: SatelliteWorkspace | null;
}

export interface SatelliteTheme {
  type: "light" | "dark"; // the ground the current theme sits on, curated themes included
}

export interface StoreOptions {
  shared?: boolean; // false (default) = a project's folder, true = shared across projects
  project?: string; // project id to use, default the selected one; must be a project Satellite knows,
  // ignored when shared. Lets a view finish a save for the project it was editing after a switch.
}

export interface StoreChange {
  name: string;
  shared: boolean;
  project: string | null; // the project whose file changed, null when shared
}

export type Unsubscribe = () => void;

export interface SatelliteStore {
  // Names: lowercase, ^[a-z0-9][a-z0-9._-]*\.(md|json|txt)$ , at most 64 characters in all, at most 1 MiB of UTF-8 per file,
  // 50 MiB and 1000 files per extension. read answers null for a missing file.
  // Without a selected project, a non-shared call fails with code "no-project".
  read(name: string, options?: StoreOptions): Promise<string | null>;
  write(name: string, text: string, options?: StoreOptions): Promise<void>;
  list(options?: StoreOptions): Promise<string[]>;
  remove(name: string, options?: StoreOptions): Promise<void>;
  onChange(listener: (change: StoreChange) => void): Unsubscribe; // changes made outside this view
}

export interface SatelliteHelper {
  send(message: unknown): void; // any JSON value, at most 1 MiB once serialised
  onMessage(listener: (message: unknown) => void): Unsubscribe;
  onExit(listener: (exit: { code: number | null; restartable: boolean }) => void): Unsubscribe;
  restart(): Promise<void>;
}

export interface SatelliteError extends Error {
  code: "invalid" | "no-project" | "limit" | "not-found" | "refused" | "failed";
}

export interface Satellite {
  readonly apiVersion: 1;
  readonly extensionId: string;
  readonly viewId: string;
  context(): Promise<SatelliteContext>;
  onContext(listener: (context: SatelliteContext) => void): Unsubscribe;
  theme(): SatelliteTheme;
  onTheme(listener: (theme: SatelliteTheme) => void): Unsubscribe; // tokens are already applied when it fires
  store: SatelliteStore;
  copy(text: string): Promise<void>; // only right after a press inside this view, once per press, else "refused"
  open(url: string): Promise<void>; // http or https only, Satellite asks the person first
  // Called before the view unloads (hidden or closed). Satellite waits until every returned promise
  // settles, or one second, then removes the frame. Use it to flush unsaved work.
  onHide(listener: () => void | Promise<void>): Unsubscribe;
  helper: SatelliteHelper | null; // null when the manifest declares no helper
}

declare global {
  interface Window {
    satellite: Satellite;
  }
}

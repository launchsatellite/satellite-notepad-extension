// The view API of Satellite extensions, apiVersion 1, as /_satellite/view.js gives it. Satellite
// serves the runtime and /_satellite/theme.css at every extension's address, extension://<id>/.
// EXTENSIONS.md in the Satellite repository is the contract.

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
  type: "light" | "dark"; // the ground the shown theme sits on, curated themes included
  // Every token Satellite set as a CSS variable, by name without the dashes, such as bg, fg and accent.
  tokens: Readonly<Record<string, string>>;
}

export interface StoreOptions {
  shared?: boolean; // true works on the shared folder, otherwise a project's folder
  // A project Satellite knows, default the selected one, ignored when shared. Lets a save started
  // before a switch land where it was edited. An unknown id fails with "not-found".
  project?: string;
}

export interface StoreChange {
  name: string;
  shared: boolean;
  project: string | null; // the project whose file changed, null when shared
}

export type Unsubscribe = () => void;

export interface SatelliteStore {
  // Names match ^(?=.{1,64}$)[a-z0-9][a-z0-9._-]*\.(md|json|txt)$ . A file holds at most 1 MiB of
  // UTF-8, an extension at most 50 MiB and 1000 files, else "limit". Without a selected project a
  // call for a project fails with "no-project". Calls run one at a time in the order they are made.
  read(name: string, options?: StoreOptions): Promise<string | null>; // null for a missing file
  write(name: string, text: string, options?: StoreOptions): Promise<void>; // replaces the whole file
  list(options?: StoreOptions): Promise<string[]>; // names in order
  remove(name: string, options?: StoreOptions): Promise<void>; // succeeds when already gone
  onChange(listener: (change: StoreChange) => void): Unsubscribe; // changes made outside this view
}

export interface SatelliteHelper {
  // Any JSON value. Rejects with "refused" while the helper isn't running, "limit" while it isn't
  // reading, and "invalid" for a value JSON can't hold.
  send(message: unknown): Promise<void>;
  onMessage(listener: (message: unknown) => void): Unsubscribe; // every line the helper prints, parsed
  onExit(listener: () => void): Unsubscribe; // the helper stopped and stays stopped
  restart(): Promise<void>;
}

export type SatelliteErrorCode =
  "invalid" | "no-project" | "limit" | "not-found" | "refused" | "failed";

// Every refused call rejects with one, its message a sentence a person can read.
export interface SatelliteError extends Error {
  readonly code: SatelliteErrorCode;
}

export interface Satellite {
  readonly apiVersion: 1;
  readonly extensionId: string;
  readonly viewId: string;
  context(): Promise<SatelliteContext>;
  onContext(listener: (context: SatelliteContext) => void): Unsubscribe;
  theme(): SatelliteTheme;
  onTheme(listener: (theme: SatelliteTheme) => void): Unsubscribe; // tokens are already applied when it fires
  readonly store: SatelliteStore;
  // Plain text through the browser's clipboard, only within a few seconds of a press inside this
  // view's frame, else "refused". A view can never read the clipboard.
  copy(text: string): Promise<void>;
  // An http or https address, shown in Satellite's link dialog with Cancel first. Refused while a
  // link dialog is showing, and after the person cancels until this view is shown again.
  open(url: string): Promise<void>;
  // Runs before the view unloads, when hidden, closed or reloaded and when Satellite quits.
  // Satellite waits until every listener settles, or one second. Store calls made then without a
  // project go to the project the view was showing.
  onHide(listener: () => unknown): Unsubscribe;
  // Null when the manifest declares no helper. Set once context() answers.
  readonly helper: SatelliteHelper | null;
}

declare global {
  interface Window {
    readonly satellite: Satellite;
  }
}

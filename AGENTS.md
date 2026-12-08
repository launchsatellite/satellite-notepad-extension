# AGENTS.md

Rules for every agent working on Notepad, the official Satellite extension for a markdown note per project. People follow the same rules ([CONTRIBUTING.md](CONTRIBUTING.md)). This file loads every session, so it stays short.

## Read first, only as far as the task needs

1. [README.md](README.md), what Notepad does, how it builds, runs in Satellite and releases.
2. The [starter's guide](https://github.com/launchsatellite/satellite-extension-template/blob/main/GUIDE.md), how a view looks native, treats data as text and keeps its state.
3. [EXTENSIONS.md](https://github.com/launchsatellite/satellite/blob/main/EXTENSIONS.md), the contract Satellite holds a view to.
4. `types/satellite.d.ts`, the `satellite` object a view gets.

## Map

| Path | What |
| --- | --- |
| `satellite-extension.json` | the manifest Satellite reads before running anything |
| `icon.png` | Notepad's icon in the official extensions' strip family from Satellite's DESIGN.md, a 256 pixel square PNG the build copies beside the manifest |
| `index.html`, `src/main.ts`, `src/style.css` | the page and the editor's setup |
| `src/live-preview.ts`, `src/look.ts` | the live preview, which marks hide on which line, the hanging list markers, the task checkbox and the table grid, and the editor's look from the tokens |
| `src/commands.ts` | the keys for tasks, nesting, bold, italic and links, and pasting a link over a selection |
| `src/language.ts` | CommonMark with GitHub flavoured markdown |
| `src/note.ts` | loading and saving `note.md` per project |
| `types/satellite.d.ts` | the view API, apiVersion 1 |
| `dev/` | the browser mock of Satellite's runtime and stylesheet, used by `npm run dev` only |
| `test/` | the manifest's schema and the tests for the manifest, the live preview, the commands and saving |
| `.github/` | CI, the release workflow and the pull request template |

## Commands

```sh
npm ci            # install
npm run dev       # the view in a browser with the mock
npm run build     # dist/, the whole extension
npm run check     # format, typecheck, tests and build, as CI runs it
```

## Rules

- **A view is a sandboxed page.** An opaque origin with no network and no browser storage, no `eval`, no inline scripts, nothing from a CDN. Everything ships in `dist/`.
- **Data is text.** Anything from the store, the project, a person or a helper is drawn with `textContent`, never as HTML.
- **Look native.** Colour from the tokens and the `.sat-` parts only, never a raw colour, and check light and dark. The icon and the card with its header follow the Official extensions section of Satellite's [DESIGN.md](https://github.com/launchsatellite/satellite/blob/main/DESIGN.md).
- **State lives in `satellite.store`**, per project unless it truly spans projects, read defensively.
- **The manifest stays strict.** Only the fields the contract names, ids and paths as it states them. `npm test` checks it.
- **No helper.** Notepad is a view alone. A change that needs a helper or the network is a product decision for the maintainer.
- **Dependencies.** Latest stable versions checked with `npm view`, exact pins, and a runtime library only when it pays for its size.
- **The note is the person's.** Never lose typing. Every read and write names its project, saves wait 500ms after the last change and flush in `satellite.onHide` and before a project switch, and a change on disk never replaces unsaved typing.
- **No live preview library.** The preview walks CodeMirror's syntax tree itself and stays small enough to read in one sitting.
- **Tests only where they pay**, for the preview's decisions, the task toggle and save timing, and logic a quick run would miss. Prove the rest in a browser and in Satellite.

## The loop

1. Branch from an up-to-date `main`, one short branch per change, conventional commits like `feat(preview): ...` or `fix(note): ...`.
2. Build it, run it with `npm run dev`, then in Satellite through Add from a folder.
3. `npm run check` green, then open a pull request from the template. A person reviews and merges it.
4. Releases are a person's call. Never push a tag, publish a release or push to `main`.

## Writing

Every word, from docs to commits and the view's own copy, is concise and friendly. No colons in prose, every text starts with a capital, and the repo describes only its current state. No secrets, personal data or home-folder paths anywhere, and never credit an AI tool as an author.

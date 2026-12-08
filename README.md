# Notepad

A markdown note for each project, right in Satellite's rail. Write what's next beside your agents, and it is there again whenever you come back to that project.

Notepad is the first official Satellite extension. The note sits in a card in the rail, under a header with the project's name and whether your typing is saved. It renders markdown as you type and shows its marks only on the line your cursor is on, so a note reads clean and stays plain text underneath. Headings, emphasis, strikethrough, inline and fenced code, quotes, lists, tables, rules and links all follow GitHub flavoured markdown, plus `==highlights==`. Lists hang, so wrapped lines sit under their text, tables draw as a grid and a task list's checkboxes tick with a click.

## Keys

| Key | What it does |
| --- | --- |
| Enter | Continues a list, a numbered list or a task, and ends it on an empty item |
| Tab, Shift-Tab | Nests a list item one level in or out, with the items under it |
| Cmd-Enter | Ticks the task on the line, or turns the line into a task |
| Cmd-B, Cmd-I | Bold and italic around the selection, again to take them off |
| Cmd-K | Turns the selection into a link and selects where its address goes |

On Windows and Linux, Ctrl stands in for Cmd. Pasting a web address over selected text makes that text a link.

## Install

In Satellite open **Settings**, then **Extensions**. Under **From Satellite**, turn on Notepad. Satellite downloads the latest release from this repository through your own `gh`, checks that this repository's own workflow attested it, and installs it. Notepad then shows as a tab in the rail after Workspace.

While Settings shows Extensions, Satellite checks for a newer release at most once an hour. It shows as **Update to** its version on Notepad's row and installs only when you press it.

## How it works

- **One note per project.** The note is `note.md` in Notepad's data folder for that project, `~/.satellite/extensions/satellite.notepad/data/<project-id>/`, a plain markdown file any editor opens. It never touches your repository, and it moves to the Trash with its project.
- **Saving.** Notepad saves half a second after you stop typing, and when the view hides or reloads or Satellite quits. A save always lands in the note it was typed in, even after you switch projects.
- **Changes on disk.** Edit `note.md` elsewhere and Notepad picks it up. While something you typed is still unsaved it keeps your text, and your next save wins.
- **Links.** Cmd-click, or Ctrl-click on Windows and Linux, opens a link through Satellite's link dialog, which asks you first.
- **Nothing else.** Notepad has no network and no helper, and it never sends your note to an agent. Copy what you want to hand over.

It draws only with Satellite's tokens, Funnel Sans for text and Geist Mono for code, so it matches every theme.

## Build from source

Install with Node 24, the version in `.nvmrc`.

```sh
npm ci
npm run dev       # the view in a browser with a mock of Satellite
npm run check     # format, typecheck, tests and build, as CI runs it
```

The mock keeps its store in `localStorage`, since it runs in a normal browser tab. Real views run on an opaque origin with no `localStorage`, IndexedDB or cookies, so Notepad keeps everything in `satellite.store`.

`npm run build` writes `dist/`, the whole extension. To run your build in Satellite, open **Settings**, then **Extensions**, choose **Add from a folder** and pick `dist/`. After each build press **Reload** on its row, or run **Reload this view** from the command menu.

The editor is CodeMirror 6 with a live preview of its own in `src/live-preview.ts`, and saving lives in `src/note.ts`. [EXTENSIONS.md](https://github.com/launchsatellite/satellite/blob/main/EXTENSIONS.md) is the contract a view follows, and the [starter's guide](https://github.com/launchsatellite/satellite-extension-template/blob/main/GUIDE.md) is how an extension like this one is built well.

## Releases

A maintainer sets `version` in `satellite-extension.json`, merges it and pushes a matching `v` tag. The release workflow checks, builds and attests `extension.zip` and drafts the release, which a person publishes. [CONTRIBUTING.md](CONTRIBUTING.md) has the details.

## Licence

MIT, [LICENSE](LICENSE).

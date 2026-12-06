# Contributing

Notepad is built by people and by coding agents working for them, under the same rules. Agents start from [AGENTS.md](AGENTS.md). This file is the same contract for people, plus what only a maintainer does.

## Setup

Clone, then install with Node 24, the version in `.nvmrc`.

```sh
npm ci
```

`npm run dev` starts the view in a browser. [AGENTS.md](AGENTS.md) lists every command.

## How work happens

1. `main` is the only long-lived branch and is kept green. One short branch per change, conventional commits.
2. `npm run check` passes locally and in CI, which runs it for every pull request and every push to `main`.
3. The change fixes every doc it made wrong, in the same pull request.
4. A finished branch gets an independent review, then a pull request with the template filled in and a conventional-commit title.
5. **A human merges it.** Pull requests are squash-merged, so the title becomes the one commit on `main`.

Tests are written only where they catch a real, likely failure. Most proof comes from running the view in a browser and in Satellite.

## Outside contributions

Notepad belongs to the Satellite Owners, who maintain it. A pull request from anyone else is merged only once its author has signed a contributor licence agreement with them, which the maintainer brings to the pull request.

## Maintainer only

To release, set `version` in `satellite-extension.json` in a pull request and merge it. Then tag that commit on `main` as `v` plus the version and push the tag. The release workflow refuses a tag that differs from the version, runs the check, builds and attests `extension.zip`, then drafts the release. Read the draft and publish it by hand.

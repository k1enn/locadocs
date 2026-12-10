# Contributing

Thanks for helping with locadocs! Small fixes and big ideas are both welcome.

## Before you start

- **Bugs:** open an issue with the steps to reproduce it, your browser, and a sample file if you can share one. Never post private documents.
- **Features:** open an issue first so we can agree on the idea before you write code.
- **Small fixes** (typos, clear bugs) can go straight to a pull request.

## Setup

```sh
npm install
npm run dev
```

See the [README](README.md) for the optional Exact PDF engine (`npm run fetch-lo`).

## Rules

- **Privacy first.** Files must never leave the device. Do not add uploads, analytics, trackers or remote calls that touch user files.
- **Stay fast.** Load heavy libraries only when a tool or viewer is used, like the existing viewers do. Ask in an issue before you add a new dependency.
- **Keep it simple.** Follow the patterns that already exist: viewers live in `src/viewers/`, and convert tools are entries in `src/convert.ts`. Prefer small, focused changes.
- **Accessibility.** Use real buttons and links, label icons, keep keyboard focus visible, and respect `prefers-reduced-motion`.
- **Style.** Match the code around you and reuse the theme variables in `src/app.css`. Write comments only to explain why, not what.

## Pull requests

1. Fork the repo and create a branch from `main`.
2. Make your change and test it in a real browser with real files.
3. Run `npm run check` and `npm run build`. Both must pass.
4. Use [Conventional Commits](https://www.conventionalcommits.org) with short titles, for example `feat(pdf): split by range` or `fix: keep accents in pdf text`.
5. Open the pull request with what changed and why. Add a screenshot for UI changes.

## Code of conduct

Be kind and respectful. We are all here to build something nice.

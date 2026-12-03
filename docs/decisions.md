# Decisions

Decisions refine or override the implementation plan. If the plan and this file disagree, this file wins.

## D-S00-1 – Missing kit files at S00 start

`docs/decisions.md` (D1, D2, D3, D15, D16) and `TUTORIAL.md` did not exist when S00 ran, by the user's choice. Versions were taken from `npm view` and plan §3. The original decision IDs are not recreated here; add them if the originals turn up.

## D-S00-2 – Library versions

Latest releases were installed (see `docs/versions.md`). Notably TypeScript resolved to 6.0.3, ESLint 10, Vite 8, Vitest 5, Zod 4. `@types/node` is pinned to ^24 to match the Node 24 engine.

## D-S00-3 – Prettier ignores kit docs

`docs`, `CLAUDE.md`, `TODO-FOR-ME.md` and `.claude` are in `.prettierignore` so `npm run format` does not rewrite spec files. A first `prettier --write .` before this was added reformatted them (whitespace only); that change was committed in S00.

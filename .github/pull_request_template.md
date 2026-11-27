# What and why

<!-- One or two lines: what this changes and why. Link the issue or impl doc. -->

## Checks

- [ ] `pnpm typecheck`, `pnpm lint`, `pnpm format:check`, `pnpm test` pass locally
- [ ] The e2e suite passes (`pnpm --filter @brewlite/web e2e`)

## Screens

Only if this PR adds or changes a baseline in `apps/web/e2e/screens/__screenshots__/`:

- [ ] The review is attached: the `screens:review` report, or screenshots of its pairs (`pnpm --filter @brewlite/web screens:review` with `FIGMA_TOKEN` set)
- [ ] **Matches its Figma frame**: every added or changed baseline was compared with its frame, and any drift was fixed in the code (the frame is the base), unless it is an agreed exception

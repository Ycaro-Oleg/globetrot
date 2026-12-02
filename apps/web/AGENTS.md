# Web app agent notes (apps/web)

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Globetrot notes

- The repository's rules start at the root [`AGENTS.md`](../../AGENTS.md); the canonical docs are in [`docs/`](../../docs/README.md).
- Product and design context for UI work: [`PRODUCT.md`](PRODUCT.md) and [`DESIGN.md`](DESIGN.md) (the impeccable design tooling reads both).
- In development (`next dev`) the app registers no service worker and removes one left from before, with its saved copies (`apps/web/app/app/_components/offline-support.tsx`): development file names do not change with their content, so a kept copy hid new styles. Offline reading ([ADR-0027](../../docs/architecture/adr/0027-offline-reading.md)) only runs in a production build.
- Check screens with `pnpm verify:web` from the repository root. The end-to-end journey (`pnpm --filter @globetrot/web test:e2e`) starts its API with `WIKIPEDIA_PLACES=off`, so it never calls Wikipedia.

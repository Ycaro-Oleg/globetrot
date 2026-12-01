# Git workflow

Decision record: [ADR-0009](../architecture/adr/0009-git-workflow.md).

## Branches

| Branch | Purpose | Created from | Merges into |
|---|---|---|---|
| `main` | Stable, release-ready. Tagged releases. Production on Railway deploys from it ([ADR-0034](../architecture/adr/0034-hosting-on-railway.md)) | — | — |
| `develop` | Integration of approved work | `main` | `main` (release PR) |
| `feature/issue-<n>-<slug>` | New functionality (`feature/<slug>` for work the owner asks for without an issue) | `develop` | `develop` |
| `fix/issue-<n>-<slug>` | Bug fix (`fix/<slug>` without an issue) | `develop` | `develop` |
| `docs/<slug>` | Documentation only | `develop` | `develop` |
| `chore/<slug>` | Tooling and maintenance | `develop` | `develop` |
| `spike/issue-<n>-<slug>` | Time-boxed, throwaway experiment. Only the findings doc is merged | `develop` | `develop` (docs only) |
| `hotfix/<slug>` | Urgent production fix | `main` | `main`, then **back-merged into `develop`** |

Examples: `feature/issue-12-trip-creation`, `fix/issue-42-mobile-pin-selection`.

**Never push directly to `main` or `develop`.** Protection is by convention plus CI, not by a GitHub setting ([ADR-0009](../architecture/adr/0009-git-workflow.md)), so the rule depends on everyone following it.

## Lifecycle

1. The milestone exists, with focused issues and acceptance criteria. (Work the owner asks for in chat may have no issue: the request is the contract, and the PR says what was asked.)
2. Assign yourself the issue, then branch from an up-to-date `develop`.
3. Implement one focused change, with tests and doc updates.
4. Open a PR into `develop` using the template, and include the handoff section.
5. CI passes, review happens, the acceptance criteria are checked off.
6. **The owner approves the merge, in chat, for each PR.** Then squash-merge, with a PR title in Conventional Commit form. Delete the branch. **Close the issue manually** with a comment linking the PR. GitHub only honours `Closes #n` on merges into the default branch (`main`), so issues stay open after a merge into `develop`.
7. For a release, follow [Releases](#releases).

## Issues

Use the templates in `.github/ISSUE_TEMPLATE/`. A good issue is small enough for one agent session or a few: one PR, roughly under 400 changed lines excluding generated files. It contains:

- Problem / user value, scope (and non-scope), dependencies.
- Technical notes and design references.
- **Acceptance criteria** (checkboxes).
- Testing requirements and documentation requirements.
- Milestone and labels.

Avoid epics disguised as issues ("Build the travel planner"). Split them.

### Labels

- `type:feature`, `type:bug`, `type:spike`, `type:docs`, `type:chore`
- `area:map`, `area:budget`, `area:itinerary`, `area:ai`, `area:auth`, `area:i18n`, `area:design-system`, `area:infra`, `area:docs`, `area:db`, `area:trips`, `area:app-shell`, `area:preferences`, `area:mobile`
- `accessibility`
- `priority:p0` to `priority:p2`
- `status:blocked`, `needs:decision`
- `agent-ready` (fully specified, safe for an agent to pick up)

## Commits

Use [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): summary`.
- Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `perf`, `ci`, `build`.
- Scopes follow areas (`map`, `budget`, `i18n`, …).
- Breaking changes use `!` or a `BREAKING CHANGE:` footer.

## Pull requests

- Title in Conventional Commit form.
- The body follows the template: summary, linked issue (`Closes #n`), screenshots for UI (desktop + mobile, light + dark when relevant), tests, docs updated, and the **handoff** section.
- Keep PRs reviewable. Split them when they grow.

## Required checks

Workflow: [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml). It runs on every PR into `develop`/`main`, on pushes to those branches, and on demand.

| Check | Job | Status |
|---|---|---|
| Prettier format, then lint, typecheck, unit tests and build for all workspaces (Turborepo, cached) | `Lint · typecheck · test · build` | Active |
| i18n catalog consistency (keys, ICU syntax, placeholders) | same job: `@globetrot/i18n` `lint` runs `check-messages`, and its tests and `tsc` also catch missing keys | Active |
| Integration tests (`*.int.test.ts`) against a real PostgreSQL + PostGIS (each test in a throwaway database) and a real SMTP catcher | `Integration (Postgres)` | Active (service containers `postgis/postgis:17-3.7` and `axllent/mailpit:v1.33.0`) |
| Migration consistency (`drizzle-kit check`) | same job as lint: `@globetrot/db` `lint` | Active |
| E2E (Playwright) | `E2E (Playwright)` | Active: the real journey against the real API, PostgreSQL and Mailpit: sign up, confirm by mail, settings, trip, theme, keyboard, axe; then the non-map path, the trip workspace and the budget with axe in both themes; two widths, two languages (`apps/web/e2e/journey.mjs`, `apps/web/e2e/workspace.mjs`). Its API runs with `WIKIPEDIA_PLACES=off`, so the job calls nothing outside the runner |
| Accessibility (axe) | `Accessibility (axe)` | Active for Storybook stories in both themes and locales (with keyboard checks for select, range, segmented control, checkbox, switch, modal and toast), and for the built web app in a real browser against a stand-in API (`apps/web/scripts/check-auth-pages.mjs`: every account-screen state, the shell, the trip screens and the landing; keyboard paths, redirects, axe in both themes and languages; WCAG 2.2's target size on `/app/board` and the landing's demo map at 390px, against a blank stand-in map style, #206). Screen-reader and complete interaction reviews remain manual |
| Documentation (`pnpm docs:check`) | `Lint · typecheck · test · build` | Active: relative links and anchors, backticked repository paths, every doc reachable from the index and routed by the context map, every ADR in the ADR index, every `.env.example` variable and API setting in the configuration reference, every API operation, table, migration and catalog namespace in its owning doc, the current-state date |

- **Do not merge a PR with a failing or missing check:** all four jobs are active. No branch protection or ruleset is set on GitHub, so nothing blocks the merge button: this is enforced by convention (ADR-0009).
- A newer push to the same PR cancels the older run.
- Run the same checks locally before pushing: `pnpm format:check && pnpm turbo run lint typecheck test build && pnpm docs:check`, `pnpm test:int` when the database or email is involved, `pnpm verify:web` for screens, and the end-to-end journey ([local development](local-development.md#the-fast-loop)) when it is affected.

## Releases

Production on Railway deploys from `main`, so a release puts `develop` in front of people. Versions are `vX.Y.Z`; a hotfix is a patch release. Since v0.4.0 a release goes like this:

1. **Release PR.** Open a PR from `develop` into `main` titled `release: vX.Y.Z`. Its body is the release notes: what is in it (by PR), what was verified, what was not, and what to do after merging (migrations, new settings).
2. **Merge it with a merge commit** (`gh pr merge <n> --merge`, not a squash) once every CI job is green **and the owner said yes**.
3. **Publish the GitHub release** `vX.Y.Z`, tagged at that merge commit, with the same notes: `gh release create vX.Y.Z --target <merge commit> --title vX.Y.Z --notes-file <notes>`.
4. **Back-merge.** Open a PR from `main` into `develop` (`chore: back-merge main (vX.Y.Z) into develop`) and merge it with a merge commit, so `develop` contains the release commit.
5. **Record the release.** A `docs: record release vX.Y.Z` PR into `develop` audits the docs against the repository and updates them, so everything is current after every release (the owner's rule since 2026-11-30; the list is the release row of the playbook's [Which docs to update](../agents/playbook.md#which-docs-to-update)).

## Hotfixes

Branch `hotfix/<slug>` from `main` and open a PR into `main`; it merges only on the owner's yes, since it deploys. Tag a patch release at the merged commit, then immediately open a PR merging `main` back into `develop` (a merge commit, as for a release). Document what happened in the PR.

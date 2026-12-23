# 0009. GitFlow-lite with convention-based protection

- Status: Accepted
- Date: 2026-11-07

## Context
Multiple agents work in parallel and need small, reviewable changes. The repository is private on GitHub Free, where branch protection rules and rulesets are **not enforced**.

## Decision
- Branches: `main` (release-ready), `develop` (integration), `feature/*`, `fix/*`, `docs/*`, `chore/*`, `spike/*`, `hotfix/*`.
- PRs go into `develop`. Release PRs go `develop → main`, tagged with SemVer.
- Commits follow Conventional Commits.
- **Protection is by convention plus CI:** `AGENTS.md` forbids direct pushes, `.claude/settings.json` denies pushes to `main`/`develop`, and CI runs and reports checks on every PR.
- Details live in [`../../engineering/git-workflow.md`](../../engineering/git-workflow.md).

## Consequences
Mistakes are possible, so humans and agents must follow the convention. If the plan is upgraded or the repository becomes public, enable rulesets that mirror these rules.

## Later changes
- 2026-11-26 (#152): the repository is public, so GitHub would now enforce rulesets. None is configured yet (checked 2026-11-30: no rulesets, `main` and `develop` unprotected), so protection is still by convention plus CI until the owner enables them.
- Releases follow the rule: `develop → main` release PRs and production hotfixes are tagged (`v0.1.0` to `v0.7.8`; `v0.3.2`, `v0.3.3` and `v0.7.8` are the hotfixes #200, #216 and #328). A hotfix goes to `main` from `hotfix/*` and `main` is merged back into `develop` (#208, #219).
- 2026-12-12. #331 and #338 shipped as v0.7.9 and v0.7.10. The v0.8.0 release (#337) includes the landing integration (#340) and the signed-in web changes (#341).
- 2026-12-16. v0.9.0 (#346) shipped #344, #345 and #333.
- 2026-12-21. v0.10.0 (#350) shipped #349, the "Pista" logo.
- 2026-12-21. v0.11.0 (#354) shipped #353, the halftone share card and link previews in Portuguese.
- 2026-12-21. v0.12.0 (#358) shipped #357, the short link `/viajar`.
- 2026-12-22. v0.13.0 (#364) shipped #361: what the rebuilt Android app needs from the site and the API, and plan changes through the Stripe portal.
- 2026-12-23. v0.14.0 (#369) shipped #362: "Where can I go?", the public map of what someone's savings reach.

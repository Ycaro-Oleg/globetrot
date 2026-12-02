@AGENTS.md

# Claude Code notes

`AGENTS.md` (imported above) holds the canonical instructions. This file only adds Claude-specific notes and must never contradict it.

- **Reply to the product owner in Brazilian Portuguese.** Write repository artifacts (docs, code, commits, issues, PRs) in English.
- **Keep context small.** Start from `docs/agents/current-state.md` and `docs/agents/context-map.md`, and read only the docs your task needs. Prefer targeted reads (search, then read the relevant section) over whole files.
- **No plan write-ups** (AGENTS.md section 3b): decide, build, show. Ask first only for what section 9 lists, such as a business rule, pricing, the stack, an ADR decision or anything that deploys.
- **GitHub:** use `gh` for issues, PRs, CI runs and releases. Open PRs against `develop`; only releases and hotfixes target `main`. Every PR merges only on the owner's explicit yes, in chat (AGENTS.md section 5). Don't change repository settings.
- **Handoff:** before ending a session with unfinished work, write the handoff described in `docs/agents/handoff.md` on the issue or PR.
- **Restricted:** `.claude/settings.json` denies reading env files and keys (`*.pem`, `*.key`), pushing to `main` or `develop`, and force pushes. Don't work around it.

# 0007. Provider-agnostic AI with structured, approvable proposals

- Status: Accepted; the provider (Claude) and library (Vercel AI SDK) are superseded by [ADR-0016](0016-pip-on-deepseek.md)
- Date: 2026-11-07

## Context
Pip must help without taking control, must not invent facts, must control costs, and must not lock us into a single provider.

## Decision
- An `AiPort` is implemented with the **Vercel AI SDK** (provider-agnostic). Claude models are the default.
- The model only produces a **structured change list**, validated with Zod. The prototype schema (`keepStop`, `addStop`, `addPlace`, `addPlaceNew`, `addExp`, `reorder`, `setMonthly`, `trim`) is the starting point.
- Each change list is stored as an `AIProposal`. The user previews it, toggles items and applies it. Applying runs ordinary application commands and records undo data.
- The model gets read-only context tools (current trip, places DB, typical cost ranges). It never writes directly.
- Usage (tokens and cost) is recorded per user in `AIUsage`. Limits come from entitlements, and rate limiting is enforced in the API.
- Prices are labelled as estimates. Visa and entry rules link to official sources.

## Consequences
The same proposal mechanism serves MCP confirmations later. Prompt and schema changes need tests (golden examples).

## Later changes
- #102 ([ADR-0016](0016-pip-on-deepseek.md)): the port is `AiPort.completeJson`, with a DeepSeek adapter over `fetch` (no Vercel AI SDK); Claude Haiku is a backup adapter that stays off ([ADR-0022](0022-backup-ai-provider.md)). The change kinds are ADR-0016's, not the prototype's.
- The model gets no tools: the prompt carries the trip's plan (stops, places, checklist labels, cost totals, savings), and the server validates the answer.
- `ai_usage` records the provider, the model and the input and output tokens of each request, not a cost. Limits are Pip credits and a daily cap of 40 ([ADR-0019](0019-plans-trial-and-pip-credits.md), #109).

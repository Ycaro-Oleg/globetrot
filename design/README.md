# Design references

These are design inputs and brand assets. **They are not production code.** Don't edit files under `reference/`: they are frozen. Record refinements in [`docs/design/`](../docs/design/).

| Folder | What | Status |
|---|---|---|
| [`reference/claude-design-v1/`](reference/claude-design-v1/) | High-fidelity HTML/CSS/JS prototype of the app and the landing, plus the handoff spec (`README.md`) | Frozen. Reviewed in [`docs/design/design-audit.md`](../docs/design/design-audit.md). Superseded as the visual direction by the design handoff v2, which lives outside the repository and is built as described in [`docs/design/design-system.md`](../docs/design/design-system.md) |
| [`brand/logo/`](brand/logo/) | The Globetrot logo "Pista": lockups, mark, wordmark, app icon, five alternatives and the script that draws them ([README](brand/logo/README.md)) | Current (the owner chose it on 2026-12-21) |
| [`prototypes/`](prototypes/) | Screen studies for the trip list, language and region, and multi-currency expense ([`missing-screens.md`](../docs/design/missing-screens.md)) | Approved and closed with #7 (2026-11-13); handoff v2 supersedes their visuals |

## Viewing the prototype

The prototype loads d3, TopoJSON and Natural Earth from CDNs, so serve it over HTTP instead of opening it as `file://`:

```bash
cd design/reference/claude-design-v1 && python3 -m http.server 8765
```

Then open `http://localhost:8765/Globetrot%20-%20App.html` and click "Open the Japan demo board", or open `Globetrot%20-%20Landing.html`.

The engine folder is called `atlas/` because the prototype also supported an alternate brand skin. Globetrot is the chosen brand, and only it will be implemented.

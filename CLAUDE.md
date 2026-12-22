## Fork (vhespanha/redwoodjs-sdk)

Tickets, toolchain (`nix develop`), the local CI gate, and contributing upstream: read `.fork/README.md` before any work. Its gate replaces the CI command below.

## Agent skills

### Issue tracker

GitHub issues on the fork `vhespanha/redwoodjs-sdk`; upstream only via `.fork/README.md`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context. See `docs/agents/domain.md`.

## CI

Before reporting any work as done, run agent-ci to validate changes locally:

```bash
AI_AGENT=1 npx @redwoodjs/agent-ci run --all
```

If it fails, fix the issue and re-run. Do not report work as done until it passes.

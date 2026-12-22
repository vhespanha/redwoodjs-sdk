# Fork workflow (vhespanha/redwoodjs-sdk)

This checkout is a fork of `redwoodjs/sdk`. Agents work **tickets** here; work reaches upstream only after Vinicius labels it `approved`. Your job ends at **awaiting-approval**, or, when told to promote, at **upstreamed**.

## Layout

- Remotes: `origin` = the fork. `upstream` = `redwoodjs/sdk`, fetch-only (push URL is `DISABLED`). Upstream PRs are opened from fork branches with `gh pr create -R redwoodjs/sdk --head vhespanha:<branch>`.
- `upstream-main`: exact mirror of upstream `main`.
- `main`: upstream plus **fork tooling**: `flake.nix`, `flake.lock`, `.fork/`, `docs/agents/`, `GLOSSARY.md`, `docs/adr/`, and the Fork and Agent skills sections of `CLAUDE.md`. Fork tooling stays on the fork; an upstream PR contains only the ticket's own change.
- Tickets: GitHub issues on the fork (`gh` defaults to the fork). Each carries a **lane** label and links its finding in `.fork/findings.md`, the primary source. Read that section in full before starting.

| Lane | Deliverable for approval |
|---|---|
| `lane:pr` | a fork PR |
| `lane:issue+pr` | a fork PR, plus an upstream issue draft as a PR comment |
| `lane:issue` | an upstream issue draft as a ticket comment |

Labels: `ready-for-agent` → `in-progress` → `awaiting-approval` → `approved` (Vinicius only) → `upstreamed`. `ready-for-human` = stopped, needs Vinicius; say why in a comment.

## Toolchain

Run everything through the flake: `nix develop -c <cmd>` from the worktree root (worktrees branch from `main`, so they carry `flake.nix`). It provides node 24, pnpm (self-switches to `packageManager`), Chromium as `CHROME_PATH`, gh, podman.

- E2E, dev only, serialised across parallel agents:
  `RWSDK_SKIP_DEPLOY=1 nix develop -c flock /tmp/rwsdk-e2e.lock pnpm test:e2e -- playground/<name>/__tests__/e2e.test.mts`
  Deploy tests would deploy to Vinicius's Cloudflare account: keep `RWSDK_SKIP_DEPLOY=1`. Upstream CI runs the deploy half.
- **Gate** (the local stand-in for CI): `pnpm check` at the root, `pnpm test` in `sdk/`, every e2e test in the playgrounds the change touches, and for docs changes `pnpm build` in `docs/`. The `agent-ci` command in CLAUDE.md's CI section is stale: the package was renamed to `run-local-ci` and is not yet cleared for use here. Use the gate until this line changes.

## Working a ticket

One agent, one ticket. Each step ends on its **done when**.

1. **Claim.** `gh issue edit <n> --remove-label ready-for-agent --add-label in-progress`. Read the ticket and its finding.
   Done when: you can state the ticket's "Done when" list in your own words.
2. **Check it is still live.** Findings were checked against `rwsdk` 1.7.8. Search upstream (`gh search issues --repo redwoodjs/sdk <keywords>`, `gh search prs --repo redwoodjs/sdk <keywords>`, open and closed) and read the relevant code on `upstream/main`.
   Done when: no upstream issue/PR covers it and the code still behaves as the finding says. Otherwise comment the links or evidence on the ticket, label `ready-for-human`, stop.
3. **Worktree.**
   `git fetch origin upstream && git worktree add ../rwsdk-wt/<n>-<slug> -b t/<n>-<slug> origin/main`, then in it `nix develop -c pnpm install --frozen-lockfile`.
4. **Build.** For `lane:pr` and `lane:issue+pr`, drive `/tdd`: first a test that goes **red** on the finding, then the fix, then green. SDK core changes need e2e coverage in a `playground/` project (CONTRIBUTING.md); unit tests alone are fine only where the change is pure logic. Docs changes: verify every claim against source before writing it. For `lane:issue`, build a minimal repro from `starter/` or a playground on current `upstream/main` and capture its output.
   Done when: the red test is green, or the repro shows the bug, and the gate passes. Keep the command output for the PR body.
5. **Review.** Run `/code-review` against `origin/main` and fix what it finds. Upstream code style: `sdk/` conventions, `docs/architecture/` if you change runtime behaviour.
6. **Commit.** Conventional commits in upstream's style (`fix(runtime): …`, `feat(client): …`, `docs: …`).
   Done when: `git diff --stat origin/main...HEAD` lists only files of this ticket.
7. **Hand over for approval.**
   - PR lanes: `git push -u origin t/<n>-<slug>`, then `gh pr create -R vhespanha/redwoodjs-sdk --base main --head t/<n>-<slug>` with the title it will carry upstream and a body written with `/pr`, plus a `## Verification` list of the exact commands run (CONTRIBUTING.md asks for it). The body goes upstream verbatim: write it for RedwoodSDK maintainers, self-contained, with no fork or raingear references. Put `Fork ticket: #<n>` as the body's last line; promotion strips it.
   - `lane:issue+pr`: also comment the upstream issue draft on the PR. `lane:issue`: comment it on the ticket. Start the comment with `<!-- upstream-issue-draft -->`, then `# <title>`, then: what happens, minimal repro, expected vs actual, `rwsdk` version/commit, suggested fix.
   - Label the ticket (and PR) `awaiting-approval`, remove `in-progress`.
   Done when: the ticket shows `awaiting-approval` and links its PR or draft.

Review comments from Vinicius on a fork PR: address them on the same branch, re-run the gate, reply with what changed.

## Promoting approved work upstream

Only when asked to promote. Upstream receives only items labelled `approved` and not yet `upstreamed`; take each in turn:

1. Re-run step 2's duplicate search. A new duplicate → comment, `ready-for-human`, next item.
2. Issue drafts: `gh issue create -R redwoodjs/sdk` with the approved draft's title and body, unchanged apart from the marker line.
3. PRs: re-base the ticket commits onto upstream, leaving fork tooling behind:
   `git fetch upstream && git switch -c <slug> t/<n>-<slug> && git rebase --onto upstream/main origin/main <slug>`
   Done when: `git diff --stat upstream/main...<slug>` matches the fork PR's file list and the gate passes on `<slug>`.
   Then `git push -u origin <slug>` and `gh pr create -R redwoodjs/sdk --base main --head vhespanha:<slug>` with the fork PR's title and body, minus the `Fork ticket` line, plus `Closes #<upstream issue>` when step 2 filed one.
4. Comment the upstream links on the ticket and fork PR, label both `upstreamed`, close the fork PR unmerged. Fork `main` takes tooling only.

## Syncing `main` with upstream

`git fetch upstream && git push origin upstream/main:upstream-main && git switch main && git merge upstream/main && git push origin main`. Merge; keep `main`'s history stable, because promotion's `rebase --onto origin/main` relies on it.

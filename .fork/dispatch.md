# Dispatch sheet (for Vinicius)

Ticket numbers are the fork's GitHub issues. Run each agent from `~/projects/redwoodjs-sdk` on `main`; each one makes its own worktree.

## Work a ticket

```
claude "Read .fork/README.md, then work fork ticket #<n> following it, through to awaiting-approval."
```

Ready now (no blockers): B1, B2, B3, F1, F2, F3, S1, S2, D1, D2, D3, D4.
Blocked: F4 waits for F1; D5 waits for B2 and D1 (it links their outcome).
B1, F2 and F3 all touch the client runtime (`client.ts`): expect a rebase on whichever lands second upstream.

## Review

For each `awaiting-approval` item: read the fork PR's diff and body (or the ticket's `upstream-issue-draft` comment).
- Good → add the `approved` label.
- Not yet → leave review comments, then: `claude "Read .fork/README.md, then address the review comments on fork PR #<n>."`

## Promote

```
claude "Read .fork/README.md, then promote every approved item upstream."
```

## Upstream review feedback, later

```
claude "Read .fork/README.md. Upstream PR redwoodjs/sdk#<n> has review comments: draft the changes on its branch, run the gate, and show me the diff before pushing."
```

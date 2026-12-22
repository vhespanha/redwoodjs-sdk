# Dispatch sheet (for Vinicius)

Ticket numbers are the fork's GitHub issues. Run each agent from `~/projects/redwoodjs-sdk` on `main`; each one makes its own worktree.

## Work a ticket

```
claude "Read .fork/README.md, then work fork ticket #<n> following it, through to awaiting-approval."
```

Ready now (label `ready-for-agent`): #1 B1, #2 B2, #3 B3, #4 F1, #5 F2, #6 F3, #8 S1, #9 S2, #10 D1, #11 D2, #12 D3, #13 D4.
Blocked (native GitHub blocking links): #7 F4 waits for #4 F1; #14 D5 waits for #2 B2 and #10 D1. When the blockers are approved, add `ready-for-agent` to them.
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

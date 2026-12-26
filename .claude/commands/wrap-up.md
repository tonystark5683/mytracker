---
description: End a work session: check tests, update every doc, propose a commit
---

Wrap up this session:

1. Run the tests and lint if the project has them. Report results exactly, failures included.
2. For each file changed this session (`git status`, `git diff`), find the feature or screen doc that owns it and update its Files, Tests, Regression checklist and History.
3. Update `.claude/progress/progress.md`: Now, Done (dated), Next, Open questions, Blockers.
4. Update the current `.claude/dev-cycles/cycle-NN-*.md`: log, test results, docs-updated checklist.
5. Add any new decision to `.claude/planning/decisions.md` and any bug to `.claude/bugs/bug-log.md`.
6. Check nothing secret is staged: no `.env`, keys, or connection strings.
7. Show the owner a summary and a proposed commit message. Commit or push only if the owner says so.

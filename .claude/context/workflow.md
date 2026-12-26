# How we work: the development cycle

Every piece of work goes through these steps. Each step leaves a written trace, so the next session knows what happened.

| Step | What happens | Written in |
|---|---|---|
| 1. Ask | Clarify what the owner wants. Offer options with a recommendation | Answers go to `planning/decisions.md` |
| 2. Research | Look things up; don't guess. Cite sources | `research/NN-topic.md` |
| 3. Plan | Feature doc: behaviour, design, files, tests, risks | `features/<name>.md`, status "Planned" |
| 4. Approve | The owner reads the plan and says yes | Status "Approved" + date |
| 5. Build | Small steps on a `feature/` branch. Write the failing test first for protocol code | Tasks ticked in `dev-cycles/cycle-NN.md` |
| 6. Verify | Unit tests, regression checklist, then real iPhone and band | Results in the dev cycle file |
| 7. Review | Run `/code-review` and `/security-review` before merging | Findings and fixes in the dev cycle file |
| 8. Wrap up | Update progress, feature and screen docs; log bugs; commit | `/wrap-up` command does the checklist |

## Slash commands (in `.claude/commands/`)

- `/start-feature <name>`: sets up the feature doc and dev cycle from templates and asks the planning questions.
- `/log-bug <symptom>`: adds an entry to the bug log and starts finding the cause.
- `/wrap-up`: ends a session: checks tests, updates docs and progress, proposes a commit message.

## Git

- `main` always builds. Work on `feature/...` or `fix/...` branches.
- Claude commits or pushes only when the owner asks.
- Commit messages: `area: what changed` (for example `ble: add SAP frame decoder`).

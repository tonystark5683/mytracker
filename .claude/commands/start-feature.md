---
description: Plan a new feature or change from the templates, and ask the owner before building
argument-hint: <feature name or change>
---

Start work on: $ARGUMENTS

1. Read `.claude/context/golden-rules.md`, `.claude/progress/progress.md`, and any existing doc in `.claude/features/` or `.claude/screens/` related to "$ARGUMENTS".
2. If a feature doc exists, read its Files and Regression checklist. If not, copy `.claude/features/_TEMPLATE.md` to `.claude/features/<kebab-name>.md`.
3. Copy `.claude/dev-cycles/_TEMPLATE.md` to the next `cycle-NN-<name>.md`.
4. Fill in the plan: what it does, how it works, files, tests, regression checks, risks. Look up anything you're not sure of; don't guess.
5. Ask the owner the questions you need answered, with 2–4 options each and your recommendation marked. Stop and wait for answers.
6. Write the answers into the plan and `.claude/planning/decisions.md`, set status to "Approved (date)", and only then start building.

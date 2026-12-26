# Map of `.claude/`

Everything Claude Code needs to understand this project lives here, so a new session can pick up without breaking finished work. Each file has one job.

| Folder | What goes in it | When to update |
|---|---|---|
| [context/](context/) | How the project is set up, the golden rules, the tech stack, the dev workflow, and the skills, hooks and commands we use | When the setup or the way we work changes |
| [research/](research/) | One file per research topic, with sources | When we research something new. Never delete; mark outdated parts |
| [planning/](planning/) | Requirements, roadmap, and the decision log | When a requirement or decision changes, with the date |
| [progress/](progress/) | The single source of "where are we now" | At the end of every work session |
| [dev-cycles/](dev-cycles/) | One file per development cycle: goal, plan, tasks, test results | At the start and end of each cycle |
| [features/](features/) | One file per feature: what it does, how it works, files, tests, regression checks | Whenever that feature's code changes |
| [screens/](screens/) | One file per screen: layout, states, animations, data used | Whenever that screen changes |
| [bugs/](bugs/) | Bug log: symptom, cause, fix, the test that guards it | Every bug, when found and when fixed |
| [guides/](guides/) | Step-by-step guides for the owner (install on iPhone) | When a manual process changes |
| [commands/](commands/) | Our slash commands: `/start-feature`, `/log-bug`, `/wrap-up` | When the workflow changes |
| [hooks/](hooks/) | Scripts that `settings.json` runs automatically | With care, after testing them |
| [skills/](skills/) | Installed project skills (`ui-ux-pro-max`) | Via the skills installer only |

Templates start with `_TEMPLATE.md`. Copy them; don't edit them for one feature.

## Reading order for a new session

1. [context/golden-rules.md](context/golden-rules.md)
2. [progress/progress.md](progress/progress.md)
3. [context/project-overview.md](context/project-overview.md)
4. The feature and screen docs for the task at hand

# Skills, plugins, hooks and references

Full research with sources: [../research/04-claude-code-skills.md](../research/04-claude-code-skills.md).

## Installed

| Name | Where | Use it for |
|---|---|---|
| ui-ux-pro-max | `.claude/skills/ui-ux-pro-max` (installed 2026-12-26 with the owner's command) | Design rules, palettes, React Native UI guidance, pre-delivery checklist |
| react-native-design | `.claude/skills/react-native-design` (wshobson/agents, installed 2026-12-26) | React Native styling, navigation, Reanimated animation patterns |
| **midnight-pop** | `.claude/skills/midnight-pop` (written by us, 2026-12-26) | **Our design system.** Surfaces, tokens for dark and light, chart colours, React Native recipes, checklist. Use for every screen |
| awesome-react-native-skills | Cloned to `~/.claude/skills/awesome-react-native-skills`; 8 linked as `~/.claude/skills/<name>` (global) | react-native-core, react-native-expo, react-native-native-modules, react-native-performance, react-native-testing, react-native-e2e-testing, react-native-security, github-actions |

`skills-lock.json` at the repo root pins its version.

## Plugins (installed 2026-12-26, project scope, in `.claude/settings.json`)

| Name | Use it for |
|---|---|
| superpowers | Brainstorm, write plans, TDD, systematic debugging, code review. Telemetry off via `SUPERPOWERS_DISABLE_TELEMETRY=1` |
| expo | Expo Router, animation, native modules, dev client, upgrades. EAS cloud skills cost money; we build on GitHub Actions |
| unslop | Design critique of screens and screenshots |

Plugins load in a new session. Manage them with `/plugin`.

## Built into Claude Code (no install)

- `/code-review`: finds bugs in the current changes. Run before merging.
- `/security-review`: checks changes for security problems.
- `/simplify`: cleans up changed code.
- `dataviz` skill: chart colours and layout; it validated our chart palette.
- `run` skill: launches the app to see a change working.

## Hooks (in `.claude/settings.json`)

| Hook | When | What it does |
|---|---|---|
| `hooks/guard-secrets.js` | Before any `git commit` or `git push` Claude runs | Blocks the command if staged files include `.env`, keys or certificates, or a MongoDB URI with a password |
| `hooks/session-context.js` | When a session starts | Shows the "Now" section of progress.md, so work starts from the right place |

Review or turn them off with `/hooks`.

## Reference projects (protocol and app ideas)

- [yuriyurin/Fit3-App](https://github.com/yuriyurin/Fit3-App): Android, GPL-3.0. Source of most protocol work.
- [GokulArumugam/Fit3Bridge](https://github.com/GokulArumugam/Fit3Bridge): iPhone (Swift), GPL-3.0. Verified on a real band for connection, notifications and calls.
- [firuva/FitBridge](https://github.com/firuva/FitBridge): Android, proprietary. Best documented health data protocol.
- [allanarthur/smartwatch_fit3](https://github.com/allanarthur/smartwatch_fit3): iPhone + Python tools, GPL-3.0. Not yet tested on a real band by its author.
- [Gadgetbridge issue #5035](https://codeberg.org/Freeyourgadget/Gadgetbridge/issues/5035): Fit3 support work in Gadgetbridge.

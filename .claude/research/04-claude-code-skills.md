# Research 04: Claude Code skills and plugins for this project

Researched 2026-12-26. Star counts as shown on GitHub that day.

## Recommended

| Skill / plugin | What it covers | Stars | Licence | Notes |
|---|---|---|---|---|
| **ui-ux-pro-max** (installed) | Design system generator: styles, palettes, fonts, UX rules, a React Native stack entry, pre-delivery checklist | 172k | MIT | Python scripts, no network calls when searching. Owner asked for it |
| **superpowers** (obra) | Whole dev cycle: brainstorming, writing plans, executing plans, TDD, systematic debugging, verification before completion, code review, git worktrees | 344k | MIT | Has a session-start hook. Its brainstorm "visual companion" loads a logo from its website; turn off with env `SUPERPOWERS_DISABLE_TELEMETRY=1`. Long runs use many tokens |
| **expo** (official, expo/skills) | expo-router, expo-animation (Reanimated, gestures, haptics), expo-native-ui, expo-design-system, expo-module (for our Swift Bluetooth module), expo-dev-client, expo-upgrade; paid EAS skills too | 4.5k | MIT | Bundles the Expo MCP server. EAS cloud skills cost money; we build with GitHub Actions instead |
| **unslop** (heydamir) | Audits and redesigns screens that look AI-generated: spacing, colour, icons, copy, type, motion | 33.9k | CC BY 4.0 | Owner asked for it. Built for web stacks, not React Native: use it on the design HTML and screenshots. Image generation needs paid API keys; we won't use that part |

## Also worth knowing

- **Software Mansion React Native best practices** (makers of Reanimated): animations, gestures, SVG. Good second opinion for animation work.
- **Vercel react-native-skills** (vercel-labs/agent-skills): React Native performance rules.
- **anthropics/skills**: `skill-creator` and `template` to write our own project skills later. The rest is document and web tooling we don't need.

## Built into Claude Code already

`/code-review`, `/security-review`, `/simplify`, the `dataviz` skill (used to validate our chart colours), the `run` skill (launch and check the app).

## Overlap and what to pick

- **Design:** ui-ux-pro-max is the main one. Use unslop for critique only. The expo design skills cover native styling.
- **Process (plan, TDD, debug, review):** superpowers is the only full one.
- **Expo specifics:** expo plugin.

## Install commands (need owner approval)

Run inside Claude Code:

```
/plugin install superpowers@claude-plugins-official
/plugin install expo@claude-plugins-official
```

Or from a terminal in the project:

```
claude plugin install unslop --marketplace heydamir/unslop --scope project
```

Plugins load in the next session.

## Sources

- [heydamir/unslop](https://github.com/heydamir/unslop)
- [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)
- [obra/superpowers](https://github.com/obra/superpowers)
- [expo/skills](https://github.com/expo/skills)
- [anthropics/skills](https://github.com/anthropics/skills)
- [Software Mansion skills](https://claudepluginhub.com/skills/software-mansion-labs-skills/react-native-best-practices)
- [Vercel react native skills](https://skills.sh/callstackincubator/agent-skills/vercel-react-native-skills)

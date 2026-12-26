---
name: midnight-pop
description: MyTracker's chosen design system, "Midnight Pop": a sleek dark app (light mode in Soft Pop colours) built from three surfaces: calm cards, violet-to-coral gradient hero cards, and neobrutalist "punch" tiles with thick ink borders and hard shadows. Use when designing, building or reviewing any MyTracker screen, component, chart or animation, in the HTML preview or in React Native.
---

# Midnight Pop: MyTracker's design system

Approved by the owner on 2026-12-26 (decision D-016). Reference preview: `design/e-midnight-pop.html` (add `#light` to the URL for light mode).

## Three surfaces

| Surface | Look | Use it for | Limit |
|---|---|---|---|
| **Calm card** | Dark `#1a1b21` (light: white), 1 pt border, radius 24 | Charts, lists, settings, pairing steps | Default for everything |
| **Pop hero** | Gradient `#5b3df5 → #9b3fd8 → #e0446a` at 135°, white text, radius 28, soft circle highlight top-right | The one headline per screen: rings, sleep summary (night variant `#151236 → #3b2bb5`), band, call card, workout | **One per screen** (a small second one, such as a workout row, is OK) |
| **Punch tile** | Cream `#f3efe6`, ink `#111` text, 2.5 pt ink border, radius 18, hard 5 pt shadow (lime `#c8f03c` in dark, ink in light) | Places where you act or celebrate: Today tiles, Steps chart, Alerts list and test button | Only on Today, Steps, Alerts |

Never mix inside one element: no gradient inside a punch tile, no brutal border on a gradient card.

## Which screen uses what

| Screen | Pop hero | Punch | Calm |
|---|---|---|---|
| Pairing | Gradient glow behind the band | — | Steps list; lime (light: violet) button |
| Today | Rings card | 4 metric tiles (Calories tile inverted: ink with cream border) | — |
| Heart rate | — | — | Chart card, zones card |
| Sleep | Night-gradient summary | — | Stages timeline, totals |
| Steps | Workout row | Week chart card | Distance, floors |
| Alerts | Incoming call card | Toggle list, test buzz button | — |
| Band | Band on gradient | — | Settings list |

## Tokens

| Token | Dark (Midnight) | Light (Soft Pop) |
|---|---|---|
| App background | `#0f1014` | `#f4f4f7` |
| Card | `#1a1b21` | `#ffffff` |
| Card 2 (tracks, segmented bg) | `#24252d` | `#ececf3` |
| Text | `#f3f1ec` | `#0e0e12` |
| Secondary text | `#a3a5b1` | `#62636e` |
| Divider | `#2a2b33` | `#ececf1` |
| Accent (toggles on, buttons, active tab) | lime `#c8f03c`, ink text | violet `#5b3df5`, white text |
| Punch shadow | lime `#c8f03c` | ink `#111111` |
| Tab bar | `#17181d` translucent, active pill lime | `#0e0e12`, active pill white |

The app follows the iPhone's dark or light setting.

Type: **Geist** (400–800) everywhere. Big numbers 30–44 pt, weight 800, letter spacing −4.5%, tabular figures. Titles 25 pt, weight 800, −3.5%.

## Chart colours (validated with the dataviz checker)

Rows in this order: Awake, REM, Light, Deep. Zones: Rest, Light, Hard.

- Dark, on `#17181d`: sleep `#d28e05, #00a888, #e76624, #338ced`; zones `#338ced, #00a888, #e76624`. All checks pass.
- Light, on white: sleep `#f2a600, #00b894, #f47230, #257de0`; zones `#257de0, #00b894, #f47230`. Passes; yellow is under 3:1 contrast, so **every stage and zone must have a text label**.
- Heart line: lime `#c8f03c` (dark), coral `#e0446a` (light), with a 12% fill.
- Step bars: white with ink border; goal days filled with the accent **and** a tick mark above.

## Signature details

- One sticker per screen at most (lime, ink border, small hard shadow, rotated ±5–7°), e.g. "5-day streak". Decorative: hidden from VoiceOver.
- Punch tiles press into their shadow; gradient and calm cards scale to 0.97.
- Floating tab bar 16 pt above the bottom edge.

## React Native recipes

- Gradient hero: `expo-linear-gradient` with the three stops; highlight circle = absolutely positioned `View` with 11% white.
- Punch tile on iOS: `borderWidth: 2.5, borderColor: '#111', shadowColor: shadow, shadowOffset: {width: 5, height: 5}, shadowOpacity: 1, shadowRadius: 0`. Android: a shadow-coloured `View` behind, offset 5 pt. Wrap in one `<PunchTile>` component.
- Press: Reanimated shared value drives `translateX/Y` 0→5 and shadow offset 5→0 with `withSpring({damping: 15, stiffness: 400})`, plus `expo-haptics` light impact.
- Theme: `useColorScheme()` picks the token set; keep tokens in one `theme.ts`.
- Fonts: `@expo-google-fonts/geist` loaded with `expo-font`.
- Shared components: `CalmCard`, `PopHero`, `PunchTile`, `PunchButton`, `Sticker`, `Ring`, `Toggle` (calm and punch variants), `TabBar`. Screens only compose these.

## Motion

- Gradient and calm cards rise in (soft spring, 60 ms stagger). Punch tiles pop (springier). Stickers slap on after 0.9 s.
- Rings and lines draw in over 1.3–1.6 s; bars grow from the baseline; sleep stages wipe left to right.
- Idle: heart icon beats; band floats; pairing rings ping.
- Everything stops under Reduce Motion (`useReducedMotion()`).

## Accessibility

- Text contrast at least 4.5:1: ink on cream, white on the gradient (use weight 600+ for small white text on the coral end), light text on dark cards.
- Touch targets at least 44 pt; body text at least 13 pt.
- Numbers never rely on colour alone.

## Checklist before showing a screen

1. Surfaces match the table above; one Pop hero; punch only on Today, Steps, Alerts.
2. Works in both dark and light.
3. Contrast, targets and labels pass.
4. Motion has a Reduce Motion fallback.
5. Matches `design/e-midnight-pop.html`.

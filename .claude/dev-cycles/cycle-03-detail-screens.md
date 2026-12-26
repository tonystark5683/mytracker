# Cycle 03: Heart, Sleep and Steps detail screens

Dates: planned from 2026-12-26
Branch: `feature/today-screen` (same branch as Cycle 2, merged together, D-053)
Status: **Done 2026-12-26 (sleep screen check on hold, D-054)**; approved 2026-12-26 (D-050 screens, D-051 own SVG charts, D-052 zones from 220 − age, D-053 Day + Week, same branch)

## Goal

Tapping a Today tile or ring opens a detail screen with a real chart of the data saved on the phone: heart rate through the day, last night's sleep stages, and steps per day for the week.

## Done when

- [ ] Heart rate: Day view = today's readings as a line chart (gridlines 60/100/140), resting (lowest) and max, latest bpm, time in zones (Rest / Light / Hard) with labels; press-and-drag shows the exact value and time. Week view = daily resting and max for the last 7 days. Zones from max HR = 220 − age (D-052).
- [ ] Sleep: bed and wake time, total asleep, score, stage timeline (Awake, REM, Light, Deep) with a time axis, stage totals with labels; "stages unavailable" falls back to the total.
- [ ] Steps: this week's daily bars with a labelled goal line (goal days filled + tick), week total, distance; tap a bar for that day.
- [ ] Charts follow the dataviz rules and the Midnight Pop chart colours (validated palettes), labels never colour-only, table/text alternative for VoiceOver, Reduce Motion stops the animations.
- [ ] Store queries for each screen are unit-tested on real SQL.
- [ ] Checked on the iPhone with real data; docs, learning.html updated.

Out of scope: heart-rate Month view, workouts and floors (the band's data types for them aren't documented yet), month view, background sync, editing goals.

## How it works

- Store: `heartDay(db, dayStart, dayEnd)` (readings, min, max, zone minutes), `sleepNight(db, dayStart, dayEnd)` (episode, stages, totals per stage), `stepsWeek(db, weekStart)` (7 daily totals + distance). Tested with `node:sqlite`.
- Charts: drawn with `react-native-svg` (already in the app, no build) + Reanimated for draw-in; press-and-drag with `react-native-gesture-handler` (already installed). Own components (D-051).
- Routes: `(home)/heart.tsx`, `sleep.tsx`, `steps.tsx` as stack pages like Settings; Today's tiles and rings become buttons.
- Surfaces per the design system: Heart = calm cards; Sleep = night-gradient summary + calm cards; Steps = punch week chart + calm cards.

## Plan (approved by owner on 2026-12-26)

| # | Task | Files | Test |
|---|---|---|---|
| 1 | Store queries for the three screens | `src/health/store.ts`, tests | Jest on real SQL |
| 2 | Chart components (line, stage timeline, bars) | `src/components/charts/*` | tsc, lint; dataviz palette check |
| 3 | Heart screen | `src/app/(home)/heart.tsx` | iPhone check vs the band's HR screen |
| 4 | Sleep screen | `src/app/(home)/sleep.tsx` | iPhone check vs the band's sleep screen |
| 5 | Steps screen | `src/app/(home)/steps.tsx` | iPhone check vs the band's step history |
| 6 | Today tiles/rings open the screens | `(tabs)/index.tsx` | tap-through on iPhone |
| 7 | Reviews, docs, learning.html, push, owner merges | | |

## Risks

- Heart-rate readings come every few minutes, not every second; the minute-by-minute blob (field 36) isn't decoded yet. The line shows the readings the band sends.
- History builds up from now on (the band was reset today), so the week chart starts mostly empty.
- Sleep stages are untested on this band until tonight's night.

## Log

- 2026-12-26: Owner chose Cycle 3 = detail screens. Plan drafted while waiting for tonight's sleep test.
- 2026-12-26: Task 1 done: `src/health/detail.ts` (heartDay with zone minutes, rangesByDay, stepsByDay, sleepNight) + `zones.ts` (220 − age), 8 new tests on real SQL (79 total).
- 2026-12-26: Tasks 2–6 built: chart components in `src/components/charts/` (HeartLine with press-and-drag readout and 30-min gap breaks, ZoneBar, StageTimeline with tap-for-length, WeekBars with labelled goal line + ticks on goal days), validated chart colours added to the theme, `ScreenHeader`, `Segmented`, `days.ts`; screens `heart.tsx` (Today/Week), `sleep.tsx` (‹ › nights, night-gradient hero, stages, totals, fallback when stages are incomplete), `steps.tsx` (punch week chart, totals); Today's Heart and Calories tiles and the ring labels open them. tsc, lint, 79 tests, iOS bundle pass. Waiting for the iPhone check (and tonight's sleep).
- 2026-12-26: iPhone screenshots: Heart (latest 87, resting 71, max 107, zones Rest 90 / Light 40 min, max HR 196 from the birth year) and Steps (735 this week, distance 0.6 km) show real data. Owner: "everything is good". Sleep screen check on hold (D-054). Pushed for merge.

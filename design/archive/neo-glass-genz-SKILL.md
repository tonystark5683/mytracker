---
name: neo-glass-genz
description: MyTracker's own visual style, "Neo-Glass": bold neobrutalism (thick ink borders, hard offset shadows, flat loud colours, chunky type, stickers) for daytime and action screens, mixed with glassmorphism (blurred translucent panels over an aurora) for night and overlay screens, on bento-grid layouts. Use when designing, building or reviewing any MyTracker screen, component, animation or chart, in the HTML design preview or in React Native.
---

# Neo-Glass: MyTracker's Gen Z style

> Status: this skill describes design **C**. If the owner picks A, B or D, rewrite it for that style before building screens.

Two moods, one system. **Brutal** is loud, flat and physical: things look like stickers and buttons you can press. **Glass** is calm and deep: night, overlays, things floating over light. Every screen picks one as its base; the other appears only as accents.

## When each mood is used

| Screen | Base | Accent from the other |
|---|---|---|
| Today, Heart rate, Steps, Alerts | Brutal | none, or one glass sheet |
| Sleep, Pairing | Glass on aurora | Brutal buttons and stickers |
| Band settings | Brutal hero | Glass bottom sheet |
| Modals, sheets, tab bar on glass screens | Glass | Brutal primary button |

Rule: **never** brutal borders on glass panels, and never blur on brutal tiles. Mixing happens between elements, not inside one.

## Tokens

Brutal:
- Ink `#111111`, paper `#FFF8EC`, white `#FFFFFF`.
- Tile colours: lime `#C8F03C`, pink `#FF8FC7`, blue `#8FB2FF`, yellow `#FFD84D`, orange `#FF9F5A`. Text on all of them is ink. Never white text on tiles.
- Border 2.5 pt ink. Radius 18 pt (tiles), 14 pt (buttons), 999 (pills).
- Shadow: hard, no blur, 4 pt right + 4 pt down, ink. Pressed: shadow 0, element moves 4 pt right and down.

Glass:
- Night `#120D2A`, aurora blobs violet `#6B4DFF`, pink `#FF4FA3`, teal `#14C8B0` (blurred 60–80 pt, opacity 0.55).
- Panel: white at 8% opacity, blur 24, 1 pt border white at 18%, radius 24.
- Text: `#F5F3FF`; secondary `#C9C3E6`.

Type: **Unbounded** 700–800 for titles and big numbers; **Inter** 400–600 for body and labels. Numbers use tabular figures.

## Chart colours (validated with the dataviz checker)

- Sleep stages on night glass: Awake `#00A888`, REM `#D28E05`, Light `#E24D8B`, Deep `#9887EF`, in this row order. Passes colour-blind and contrast checks on `#1B1533`. Always label stages too.
- Brutal charts are ink lines and outlined bars on white or tile colours. Status such as "goal met" gets a tick mark as well as colour.

## Signature details (use a few per screen, not all)

- **Stickers:** small rotated (−8° to 8°) labels with border and shadow, like "5-day streak". At most one per screen.
- **Bento grid:** one hero tile (2×2) plus smaller tiles; 12 pt gaps.
- **Marquee strip:** a slow scrolling ink ribbon, only on Today.
- **Chunky toggle:** bordered track, knob with hard shadow, springs across.
- **Squish press:** every pressable moves into its shadow (brutal) or scales to 0.97 (glass).

## React Native implementation

- Borders: `borderWidth: 2.5, borderColor: '#111'`.
- Hard shadow on iOS: `shadowColor: '#111', shadowOffset: {width: 4, height: 4}, shadowOpacity: 1, shadowRadius: 0`. Android ignores this: render an ink `View` behind, offset by 4 pt, in a shared `<BrutalBox>` component.
- Press: Reanimated shared value 0→1 drives `translateX/translateY` 0→4 and the shadow offset 4→0, with `withSpring({damping: 15, stiffness: 400})`, and a light `expo-haptics` tap.
- Glass: `expo-blur` `<BlurView intensity={40} tint="dark">` with a translucent overlay `View` and hairline border. Aurora = 3 absolutely positioned circles with blur, drifting slowly with `withRepeat(withTiming(...))`.
- Fonts via `expo-font`: Unbounded and Inter from `@expo-google-fonts`.
- Shared components: `BrutalBox`, `BrutalButton`, `Sticker`, `GlassPanel`, `Aurora`, `ChunkyToggle`, `BentoGrid`. Build these once; screens only compose them.

## Motion

- Entrances: tiles pop in with a spring and a 40 ms stagger. Charts draw in 0.8–1.4 s.
- Idle: aurora drifts (20 s loops), heart icon beats, marquee scrolls.
- All of it stops under Reduce Motion (`useReducedMotion()` in Reanimated; `prefers-reduced-motion` in HTML).

## Accessibility (beats the aesthetic when they conflict)

- Text contrast at least 4.5:1: ink on every tile colour, light text on night glass. Check glass text over the brightest aurora spot.
- Touch targets at least 44 pt. Body text at least 13 pt (16 pt preferred).
- Stickers and marquee are decorative: hide them from VoiceOver, never put needed info only there.
- Glass needs a solid fallback when Reduce Transparency is on.

## Don't

- Gradients on brutal tiles. Soft blurry shadows on brutal elements.
- More than one sticker per screen, or rotated text that holds real data.
- Emoji as icons. Use one icon set (Phosphor or SF Symbols style), 2 pt strokes.
- Glass panels over plain flat backgrounds (glass needs something behind it).

## Checklist before showing a screen

1. One base mood, accents from the other only between elements.
2. Contrast and touch targets pass.
3. Every number is legible without its colour.
4. Motion has a Reduce Motion fallback.
5. Matches the preview `design/mytracker-design-v2.html` (once the owner approves it).

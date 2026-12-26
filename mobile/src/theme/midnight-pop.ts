/**
 * Midnight Pop design tokens. Source of truth: .claude/skills/midnight-pop/SKILL.md
 * and design/e-midnight-pop.html. Dark = Midnight, light = Soft Pop.
 */
import { useColorScheme } from 'react-native';

const shared = {
  cream: '#f3efe6',
  ink: '#111111',
  white: '#ffffff',
  danger: '#e0446a',
  gradient: ['#5b3df5', '#9b3fd8', '#e0446a'] as const,
  nightGradient: ['#151236', '#3b2bb5'] as const,
};

export const MidnightPop = {
  dark: {
    ...shared,
    app: '#0f1014',
    card: '#1a1b21',
    card2: '#24252d',
    text: '#f3f1ec',
    mute: '#a3a5b1',
    line: '#2a2b33',
    accent: '#c8f03c',
    accentInk: '#111111',
    punchShadow: '#c8f03c',
    // Chart colours validated with the dataviz checker on #17181d (midnight-pop skill).
    plot: '#17181d',
    heartLine: '#c8f03c',
    sleep: { awake: '#d28e05', rem: '#00a888', light: '#e76624', deep: '#338ced' },
    zones: { rest: '#338ced', light: '#00a888', hard: '#e76624' },
  },
  light: {
    ...shared,
    app: '#f4f4f7',
    card: '#ffffff',
    card2: '#ececf3',
    text: '#0e0e12',
    mute: '#62636e',
    line: '#ececf1',
    accent: '#5b3df5',
    accentInk: '#ffffff',
    punchShadow: '#111111',
    // Validated on white; yellow is under 3:1, so every stage/zone also has a text label.
    plot: '#ffffff',
    heartLine: '#e0446a',
    sleep: { awake: '#f2a600', rem: '#00b894', light: '#f47230', deep: '#257de0' },
    zones: { rest: '#257de0', light: '#00b894', hard: '#f47230' },
  },
} as const;

export type MidnightPopTokens = (typeof MidnightPop)['dark'] | (typeof MidnightPop)['light'];

/** Geist weights loaded in the root layout. */
export const Font = {
  regular: 'Geist_400Regular',
  medium: 'Geist_500Medium',
  semibold: 'Geist_600SemiBold',
  bold: 'Geist_700Bold',
  extrabold: 'Geist_800ExtraBold',
} as const;

export const Radius = { calm: 24, pop: 28, punch: 18, button: 16, pill: 999 } as const;

/** Tokens for the phone's current light/dark setting. */
export function useMidnightPop(): MidnightPopTokens {
  return useColorScheme() === 'light' ? MidnightPop.light : MidnightPop.dark;
}

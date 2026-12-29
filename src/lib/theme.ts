import { colorScheme, useColorScheme } from 'nativewind';
import { Platform } from 'react-native';

/** Brand cream. Light page background, and text on dark green or red in both themes. */
export const CREAM = '#FFFDF2';

/** Willow gold. The accent for the one thing to notice on a dark green panel. */
export const ACCENT = '#E9B44C';

/** Hex copies of the tokens in global.css, for places that need a colour value (icons, charts, navigation). */
const light: Record<'bg' | 'surface' | 'raised' | 'line' | 'ink' | 'muted' | 'pitch' | 'onPitch' | 'field' | 'ball' | 'gold' | 'sky' | 'seriesA' | 'seriesB', string> = {
  bg: CREAM, surface: '#FFFFFF', raised: '#F5F0DE', line: '#E6DFC8', ink: '#101C16', muted: '#586054',
  pitch: '#0B6E45', onPitch: CREAM, field: '#093324', ball: '#BE232D', gold: '#764D00', sky: '#1565A8',
  // Chart pair, checked for colour-blind separation on each surface.
  seriesA: '#257DE0', seriesB: '#F47230',
};
const dark: typeof light = {
  bg: '#09120E', surface: '#111E18', raised: '#1B2C24', line: '#283C32', ink: CREAM, muted: '#98ACA1',
  pitch: '#42C98A', onPitch: '#041C12', field: '#0D3A29', ball: '#FF7070', gold: '#F0BE50', sky: '#6AB4F0',
  seriesA: '#338CED', seriesB: '#E76624',
};

export type Palette = typeof light;

/** Applies the user's choice. Returns a clean-up function. */
export function applyTheme(choice: 'system' | 'light' | 'dark'): (() => void) | undefined {
  if (Platform.OS !== 'web' || choice !== 'system') return void colorScheme.set(choice);
  // On web the theme is a class on <html>, so "system" has to be followed by hand.
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const follow = () => colorScheme.set(media.matches ? 'dark' : 'light');
  follow();
  media.addEventListener('change', follow);
  return () => media.removeEventListener('change', follow);
}

export function useTheme(): { dark: boolean; c: Palette } {
  const { colorScheme } = useColorScheme();
  const isDark = colorScheme === 'dark';
  return { dark: isDark, c: isDark ? dark : light };
}

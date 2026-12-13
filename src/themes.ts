/**
 * Canvas themes (exported video look) and UI style-gallery metadata.
 * More reel visual styles can be added later without reshaping the controls.
 */

export interface Theme {
  background: [string, string];
  ring: string;
  ringGlow: string;
  text: string;
  subtext: string;
  ripple: string;
}

/** Logical stage themes — must stay stable so exports keep looking the same. */
export const THEMES: Record<string, Theme> = {
  dark: {
    background: ['#141b30', '#070a14'],
    ring: '#eef1f8',
    ringGlow: 'rgba(150,180,255,0.35)',
    text: '#eef1f8',
    subtext: 'rgba(190,200,225,0.75)',
    ripple: '#ffd166',
  },
  light: {
    background: ['#fdfaf2', '#eee6d4'],
    ring: '#2b2b33',
    ringGlow: 'rgba(43,43,51,0.18)',
    text: '#23232b',
    subtext: 'rgba(60,60,72,0.7)',
    ripple: '#e4572e',
  },
  sunset: {
    background: ['#3b1054', '#c73e5e'],
    ring: '#fff4e0',
    ringGlow: 'rgba(255,170,90,0.45)',
    text: '#fff7ea',
    subtext: 'rgba(255,231,205,0.82)',
    ripple: '#ffe29a',
  },
};

/** Gallery entry for the Look panel — extend this list as new styles ship. */
export interface VisualStyle {
  id: string;
  label: string;
  blurb: string;
  /** Maps to a key in THEMES for now; later styles may add their own renderers. */
  themeKey: keyof typeof THEMES;
  swatch: [string, string];
  accent: string;
}

export const VISUAL_STYLES: VisualStyle[] = [
  {
    id: 'midnight',
    label: 'Midnight',
    blurb: 'Deep stage, soft neon ring',
    themeKey: 'dark',
    swatch: ['#141b30', '#070a14'],
    accent: '#ffd166',
  },
  {
    id: 'paper',
    label: 'Paper',
    blurb: 'Light court, ink ring',
    themeKey: 'light',
    swatch: ['#fdfaf2', '#eee6d4'],
    accent: '#e4572e',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    blurb: 'Hot gradient, golden ripple',
    themeKey: 'sunset',
    swatch: ['#3b1054', '#c73e5e'],
    accent: '#ffe29a',
  },
];

export function styleForThemeKey(themeKey: string): VisualStyle {
  return VISUAL_STYLES.find((s) => s.themeKey === themeKey) ?? VISUAL_STYLES[0];
}

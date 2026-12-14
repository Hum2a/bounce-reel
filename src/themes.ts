/**
 * Canvas background themes (exported video look).
 * Scene styles (Classic, Ring Escape, …) live in `src/styles/` registry.
 */

import type { Theme } from './styles';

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
  christmas: {
    background: ['#0d3b2e', '#06231b'],
    ring: '#f7e8c3',
    ringGlow: 'rgba(212,175,55,0.45)',
    text: '#fdf6e3',
    subtext: 'rgba(253,246,227,0.8)',
    ripple: '#e63946',
  },
};

/** Background-theme chips in the Look panel. */
export interface BackgroundThemeOption {
  id: keyof typeof THEMES;
  label: string;
  blurb: string;
  swatch: [string, string];
  accent: string;
}

export const BACKGROUND_THEMES: BackgroundThemeOption[] = [
  {
    id: 'dark',
    label: 'Midnight',
    blurb: 'Deep stage, soft neon ring',
    swatch: ['#141b30', '#070a14'],
    accent: '#ffd166',
  },
  {
    id: 'light',
    label: 'Paper',
    blurb: 'Light court, ink ring',
    swatch: ['#fdfaf2', '#eee6d4'],
    accent: '#e4572e',
  },
  {
    id: 'sunset',
    label: 'Sunset',
    blurb: 'Hot gradient, golden ripple',
    swatch: ['#3b1054', '#c73e5e'],
    accent: '#ffe29a',
  },
  {
    id: 'christmas',
    label: 'Christmas',
    blurb: 'Deep green, gold ring, red ripple',
    swatch: ['#0d3b2e', '#06231b'],
    accent: '#e63946',
  },
];

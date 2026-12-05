/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://reactnativeunistyles.vercel.app), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#000000',
    background: '#ffffff',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
  },
  dark: {
    text: '#ffffff',
    background: '#0d0e12',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

/**
 * Colori di sfondo universali dell'applicazione:
 * - UNIFORM_SCREEN_BG: via di mezzo elegante tra il grigio dell'header (~#18181c) e il nero puro,
 *   evitando stacchi netti e garantendo continuità visiva morbida e raffinata (#0d0e12).
 * - UNIFORM_MODAL_BG: sfondo uniforme coordinato per tutti i fogli modali / bottom sheet (#0d0e12).
 */
export const UNIFORM_SCREEN_BG = '#0d0e12';
export const UNIFORM_MODAL_BG = '#0d0e12';

/**
 * Superficie e bordo standard per tutte le card arrotondate dentro i modali,
 * allineati allo stile della schermata di prima configurazione.
 */
export const UNIFORM_MODAL_CARD_BG = 'rgba(255, 255, 255, 0.03)';
export const UNIFORM_MODAL_CARD_BORDER = 'rgba(255, 255, 255, 0.08)';

/**
 * Larghezza massima universale per contenitori e selettori su iPad e schermi larghi.
 * Garantisce un allineamento e un'estensione uniforme in tutte le viste (Orari, Viaggi, Aule).
 */
export const MAX_CONTENT_WIDTH = 600;

export interface ThemeWeekendPalette {
  color: string;
  bg: string;
}

export interface ThemeContrastPalette {
  accent: string;
  solid: string;
  badgeBg: string;
  badgeBorder: string;
  arrow: string;
  trackFill: string;
  trackBorder: string;
}

export interface AppTheme {
  id: string;
  name: string;
  primary: string;
  accent: string;
  light: string;
  bg: string;
  subtle: string;
  border: string;
  cardTint: string;
  tagBg: string;
  weekend: ThemeWeekendPalette;
  routeContrast: ThemeContrastPalette;
}

const WEEKEND_AMBER: ThemeWeekendPalette = {
  color: '#f59e0b',
  bg: 'rgba(245, 158, 11, 0.22)',
};

const WEEKEND_SKY: ThemeWeekendPalette = {
  color: '#38bdf8',
  bg: 'rgba(14, 165, 233, 0.22)',
};

// Palette complementari Caldo <-> Freddo ad alto contrasto per la rotta nella card Treno
const CONTRAST_SKY: ThemeContrastPalette = {
  accent: '#38bdf8',
  solid: '#0284c7',
  badgeBg: 'rgba(14, 165, 233, 0.16)',
  badgeBorder: 'rgba(56, 189, 248, 0.4)',
  arrow: 'rgba(56, 189, 248, 0.6)',
  trackFill: 'rgba(56, 189, 248, 0.12)',
  trackBorder: 'rgba(56, 189, 248, 0.35)',
};

const CONTRAST_CORAL: ThemeContrastPalette = {
  accent: '#fb923c',
  solid: '#ea580c',
  badgeBg: 'rgba(251, 146, 60, 0.16)',
  badgeBorder: 'rgba(251, 146, 60, 0.42)',
  arrow: 'rgba(251, 146, 60, 0.62)',
  trackFill: 'rgba(251, 146, 60, 0.12)',
  trackBorder: 'rgba(251, 146, 60, 0.36)',
};

const CONTRAST_ROSE: ThemeContrastPalette = {
  accent: '#f472b6',
  solid: '#db2777',
  badgeBg: 'rgba(244, 114, 182, 0.16)',
  badgeBorder: 'rgba(244, 114, 182, 0.42)',
  arrow: 'rgba(244, 114, 182, 0.62)',
  trackFill: 'rgba(244, 114, 182, 0.12)',
  trackBorder: 'rgba(244, 114, 182, 0.36)',
};

const CONTRAST_TEAL: ThemeContrastPalette = {
  accent: '#2dd4bf',
  solid: '#0d9488',
  badgeBg: 'rgba(45, 212, 191, 0.16)',
  badgeBorder: 'rgba(45, 212, 191, 0.42)',
  arrow: 'rgba(45, 212, 191, 0.62)',
  trackFill: 'rgba(45, 212, 191, 0.12)',
  trackBorder: 'rgba(45, 212, 191, 0.36)',
};

export const APP_THEMES: Record<string, AppTheme> = {
  sapienza: {
    id: 'sapienza',
    name: 'Rosso Sapienza',
    primary: '#822433',
    accent: '#e05666',
    light: '#f87171',
    bg: 'rgba(130, 36, 51, 0.45)',
    subtle: 'rgba(130, 36, 51, 0.2)',
    border: 'rgba(130, 36, 51, 0.4)',
    cardTint: 'rgba(130, 36, 51, 0.15)',
    tagBg: 'rgba(130, 36, 51, 0.25)',
    weekend: WEEKEND_AMBER,
    routeContrast: CONTRAST_SKY,
  },
  cobalt: {
    id: 'cobalt',
    name: 'Blu Notte',
    primary: '#1d4ed8',
    accent: '#3b82f6',
    light: '#93c5fd',
    bg: 'rgba(29, 78, 216, 0.45)',
    subtle: 'rgba(29, 78, 216, 0.2)',
    border: 'rgba(29, 78, 216, 0.4)',
    cardTint: 'rgba(29, 78, 216, 0.15)',
    tagBg: 'rgba(29, 78, 216, 0.25)',
    weekend: WEEKEND_AMBER,
    routeContrast: CONTRAST_CORAL,
  },
  emerald: {
    id: 'emerald',
    name: 'Verde Smeraldo',
    primary: '#059669',
    accent: '#10b981',
    light: '#6ee7b7',
    bg: 'rgba(5, 150, 105, 0.45)',
    subtle: 'rgba(5, 150, 105, 0.2)',
    border: 'rgba(5, 150, 105, 0.4)',
    cardTint: 'rgba(5, 150, 105, 0.15)',
    tagBg: 'rgba(5, 150, 105, 0.25)',
    weekend: WEEKEND_AMBER,
    routeContrast: CONTRAST_ROSE,
  },
  purple: {
    id: 'purple',
    name: 'Viola Reale',
    primary: '#7c3aed',
    accent: '#a855f7',
    light: '#d8b4fe',
    bg: 'rgba(124, 58, 237, 0.45)',
    subtle: 'rgba(124, 58, 237, 0.2)',
    border: 'rgba(124, 58, 237, 0.4)',
    cardTint: 'rgba(124, 58, 237, 0.15)',
    tagBg: 'rgba(124, 58, 237, 0.25)',
    weekend: WEEKEND_AMBER,
    routeContrast: CONTRAST_TEAL,
  },
  amber: {
    id: 'amber',
    name: 'Arancio Caldo',
    primary: '#d97706',
    accent: '#f59e0b',
    light: '#fde68a',
    bg: 'rgba(217, 119, 6, 0.45)',
    subtle: 'rgba(217, 119, 6, 0.2)',
    border: 'rgba(217, 119, 6, 0.4)',
    cardTint: 'rgba(217, 119, 6, 0.15)',
    tagBg: 'rgba(217, 119, 6, 0.25)',
    weekend: WEEKEND_SKY,
    routeContrast: CONTRAST_SKY,
  },
  rose: {
    id: 'rose',
    name: 'Rosa Rubino',
    primary: '#be185d',
    accent: '#ec4899',
    light: '#fbcfe8',
    bg: 'rgba(190, 24, 93, 0.45)',
    subtle: 'rgba(190, 24, 93, 0.2)',
    border: 'rgba(190, 24, 93, 0.4)',
    cardTint: 'rgba(190, 24, 93, 0.15)',
    tagBg: 'rgba(190, 24, 93, 0.25)',
    weekend: WEEKEND_AMBER,
    routeContrast: CONTRAST_SKY,
  },
  cyan: {
    id: 'cyan',
    name: 'Ciano Oceano',
    primary: '#0284c7',
    accent: '#0ea5e9',
    light: '#7dd3fc',
    bg: 'rgba(2, 132, 199, 0.45)',
    subtle: 'rgba(2, 132, 199, 0.2)',
    border: 'rgba(2, 132, 199, 0.4)',
    cardTint: 'rgba(2, 132, 199, 0.15)',
    tagBg: 'rgba(2, 132, 199, 0.25)',
    weekend: WEEKEND_AMBER,
    routeContrast: CONTRAST_CORAL,
  },
};

export const DEFAULT_THEME = APP_THEMES.sapienza;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;

/**
 * Raggi di curvatura standardizzati a 3 livelli per card, contenitori e box interni:
 * - cardLarge (20): card principali ampie, hero, empty state e contenitori primari
 * - card (16): card compatte, liste raggruppate, banner e sezioni standard nei modali
 * - cardInner (12): sotto-riquadri, KPI tile, chip compatti e banner annidati in una card
 */
export const CARD_RADIUS = {
  cardLarge: 20,
  card: 16,
  cardInner: 12,
} as const;

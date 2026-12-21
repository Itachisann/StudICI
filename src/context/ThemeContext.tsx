import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ThemeProvider as NavigationThemeProvider,
  DarkTheme as NavDarkTheme,
  Theme as NavTheme,
} from '@react-navigation/native';
import { AppTheme, APP_THEMES, DEFAULT_THEME, UNIFORM_SCREEN_BG } from '@/constants/theme';

export type DynamicBackgroundPreset =
  | 'off'
  | 'aurora'
  | 'stardust'
  | 'fireflies'
  | 'blackhole'
  | 'constellation'
  | 'sakura'
  | 'prism';

export interface DynamicBackgroundOption {
  id: DynamicBackgroundPreset;
  name: string;
  description: string;
  icon:
    | 'ban-outline'
    | 'sparkles-outline'
    | 'planet-outline'
    | 'flame-outline'
    | 'aperture-outline'
    | 'git-network-outline'
    | 'flower-outline'
    | 'diamond-outline';
  sfSymbol:
    | 'circle.slash'
    | 'sparkles'
    | 'moon.stars'
    | 'wand.and.stars'
    | 'hurricane'
    | 'circle.hexagongrid'
    | 'leaf'
    | 'diamond';
}

export const DYNAMIC_BACKGROUND_OPTIONS: DynamicBackgroundOption[] = [
  {
    id: 'off',
    name: 'Statico',
    description: 'Sfondo scuro uniforme classico',
    icon: 'ban-outline',
    sfSymbol: 'circle.slash',
  },
  {
    id: 'aurora',
    name: 'Aurora',
    description: 'Veli luminosi diagonali in movimento continuo',
    icon: 'sparkles-outline',
    sfSymbol: 'sparkles',
  },
  {
    id: 'stardust',
    name: 'Cielo stellato',
    description: 'Stelle scintillanti e stelle cadenti casuali',
    icon: 'planet-outline',
    sfSymbol: 'moon.stars',
  },
  {
    id: 'blackhole',
    name: 'Buco nero',
    description: 'Singolarità con lente gravitazionale e disco orbitante',
    icon: 'aperture-outline',
    sfSymbol: 'hurricane',
  },
  {
    id: 'constellation',
    name: 'Astrolabio',
    description: 'Costellazioni e geometrie celesti in rotazione',
    icon: 'git-network-outline',
    sfSymbol: 'circle.hexagongrid',
  },
  {
    id: 'sakura',
    name: 'Petali',
    description: 'Petali stilizzati trasportati dolcemente dal vento',
    icon: 'flower-outline',
    sfSymbol: 'leaf',
  },
  {
    id: 'prism',
    name: 'Prisma',
    description: 'Vetrata geometrica astratta con rifrazioni morbide',
    icon: 'diamond-outline',
    sfSymbol: 'diamond',
  },
  {
    id: 'fireflies',
    name: 'Lucciole',
    description: 'Piccole luci soffuse che danzano lentamente',
    icon: 'flame-outline',
    sfSymbol: 'wand.and.stars',
  },
];

const VALID_BG_PRESETS = new Set<DynamicBackgroundPreset>(
  DYNAMIC_BACKGROUND_OPTIONS.map((o) => o.id),
);

interface ThemeContextType {
  theme: AppTheme;
  themeId: string;
  setThemeId: (id: string) => Promise<void>;
  availableThemes: AppTheme[];
  dynamicBackground: DynamicBackgroundPreset;
  setDynamicBackground: (preset: DynamicBackgroundPreset) => Promise<void>;
}

const THEME_STORAGE_KEY = 'app_theme_color_id';
const DYNAMIC_BG_STORAGE_KEY = 'app_dynamic_bg_preset';

const ThemeContext = createContext<ThemeContextType>({
  theme: DEFAULT_THEME,
  themeId: DEFAULT_THEME.id,
  setThemeId: async () => {},
  availableThemes: Object.values(APP_THEMES),
  dynamicBackground: 'off',
  setDynamicBackground: async () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themeId, setThemeIdState] = useState<string>(DEFAULT_THEME.id);
  const [dynamicBackground, setDynamicBackgroundState] =
    useState<DynamicBackgroundPreset>('off');

  useEffect(() => {
    Promise.all([
      AsyncStorage.getItem(THEME_STORAGE_KEY),
      AsyncStorage.getItem(DYNAMIC_BG_STORAGE_KEY),
    ])
      .then(([savedId, savedBg]) => {
        if (savedId && APP_THEMES[savedId]) {
          setThemeIdState(savedId);
        }
        if (savedBg && VALID_BG_PRESETS.has(savedBg as DynamicBackgroundPreset)) {
          setDynamicBackgroundState(savedBg as DynamicBackgroundPreset);
        }
      })
      .catch(() => {});
  }, []);

  const setThemeId = useCallback(async (id: string) => {
    if (APP_THEMES[id]) {
      setThemeIdState(id);
      try {
        await AsyncStorage.setItem(THEME_STORAGE_KEY, id);
      } catch (e) {
        console.warn('Errore salvataggio tema:', e);
      }
    }
  }, []);

  const setDynamicBackground = useCallback(
    async (preset: DynamicBackgroundPreset) => {
      if (!VALID_BG_PRESETS.has(preset)) return;
      setDynamicBackgroundState(preset);
      try {
        await AsyncStorage.setItem(DYNAMIC_BG_STORAGE_KEY, preset);
      } catch (e) {
        console.warn('Errore salvataggio sfondo dinamico:', e);
      }
    },
    [],
  );

  const currentTheme = APP_THEMES[themeId] || DEFAULT_THEME;

  const navTheme: NavTheme = useMemo(() => ({
    ...NavDarkTheme,
    colors: {
      ...NavDarkTheme.colors,
      background: UNIFORM_SCREEN_BG,
      card: UNIFORM_SCREEN_BG,
      primary: currentTheme.primary,
      border: currentTheme.border,
    },
  }), [currentTheme]);

  return (
    <ThemeContext.Provider
      value={{
        theme: currentTheme,
        themeId,
        setThemeId,
        availableThemes: Object.values(APP_THEMES),
        dynamicBackground,
        setDynamicBackground,
      }}
    >
      <NavigationThemeProvider value={navTheme}>
        {children}
      </NavigationThemeProvider>
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  return (
    context || {
      theme: DEFAULT_THEME,
      themeId: DEFAULT_THEME.id,
      setThemeId: async () => {},
      availableThemes: Object.values(APP_THEMES),
      dynamicBackground: 'off',
      setDynamicBackground: async () => {},
    }
  );
}

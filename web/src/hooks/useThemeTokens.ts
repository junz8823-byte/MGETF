import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  loadUserPrefs,
  saveUserPrefs,
  type ColorConvention,
  type ThemeMode,
} from '../lib/prefsStorage';

export interface ChartThemeTokens {
  isDark: boolean;
  bg: string;
  surface: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  gridLine: string;
  axisLine: string;
  up: string;
  down: string;
  upSoft: string;
  downSoft: string;
  accent: string;
  accentSoft: string;
  ma200: string;
  high52w: string;
  asOfLine: string;
  tooltipBg: string;
  tooltipBorder: string;
  quadrants: {
    leading: string;
    leadingBg: string;
    weakening: string;
    weakeningBg: string;
    lagging: string;
    laggingBg: string;
    improving: string;
    improvingBg: string;
  };
}

interface ThemeContextValue {
  theme: ThemeMode;
  colorConvention: ColorConvention;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
  setColorConvention: (next: ColorConvention) => void;
  toggleColorConvention: () => void;
  chartTheme: ChartThemeTokens;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function computeChartTheme(theme: ThemeMode, convention: ColorConvention): ChartThemeTokens {
  const isDark = theme === 'dark';
  const green = isDark ? '#22C55E' : '#15803D';
  const red = isDark ? '#F43F5E' : '#DC2626';
  const greenSoft = isDark ? 'rgba(34, 197, 94, 0.28)' : 'rgba(21, 128, 61, 0.22)';
  const redSoft = isDark ? 'rgba(244, 63, 94, 0.28)' : 'rgba(220, 38, 38, 0.22)';

  const up = convention === 'us' ? green : red;
  const down = convention === 'us' ? red : green;
  const upSoft = convention === 'us' ? greenSoft : redSoft;
  const downSoft = convention === 'us' ? redSoft : greenSoft;

  if (isDark) {
    return {
      isDark: true,
      bg: '#0B0F17',
      surface: '#111827',
      textPrimary: '#F1F5F9',
      textSecondary: '#94A3B8',
      textMuted: '#64748B',
      gridLine: 'rgba(148, 163, 184, 0.10)',
      axisLine: '#263348',
      up,
      down,
      upSoft,
      downSoft,
      accent: '#38BDF8',
      accentSoft: 'rgba(56, 189, 248, 0.16)',
      ma200: '#F59E0B',
      high52w: '#94A3B8',
      asOfLine: '#F59E0B',
      tooltipBg: '#161E2E',
      tooltipBorder: '#334155',
      quadrants: {
        leading: '#22C55E',
        leadingBg: 'rgba(34, 197, 94, 0.055)',
        weakening: '#F59E0B',
        weakeningBg: 'rgba(245, 158, 11, 0.055)',
        lagging: '#F43F5E',
        laggingBg: 'rgba(244, 63, 94, 0.055)',
        improving: '#38BDF8',
        improvingBg: 'rgba(56, 189, 248, 0.055)',
      },
    };
  }

  return {
    isDark: false,
    bg: '#F8FAFC',
    surface: '#FFFFFF',
    textPrimary: '#0F172A',
    textSecondary: '#475569',
    textMuted: '#64748B',
    gridLine: 'rgba(15, 23, 42, 0.07)',
    axisLine: '#CBD5E1',
    up,
    down,
    upSoft,
    downSoft,
    accent: '#0284C7',
    accentSoft: 'rgba(2, 132, 199, 0.12)',
    ma200: '#D97706',
    high52w: '#64748B',
    asOfLine: '#D97706',
    tooltipBg: '#FFFFFF',
    tooltipBorder: '#CBD5E1',
    quadrants: {
      leading: '#15803D',
      leadingBg: 'rgba(21, 128, 61, 0.055)',
      weakening: '#B45309',
      weakeningBg: 'rgba(180, 83, 9, 0.055)',
      lagging: '#DC2626',
      laggingBg: 'rgba(220, 38, 38, 0.055)',
      improving: '#0369A1',
      improvingBg: 'rgba(3, 105, 161, 0.055)',
    },
  };
}

function applyDocumentTokens(theme: ThemeMode, convention: ColorConvention): void {
  const el = document.documentElement;
  el.dataset.theme = theme;
  el.dataset.colorConvention = convention;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'light' ? '#F8FAFC' : '#0B0F17');
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>(() => loadUserPrefs().theme);
  const [colorConvention, setColorConventionState] = useState<ColorConvention>(
    () => loadUserPrefs().colorConvention,
  );

  useEffect(() => {
    applyDocumentTokens(theme, colorConvention);
    const cur = loadUserPrefs();
    saveUserPrefs({ ...cur, theme, colorConvention });
  }, [theme, colorConvention]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setColorConvention = useCallback((next: ColorConvention) => {
    setColorConventionState(next);
  }, []);

  const toggleColorConvention = useCallback(() => {
    setColorConventionState((prev) => (prev === 'us' ? 'cn' : 'us'));
  }, []);

  const chartTheme = useMemo(
    () => computeChartTheme(theme, colorConvention),
    [theme, colorConvention],
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      colorConvention,
      setTheme,
      toggleTheme,
      setColorConvention,
      toggleColorConvention,
      chartTheme,
    }),
    [
      theme,
      colorConvention,
      setTheme,
      toggleTheme,
      setColorConvention,
      toggleColorConvention,
      chartTheme,
    ],
  );

  return createElement(ThemeContext.Provider, { value }, children);
}

export function useThemeTokens(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useThemeTokens must be used within ThemeProvider');
  }
  return ctx;
}

export function useChartTheme(): ChartThemeTokens {
  return useThemeTokens().chartTheme;
}

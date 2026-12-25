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
  canvas: string;
  bg: string;
  surface: string;
  elevated: string;
  borderSubtle: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  gridLine: string;
  axisLine: string;
  crosshairLine: string;
  crosshairLabelBg: string;
  up: string;
  down: string;
  upSoft: string;
  downSoft: string;
  upVolume: string;
  downVolume: string;
  accent: string;
  accentSoft: string;
  ma20: string;
  ma50: string;
  ma200: string;
  compareSpy: string;
  compareQqq: string;
  rsiLine: string;
  high52w: string;
  low52w: string;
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

export interface ThemeContextValue {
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
  const green = '#089981';
  const red = '#F23645';
  const greenSoft = isDark ? 'rgba(8, 153, 129, 0.24)' : 'rgba(8, 153, 129, 0.18)';
  const redSoft = isDark ? 'rgba(242, 54, 69, 0.24)' : 'rgba(242, 54, 69, 0.18)';
  const greenVol = isDark ? 'rgba(8, 153, 129, 0.42)' : 'rgba(8, 153, 129, 0.36)';
  const redVol = isDark ? 'rgba(242, 54, 69, 0.42)' : 'rgba(242, 54, 69, 0.36)';

  const up = convention === 'us' ? green : red;
  const down = convention === 'us' ? red : green;
  const upSoft = convention === 'us' ? greenSoft : redSoft;
  const downSoft = convention === 'us' ? redSoft : greenSoft;
  const upVolume = convention === 'us' ? greenVol : redVol;
  const downVolume = convention === 'us' ? redVol : greenVol;

  if (isDark) {
    return {
      isDark: true,
      canvas: '#131722',
      bg: '#131722',
      surface: '#1E222D',
      elevated: '#2A2E39',
      borderSubtle: '#2A2E39',
      borderStrong: '#363A45',
      textPrimary: '#D1D4DC',
      textSecondary: '#9598A1',
      textMuted: '#787B86',
      gridLine: 'rgba(42, 46, 57, 0.72)',
      axisLine: '#2A2E39',
      crosshairLine: '#787B86',
      crosshairLabelBg: '#363A45',
      up,
      down,
      upSoft,
      downSoft,
      upVolume,
      downVolume,
      accent: '#2962FF',
      accentSoft: 'rgba(41, 98, 255, 0.16)',
      ma20: '#2962FF',
      ma50: '#FF9800',
      ma200: '#F59E0B',
      compareSpy: '#00BCD4',
      compareQqq: '#38BDF8',
      rsiLine: '#00BCD4',
      high52w: '#089981',
      low52w: '#F23645',
      asOfLine: '#F59E0B',
      tooltipBg: '#1E222D',
      tooltipBorder: '#363A45',
      quadrants: {
        leading: '#089981',
        leadingBg: 'rgba(8, 153, 129, 0.08)',
        weakening: '#F59E0B',
        weakeningBg: 'rgba(245, 158, 11, 0.08)',
        lagging: '#F23645',
        laggingBg: 'rgba(242, 54, 69, 0.08)',
        improving: '#2962FF',
        improvingBg: 'rgba(41, 98, 255, 0.08)',
      },
    };
  }

  return {
    isDark: false,
    canvas: '#E0E3EB',
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    elevated: '#F0F3FA',
    borderSubtle: '#E0E3EB',
    borderStrong: '#CBD0DC',
    textPrimary: '#131722',
    textSecondary: '#434651',
    textMuted: '#787B86',
    gridLine: 'rgba(224, 227, 235, 0.85)',
    axisLine: '#E0E3EB',
    crosshairLine: '#787B86',
    crosshairLabelBg: '#131722',
    up,
    down,
    upSoft,
    downSoft,
    upVolume,
    downVolume,
    accent: '#2962FF',
    accentSoft: 'rgba(41, 98, 255, 0.12)',
    ma20: '#2962FF',
    ma50: '#FF9800',
    ma200: '#F59E0B',
    compareSpy: '#00BCD4',
    compareQqq: '#38BDF8',
    rsiLine: '#2962FF',
    high52w: '#089981',
    low52w: '#F23645',
    asOfLine: '#D97706',
    tooltipBg: '#FFFFFF',
    tooltipBorder: '#CBD0DC',
    quadrants: {
      leading: '#089981',
      leadingBg: 'rgba(8, 153, 129, 0.07)',
      weakening: '#F59E0B',
      weakeningBg: 'rgba(245, 158, 11, 0.07)',
      lagging: '#F23645',
      laggingBg: 'rgba(242, 54, 69, 0.07)',
      improving: '#2962FF',
      improvingBg: 'rgba(41, 98, 255, 0.07)',
    },
  };
}

function applyDocumentTokens(theme: ThemeMode, convention: ColorConvention): void {
  const el = document.documentElement;
  el.dataset.theme = theme;
  el.dataset.colorConvention = convention;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', theme === 'light' ? '#E0E3EB' : '#131722');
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

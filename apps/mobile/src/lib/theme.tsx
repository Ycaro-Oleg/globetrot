/**
 * The design tokens (`@globetrot/tokens`, the web's "day" and "red-eye" themes) as a typed theme for React Native.
 * The person's choice (follow the phone, day, red-eye) is kept on the device.
 */
import { tokens } from '@globetrot/tokens';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Appearance, useColorScheme } from 'react-native';
import { readJson, writeJson } from './storage';

export type ThemeChoice = 'system' | 'day' | 'red-eye';
type ThemeName = 'day' | 'red-eye';

const pick = (name: ThemeName, key: string) =>
  String((tokens[name] as Record<string, unknown>)[key]);

function build(name: ThemeName) {
  const c = (key: string) => pick(name, `semantic.color.${key}`);
  return {
    name,
    dark: name === 'red-eye',
    color: {
      page: c('surface-page'),
      pageAlt: c('surface-page-alt'),
      card: c('surface-card'),
      nested: c('surface-nested'),
      text: c('text'),
      textSecondary: c('text-secondary'),
      textTertiary: c('text-tertiary'),
      outline: c('outline'),
      rule: c('rule'),
      hairline: c('hairline'),
      track: c('track'),
      primary: c('primary'),
      onPrimary: c('on-primary'),
      primaryTint: c('primary-tint'),
      cta: c('cta'),
      onCta: c('on-cta'),
      airmail: c('airmail'),
      airmailDeep: c('airmail-deep'),
      sea: c('sea'),
      land: c('land'),
      savings: c('savings'),
      savingsTint: c('savings-tint'),
      /** Ink on a savings fill: white by day, the page's charcoal on the night's light green. */
      onSavings: name === 'red-eye' ? c('surface-page') : c('surface-card'),
      warning: c('warning'),
      warningTint: c('warning-tint'),
      danger: c('danger'),
      focus: c('focus'),
      marigold: c('marigold'),
      mint: c('mint'),
      estimate: c('estimate'),
    },
    radius: { card: 24, button: 99, input: 14, sheet: 28, chip: 99 },
    space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 },
    hit: 48,
    font: {
      display: 'BricolageGrotesque_800ExtraBold',
      displayBold: 'BricolageGrotesque_700Bold',
      body: 'InstrumentSans_400Regular',
      bodyMedium: 'InstrumentSans_500Medium',
      bodySemi: 'InstrumentSans_600SemiBold',
      mono: 'JetBrainsMono_500Medium',
    },
  };
}

export type Theme = ReturnType<typeof build>;
export const THEMES: Record<ThemeName, Theme> = { day: build('day'), 'red-eye': build('red-eye') };

interface ThemeState {
  theme: Theme;
  choice: ThemeChoice;
  setChoice: (choice: ThemeChoice) => void;
}

const ThemeContext = createContext<ThemeState>({
  theme: THEMES.day,
  choice: 'system',
  setChoice: () => {},
});
const KEY = 'globetrot.theme';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const scheme = useColorScheme();
  const [choice, setChoiceState] = useState<ThemeChoice>('system');
  useEffect(() => {
    void readJson<ThemeChoice>(KEY, 'system').then(setChoiceState);
  }, []);
  // The system's own dialogs (dates, alerts, the keyboard) follow the choice too.
  useEffect(() => {
    Appearance.setColorScheme(
      choice === 'system' ? 'unspecified' : choice === 'red-eye' ? 'dark' : 'light',
    );
  }, [choice]);
  const value = useMemo<ThemeState>(() => {
    const name: ThemeName = choice === 'system' ? (scheme === 'dark' ? 'red-eye' : 'day') : choice;
    return {
      theme: THEMES[name],
      choice,
      setChoice: (next) => {
        setChoiceState(next);
        void writeJson(KEY, next);
      },
    };
  }, [choice, scheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext).theme;
export const useThemeChoice = () => useContext(ThemeContext);

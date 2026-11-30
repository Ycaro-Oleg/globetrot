import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { catalogs, type SupportedLocale } from '@globetrot/i18n';
import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { IntlProvider } from 'use-intl';
import { ThemeProvider } from '../lib/theme';

/** Renders a screen with the app's providers in one language (no session, no network). */
export async function renderApp(ui: ReactElement, locale: SupportedLocale = 'en') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return await render(
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <IntlProvider locale={locale} messages={catalogs[locale]} timeZone="UTC">
          {ui}
        </IntlProvider>
      </ThemeProvider>
    </QueryClientProvider>,
  );
}

import { catalogs, SUPPORTED_LOCALES } from '@globetrot/i18n';
import { NextIntlClientProvider } from 'next-intl';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./trip-actions', () => ({ ensureTripShare: vi.fn() }));

import { celebrateStamps, earnedKeys, StampCelebrationView } from './stamp-celebration';

const TRIP = { id: '0193c0a8-7b1e-7c4a-9e2f-3d5a6b7c8d99', title: 'Portugal' };

afterEach(() => vi.unstubAllGlobals());

describe('earnedKeys', () => {
  it('keeps only known stamps, in display order', () => {
    expect(earnedKeys(['ready', 'stays', 'nonsense', 'dest'])).toEqual(['dest', 'stays', 'ready']);
    // An older API (mid-deploy) sends nothing: nothing to celebrate.
    expect(earnedKeys(undefined)).toEqual([]);
  });
});

describe('celebrateStamps', () => {
  it('tells the frame which stamps a change earned, and does nothing without one', () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', { dispatchEvent });
    vi.stubGlobal(
      'CustomEvent',
      class {
        constructor(
          public type: string,
          public init: { detail: unknown },
        ) {}
      },
    );
    expect(celebrateStamps([], TRIP)).toBe(false);
    expect(celebrateStamps(['budget'], TRIP)).toBe(true);
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    expect(dispatchEvent.mock.calls[0]![0].init.detail).toEqual({ keys: ['budget'], trip: TRIP });
  });
});

describe.each(SUPPORTED_LOCALES)('the celebration (%s)', (locale) => {
  const copy = catalogs[locale].listsPage;
  const render = (left: number) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="UTC">
        <StampCelebrationView
          current={{ key: 'stays', trip: TRIP }}
          left={left}
          onContinue={() => undefined}
          onPassport={() => undefined}
        />
      </NextIntlClientProvider>,
    );

  it('is a labelled modal dialog with Continue and See passport, and a live line that names the stamp', () => {
    const html = render(0);
    const stamp = catalogs[locale].milestones.stays;
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="celebration-title"');
    expect(html).toMatch(/role="status" aria-live="polite">[^<]*/);
    expect(html).toContain(copy.celebrationLive.replace('{name}', stamp));
    expect(html).toContain(copy.continue);
    expect(html).toContain(copy.seePassport);
    expect(html).not.toMatch(/listsPage\.[a-zA-Z]+/);
  });

  it('says how many more stamps wait', () => {
    const more = locale === 'en' ? '2 more stamps are waiting.' : 'Mais 2 carimbos te esperam.';
    expect(render(2)).toContain(more);
    expect(render(0)).not.toContain(more);
  });

  it('shows only the live line while nothing is queued', () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale={locale} messages={catalogs[locale]} timeZone="UTC">
        <StampCelebrationView
          current={null}
          left={0}
          onContinue={() => undefined}
          onPassport={() => undefined}
        />
      </NextIntlClientProvider>,
    );
    expect(html).not.toContain('role="dialog"');
    expect(html).toContain('aria-live="polite"');
  });
});

import { formatMoney } from '@globetrot/domain';
import { ImageResponse } from 'next/og';
import { getTranslations } from 'next-intl/server';
import { WORLD, WORLD_HEIGHT } from '../../lib/projection';
import { worldCountryPaths } from '../../lib/world-map';
import { BrandLockup } from '../brand-mark';
import { cityName, REACH_FILL, reachAnswer } from './answer';
import { REACH_LOCALE, readReachQuery, type ReachLanguage } from './query';
import { reachHeadline } from './reach-page';

/**
 * The answer as a picture: the coloured map and the page's own sentence, 1200×630 for link previews or, with
 * `?story=1`, 1080×1920 for stories.
 */
export async function reachImage(request: Request, language: ReachLanguage) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const query = readReachQuery(params, language);
  const locale = REACH_LOCALE[language];
  const t = await getTranslations({ locale, namespace: 'reach' });
  const answer = reachAnswer(query);
  const headline = await reachHeadline(query, answer);
  const story = params.story === '1';
  const size = story ? { width: 1080, height: 1920 } : { width: 1200, height: 630 };
  const mapWidth = story ? 1040 : 640;
  const saved =
    query.saved.amountMinor > 0n
      ? t('imageSaved', { amount: formatMoney(query.saved, locale, { precision: 'whole' }) })
      : '';
  // One picture inside the picture: the renderer lays out a single image faster than 170 shapes.
  const paths = worldCountryPaths()
    .map(({ iso, d }) => {
      const fill = REACH_FILL[answer.byCountry.get(iso)?.reach ?? 'none'];
      return `<path fill="${fill}" stroke="#ffffff" stroke-width="0.6" d="${d}"/>`;
    })
    .join('');
  const map = `data:image/svg+xml;base64,${Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WORLD.width} ${WORLD_HEIGHT}">${paths}</svg>`,
  ).toString('base64')}`;
  const picture = (
    // eslint-disable-next-line @next/next/no-img-element -- drawn into the picture, not onto a page
    <img
      src={map}
      alt=""
      width={mapWidth}
      height={Math.round((mapWidth * WORLD_HEIGHT) / WORLD.width)}
    />
  );
  const words = (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: story ? 32 : 18,
        ...(story ? {} : { flex: 1 }),
      }}
    >
      <div style={{ display: 'flex', fontSize: story ? 78 : 42, fontWeight: 800, lineHeight: 1.1 }}>
        {headline}
      </div>
      <div style={{ display: 'flex', fontSize: story ? 36 : 22, color: '#4f545a' }}>
        {t('imageBasis', { city: cityName(query), days: query.days })}
      </div>
      {saved ? (
        <div style={{ display: 'flex', fontSize: story ? 36 : 22, color: '#4f545a' }}>{saved}</div>
      ) : null}
    </div>
  );

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: story ? '120px 72px' : 48,
        background: '#ffffff',
        color: '#1c1c1e',
        fontFamily: 'sans-serif',
      }}
    >
      <BrandLockup fontSize={story ? 48 : 30} color="#1c1c1e" />
      {story ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 72 }}>
          {words}
          <div style={{ display: 'flex', marginLeft: -52 }}>{picture}</div>
        </div>
      ) : (
        <div style={{ display: 'flex', alignItems: 'center', gap: 32 }}>
          {words}
          {picture}
        </div>
      )}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: story ? 40 : 24,
          fontWeight: 700,
        }}
      >
        <span style={{ color: '#d63f24' }}>{t('imageAsk')}</span>
        {story ? null : <span>globetrot.com.br</span>}
      </div>
      {story ? (
        <div style={{ display: 'flex', fontSize: 36, color: '#4f545a' }}>globetrot.com.br</div>
      ) : null}
    </div>,
    // The months move with the calendar, so a picture is kept for a day at most.
    { ...size, headers: { 'Cache-Control': 'public, max-age=86400' } },
  );
}

import { getTranslations } from 'next-intl/server';
import {
  bothLanguages,
  originTotals,
  PRESALES_LOCALES,
  PRESALES_WEEKS,
  share,
  type OriginRow,
  type Presales,
  type PresalesLocale,
  type PresalesWeek,
} from '../../../../lib/presales';
import styles from './metrics.module.css';

type Counts = Record<string, number>;
type TwoWeeks = Record<PresalesWeek, Record<PresalesLocale, Counts>>;

/** One line of a table: a count, and optionally the count it is a share of (same week, same language). */
interface Line {
  readonly label: string;
  readonly source: TwoWeeks;
  readonly field: string;
  readonly of?: string;
}

type Translate = Awaited<ReturnType<typeof getTranslations<'adminMetrics'>>>;

function cell(t: Translate, part: number, whole?: number) {
  if (whole === undefined) return String(part);
  const pct = share(part, whole);
  return pct === null ? `${part} (—)` : t('presales.shareOf', { count: part, pct });
}

/** A table with a column per week and language, plus each week's total. */
function WeekTable({ t, caption, lines }: { t: Translate; caption: string; lines: Line[] }) {
  const columns: { week: PresalesWeek; locale: PresalesLocale | 'total' }[] =
    PRESALES_WEEKS.flatMap((week) =>
      (['total', ...PRESALES_LOCALES] as const).map((locale) => ({ week, locale })),
    );
  const value = (line: Line, week: PresalesWeek, locale: PresalesLocale | 'total') => {
    const counts = line.source[week];
    if (locale === 'total') {
      return cell(
        t,
        bothLanguages(counts, line.field),
        line.of === undefined ? undefined : bothLanguages(counts, line.of),
      );
    }
    const own = counts[locale];
    return cell(t, own[line.field] ?? 0, line.of === undefined ? undefined : (own[line.of] ?? 0));
  };
  return (
    <div className={styles.tableScroll} role="region" aria-label={caption} tabIndex={0}>
      <table className={styles.table}>
        <caption>{caption}</caption>
        <colgroup />
        <colgroup span={3} />
        <colgroup span={3} />
        <thead>
          <tr>
            <th scope="col" rowSpan={2}>
              {t('presales.measure')}
            </th>
            {PRESALES_WEEKS.map((week) => (
              <th key={week} scope="colgroup" colSpan={3}>
                {t(`presales.${week}`)}
              </th>
            ))}
          </tr>
          <tr>
            {columns.map(({ week, locale }) => (
              <th key={`${week}-${locale}`} scope="col">
                {t(`presales.locale.${locale}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.label}>
              <th scope="row">{line.label}</th>
              {columns.map(({ week, locale }) => (
                <td key={`${week}-${locale}`}>{value(line, week, locale)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Confirmed leads and sign-ups per origin group, over both languages. */
function OriginTable({ t, caption, rows }: { t: Translate; caption: string; rows: OriginRow[] }) {
  if (rows.length === 0) {
    return (
      <section aria-label={caption}>
        <h3 className={styles.subTitle}>{caption}</h3>
        <p className={styles.note}>{t('presales.originEmpty')}</p>
      </section>
    );
  }
  return (
    <div className={styles.tableScroll} role="region" aria-label={caption} tabIndex={0}>
      <table className={styles.table}>
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t('presales.originValue')}</th>
            {PRESALES_WEEKS.flatMap((week) => [
              <th key={`${week}-leads`} scope="col">
                {t('presales.originLeads', { week: t(`presales.${week}`) })}
              </th>,
              <th key={`${week}-signups`} scope="col">
                {t('presales.originSignups', { week: t(`presales.${week}`) })}
              </th>,
            ])}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.value ?? ''}>
              <th scope="row">{row.value ?? t('presales.originNone')}</th>
              {PRESALES_WEEKS.flatMap((week) => {
                const totals = originTotals(row, week);
                return [
                  <td key={`${week}-leads`}>{totals.leads}</td>,
                  <td key={`${week}-signups`}>{totals.signups}</td>,
                ];
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * The pre-sales counts (#202): the last 7 days and the 7 before, by language, without the team's and test
 * accounts. Tables, so a screen reader reads each number with its row and column.
 */
export async function PresalesSection({ presales }: { presales: Presales }) {
  const t = await getTranslations('adminMetrics');
  const p = (key: string) => t(`presales.${key}` as Parameters<Translate>[0]);
  const tables: { caption: string; lines: Line[] }[] = [
    {
      caption: p('leadsTitle'),
      lines: [
        { label: p('confirmedLeads'), source: presales.leads, field: 'confirmed' },
        { label: p('pendingLeads'), source: presales.leads, field: 'pending' },
        { label: p('unsubscribed'), source: presales.leads, field: 'unsubscribed' },
      ],
    },
    {
      caption: p('signupsTitle'),
      lines: [
        { label: p('signups'), source: presales.signups, field: 'total' },
        { label: p('confirmedEmail'), source: presales.signups, field: 'confirmed', of: 'total' },
      ],
    },
    {
      caption: p('activationTitle'),
      lines: [
        { label: p('measurable'), source: presales.activation, field: 'measurable' },
        {
          label: p('activated'),
          source: presales.activation,
          field: 'activated',
          of: 'measurable',
        },
        { label: p('notYetMeasurable'), source: presales.activation, field: 'notYetMeasurable' },
      ],
    },
    {
      caption: p('planningTitle'),
      lines: [
        { label: p('tripsCreated'), source: presales.planningIntent, field: 'trips' },
        { label: p('withPlan'), source: presales.planningIntent, field: 'withPlan', of: 'trips' },
      ],
    },
    {
      caption: p('returnTitle'),
      lines: [
        { label: p('returnCohort'), source: presales.weekOneReturn, field: 'cohort' },
        { label: p('returned'), source: presales.weekOneReturn, field: 'returned', of: 'cohort' },
      ],
    },
  ];
  return (
    <section className={styles.presales} aria-labelledby="presales-title">
      <h2 id="presales-title">{p('title')}</h2>
      <p className={styles.note}>{p('note')}</p>
      {tables.map((table) => (
        <WeekTable key={table.caption} t={t} caption={table.caption} lines={table.lines} />
      ))}
      <h3 className={styles.subTitle}>{p('originTitle')}</h3>
      <OriginTable t={t} caption={p('utmSource')} rows={presales.byOrigin.utmSource} />
      <OriginTable t={t} caption={p('referrerDomain')} rows={presales.byOrigin.referrerDomain} />
    </section>
  );
}

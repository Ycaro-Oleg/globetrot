/**
 * The Budget's charts, like the web's money panel (ADR-0036), drawn with react-native-svg from the same numbers
 * (`savingsSeries`, `categoryRows`, `statusRows` in `@globetrot/client-core`):
 * - how the savings grow: the real balance from the weekly check-ins, then the monthly plan, against the trip total;
 * - where the money goes: a bar per category with its amount and share;
 * - how much is settled: one bar split by status, each part with its glyph and word (never colour alone).
 * Each chart has a text summary for screen readers. The web's strings (`money`).
 */
import {
  categoryRows,
  niceCeil,
  savingsSeries,
  statusRows,
  type BudgetMoney,
  type SavingsHistory,
} from '@globetrot/client-core';
import { formatLocalDate, type SupportedLocale } from '@globetrot/i18n';
import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Path, Polyline } from 'react-native-svg';
import { useTranslations } from 'use-intl';
import { useTheme } from '../lib/theme';
import { Card } from './states';
import { Text } from './text';

export const STATUS_GLYPH = { paid: '●', confirmed: '✓', estimate: '≈', unknown: '?' } as const;

type Format = (value: number) => string;

const HEIGHT = 160;
const PAD = 8;

/** The x of a day between the first and the last day of the chart. */
const timeScale = (first: string, last: string, width: number) => {
  const start = Date.parse(first);
  const span = Math.max(1, Date.parse(last) - start);
  return (date: string) => PAD + ((Date.parse(date) - start) / span) * (width - PAD * 2);
};

export function SavingsChart({
  history,
  budget,
  today,
  locale,
  money,
}: {
  history: SavingsHistory;
  budget: BudgetMoney;
  today: string;
  locale: SupportedLocale;
  money: Format;
}) {
  const t = useTranslations('money');
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const { points, goal } = savingsSeries(history, budget, today);
  const first = points[0]!;
  const last = points.at(-1)!;
  const now = points.find((p) => p.saved !== null && p.plan !== null);
  const planEnd = [...points].reverse().find((p) => p.plan !== null && p.saved === null);
  const hasPlan = Boolean(planEnd);
  const date = (iso: string) =>
    formatLocalDate(iso, locale, { day: 'numeric', month: 'short', year: 'numeric' });
  const summary =
    planEnd && planEnd.plan! >= goal
      ? t('savingsSummary', {
          saved: money(now?.saved ?? 0),
          goal: money(goal),
          date: date(planEnd.date),
        })
      : t('savingsSummaryNoPlan', { saved: money(now?.saved ?? 0), goal: money(goal) });
  const top = niceCeil(Math.max(goal, ...points.map((p) => p.plan ?? p.saved ?? 0)) * 1.05);
  const x = timeScale(first.date, last.date, width);
  const y = (value: number) => PAD + (1 - value / top) * (HEIGHT - PAD * 2);
  const line = (key: 'saved' | 'plan') =>
    points
      .filter((p) => p[key] !== null)
      .map((p) => `${x(p.date).toFixed(1)},${y(p[key]!).toFixed(1)}`)
      .join(' ');
  const savedPoints = points.filter((p) => p.saved !== null);
  const area =
    savedPoints.length > 1
      ? `M${x(savedPoints[0]!.date)},${y(0)} ` +
        savedPoints.map((p) => `L${x(p.date)},${y(p.saved!)}`).join(' ') +
        ` L${x(savedPoints.at(-1)!.date)},${y(0)} Z`
      : null;

  return (
    <Card>
      <Text variant="heading" accessibilityRole="header">
        {t('savingsChart')}
      </Text>
      <Text variant="body">{summary}</Text>
      <View
        accessible
        accessibilityLabel={`${t('savingsChart')}. ${summary} ${t('legendGoal')}: ${money(goal)}.`}
        onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: HEIGHT }}
      >
        {width > 0 ? (
          <Svg width={width} height={HEIGHT}>
            {[0.25, 0.5, 0.75].map((share) => (
              <Line
                key={share}
                x1={PAD}
                x2={width - PAD}
                y1={y(top * share)}
                y2={y(top * share)}
                stroke={theme.color.outline}
                strokeWidth={1}
              />
            ))}
            <Line
              x1={PAD}
              x2={width - PAD}
              y1={y(goal)}
              y2={y(goal)}
              stroke={theme.color.text}
              strokeWidth={1.5}
              strokeDasharray="2 4"
            />
            {area ? <Path d={area} fill={theme.color.savings} fillOpacity={0.16} /> : null}
            {savedPoints.length > 0 ? (
              <Polyline
                points={line('saved')}
                fill="none"
                stroke={theme.color.savings}
                strokeWidth={3}
                strokeLinejoin="round"
              />
            ) : null}
            {hasPlan ? (
              <Polyline
                points={line('plan')}
                fill="none"
                stroke={theme.color.airmailDeep}
                strokeWidth={2.5}
                strokeDasharray="6 5"
                strokeLinejoin="round"
              />
            ) : null}
          </Svg>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="caption" tone="secondary">
          {date(first.date)}
        </Text>
        <Text variant="caption" tone="secondary">
          {date(last.date)}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
        <Legend swatch={<Swatch color={theme.color.savings} />} label={t('legendSaved')} />
        {hasPlan ? (
          <Legend
            swatch={<Swatch color={theme.color.airmailDeep} dashed />}
            label={t('legendPlan')}
          />
        ) : null}
        <Legend
          swatch={<Swatch color={theme.color.text} dashed thin />}
          label={`${t('legendGoal')}: ${money(goal)}`}
        />
      </View>
      {hasPlan && planEnd!.plan! < goal ? (
        <Text variant="caption" tone="secondary">
          {t('planShort')}
        </Text>
      ) : null}
    </Card>
  );
}

function Swatch({ color, dashed, thin }: { color: string; dashed?: boolean; thin?: boolean }) {
  return (
    <Svg width={22} height={10}>
      <Line
        x1={1}
        x2={21}
        y1={5}
        y2={5}
        stroke={color}
        strokeWidth={thin ? 1.5 : 3}
        strokeDasharray={dashed ? (thin ? '2 3' : '5 3') : undefined}
      />
    </Svg>
  );
}

function Legend({ swatch, label }: { swatch: React.ReactNode; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {swatch}
      <Text variant="caption" tone="secondary" style={{ flexShrink: 1 }}>
        {label}
      </Text>
    </View>
  );
}

export function CategoryBars({
  budget,
  money,
  percent,
  categoryLabel,
}: {
  budget: BudgetMoney;
  money: Format;
  percent: Format;
  categoryLabel: (category: string) => string;
}) {
  const t = useTranslations('money');
  const theme = useTheme();
  const rows = categoryRows(budget);
  const largest = rows[0]?.amount ?? 0;
  return (
    <Card>
      <Text variant="heading" accessibilityRole="header">
        {t('byCategory')}
      </Text>
      {rows.length === 0 ? (
        <Text variant="body" tone="secondary">
          {t('noCategories')}
        </Text>
      ) : null}
      {rows.map((row) => (
        <View
          key={row.category}
          accessible
          accessibilityLabel={`${categoryLabel(row.category)}: ${money(row.amount)}, ${percent(row.share)}`}
          style={{ gap: 4 }}
        >
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text variant="body" style={{ flex: 1 }}>
              {categoryLabel(row.category)}
            </Text>
            <Text variant="bodyStrong">{money(row.amount)}</Text>
            <Text variant="caption" tone="secondary" style={{ minWidth: 40, textAlign: 'right' }}>
              {percent(row.share)}
            </Text>
          </View>
          <View style={{ height: 10, borderRadius: 5, backgroundColor: theme.color.track }}>
            <View
              style={{
                height: 10,
                borderRadius: 5,
                width: `${largest > 0 ? Math.max(2, (row.amount / largest) * 100) : 0}%`,
                backgroundColor: theme.color.airmailDeep,
              }}
            />
          </View>
        </View>
      ))}
    </Card>
  );
}

export function StatusBar({
  budget,
  money,
  statusLabel,
  estimateNote,
}: {
  budget: BudgetMoney;
  money: Format;
  statusLabel: (status: string) => string;
  estimateNote: string;
}) {
  const t = useTranslations('money');
  const theme = useTheme();
  const rows = statusRows(budget).filter((row) => row.amount > 0);
  if (rows.length === 0) return null;
  const color = {
    paid: theme.color.savings,
    confirmed: theme.color.airmailDeep,
    estimate: theme.color.warning,
    unknown: theme.color.textTertiary,
  } as const;
  return (
    <Card>
      <Text variant="heading" accessibilityRole="header">
        {t('byStatus')}
      </Text>
      <View
        accessible
        accessibilityLabel={`${t('byStatus')}. ${rows
          .map((row) => `${statusLabel(row.status)}: ${money(row.amount)}`)
          .join(', ')}`}
        style={{ flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', gap: 2 }}
      >
        {rows.map((row) => (
          <View key={row.status} style={{ flex: row.share, backgroundColor: color[row.status] }} />
        ))}
      </View>
      {rows.map((row) => (
        <View
          key={row.status}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
        >
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View
              style={{
                width: 18,
                height: 18,
                borderRadius: 9,
                backgroundColor: color[row.status],
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text
                variant="caption"
                tone="onPrimary"
                // Inside an 18 dp dot: the word next to it is what grows.
                maxFontSizeMultiplier={1}
                style={{ fontSize: 11, lineHeight: 14 }}
              >
                {STATUS_GLYPH[row.status]}
              </Text>
            </View>
            <Text variant="body" style={{ flexShrink: 1 }}>
              {statusLabel(row.status)}
            </Text>
          </View>
          <Text variant="bodyStrong">{money(row.amount)}</Text>
        </View>
      ))}
      {rows.some((row) => row.status === 'estimate') ? (
        <Text variant="caption" tone="tertiary">
          {estimateNote}
        </Text>
      ) : null}
    </Card>
  );
}

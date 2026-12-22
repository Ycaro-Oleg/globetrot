import { formatMoney, fromDecimal } from '@globetrot/domain';
import { View } from 'react-native';
import { useTranslations } from 'use-intl';
import { useLocale } from '../lib/i18n';
import { groupByDay, type Change, type ChangeGroup, type Proposal } from '../lib/pip';
import { useTheme } from '../lib/theme';
import { Icon } from './icon';
import { PressableScale } from './pressable-scale';
import { Card } from './states';
import { Text } from './text';

/**
 * One of Pip's answers: what the person asked, the summary and every change with its reason and amount, by day when it
 * plans days. While it waits, each change is a box to tick; after that the boxes show what was applied.
 */
export function ProposalCard({
  proposal,
  picked,
  onToggle,
  stops,
  busy,
  children,
}: {
  proposal: Proposal;
  picked: ReadonlySet<number>;
  onToggle: (index: number) => void;
  stops: readonly { readonly id: string; readonly name: string }[];
  busy: boolean;
  /** What can be done with the answer, at its foot. */
  children?: React.ReactNode;
}) {
  const t = useTranslations('pipPage');
  const theme = useTheme();
  const { locale } = useLocale();
  const names = new Map(stops.map((stop) => [stop.id, stop.name]));
  const stopName = (id: string | null) =>
    id === null ? t('noDay') : (names.get(id) ?? t('newStop'));
  const money = (amount: string) =>
    formatMoney(fromDecimal(amount, proposal.currency), locale, { precision: 'whole' });

  const label = (change: Change): string => {
    switch (change.kind) {
      case 'addStop':
        return t('change.addStop', { name: change.name, nights: change.nights });
      case 'removeStop':
        return t('change.removeStop', { stop: stopName(change.stopId) });
      case 'setNights':
        return t('change.setNights', { stop: stopName(change.stopId), nights: change.nights });
      case 'reorder':
        return t('change.reorder', { order: change.order.map(stopName).join(' → ') });
      case 'addPlace':
        // Under its day's heading, which says the day and the stop.
        return change.day === null
          ? t('change.addPlace', { name: change.name, stop: stopName(change.stopId) })
          : change.name;
      case 'addSpot':
        return t('change.addSpot', { name: change.name, stop: stopName(change.stopId) });
      case 'addChecklistItem':
        return t('change.addChecklistItem', {
          group: t(`groups.${change.group}`),
          label: change.label,
        });
      case 'addExpense':
        return t('change.addExpense', { description: change.description });
      case 'setMonthly':
        return t('change.setMonthly', { amount: money(change.amount) });
    }
  };
  const heading = ({ day, entries }: ChangeGroup) => {
    if (day === null) return t('otherChanges');
    const at = new Set(
      entries.map(({ change }) => (change.kind === 'addPlace' ? stopName(change.stopId) : '')),
    );
    return t('dayHeading', { day, stop: [...at].join(', ') });
  };

  const waiting = proposal.status === 'proposed';
  const groups = groupByDay(proposal.changes);
  const byDay = groups.some((group) => group.day !== null);

  return (
    <Card>
      <Text variant="caption" tone="secondary">
        {t('youAsked')} “{proposal.request}”
      </Text>
      <Text variant="heading" accessibilityRole="header">
        {proposal.summary || t('noSummary')}
      </Text>
      {proposal.changes.length === 0 ? (
        <Text variant="body" tone="secondary">
          {t('noChanges')}
        </Text>
      ) : null}
      {groups.map((group) => (
        <View key={group.day ?? 'other'}>
          {byDay ? (
            <Text
              variant="label"
              tone="secondary"
              accessibilityRole="header"
              style={{ marginTop: 6, marginBottom: 2 }}
            >
              {heading(group)}
            </Text>
          ) : null}
          {group.entries.map(({ change, index }) => {
            const on = waiting ? picked.has(index) : proposal.applied.includes(index);
            const text = label(change);
            const amount =
              change.kind === 'addExpense' ? `≈ ${money(change.amount)} · ${t('estimate')}` : null;
            return (
              <PressableScale
                key={index}
                disabled={!waiting || busy}
                haptic="selection"
                accessibilityRole="checkbox"
                accessibilityLabel={[text, amount, change.reason].filter(Boolean).join(', ')}
                accessibilityState={{ checked: on, disabled: !waiting }}
                onPress={() => onToggle(index)}
                style={{ flexDirection: 'row', gap: 12, minHeight: 48, paddingVertical: 8 }}
              >
                <View
                  style={{
                    width: 26,
                    height: 26,
                    marginTop: 1,
                    borderRadius: 8,
                    borderWidth: 2,
                    borderColor: on ? theme.color.primary : theme.color.textTertiary,
                    backgroundColor: on ? theme.color.primary : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {on ? (
                    <Icon name="check" size={16} strokeWidth={3} color={theme.color.onPrimary} />
                  ) : null}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong" tone={on || waiting ? 'primary' : 'secondary'}>
                    {text}
                  </Text>
                  {amount ? <Text variant="label">{amount}</Text> : null}
                  {change.reason ? (
                    <Text variant="caption" tone="secondary">
                      {change.reason}
                    </Text>
                  ) : null}
                </View>
              </PressableScale>
            );
          })}
        </View>
      ))}
      <Text variant="caption" tone="secondary">
        {t('disclaimer')}
      </Text>
      {children}
    </Card>
  );
}

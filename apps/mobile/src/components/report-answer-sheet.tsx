/**
 * "Report this answer" (Google Play asks for it wherever an app shows generated content): why, and a note if the
 * person wants, sent to the team. What goes wrong is said here, because a snackbar would be under the sheet.
 */
import { PIP_REPORT_NOTE_MAX, PIP_REPORT_REASONS, type PipReportReason } from '@globetrot/domain';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { useSession } from '../lib/session';
import { useAction } from '../lib/use-action';
import { Button } from './button';
import { ChoiceList } from './choice-list';
import { FieldError } from './screen';
import { Sheet } from './sheet';
import { Text } from './text';
import { TextField } from './text-field';

export function ReportAnswerSheet({
  proposalId,
  onClose,
  onSent,
}: {
  /** The answer being reported; null keeps the sheet closed. */
  proposalId: string | null;
  onClose: () => void;
  onSent: (proposalId: string) => void;
}) {
  const t = useTranslations('mobile.pip');
  const tc = useTranslations('mobile.common');
  const { api } = useSession();
  const { busy, run } = useAction();
  const [reason, setReason] = useState<PipReportReason | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setReason(null);
    setNote('');
    setError(null);
    onClose();
  };
  const send = async () => {
    if (!proposalId || !reason) return;
    setError(null);
    const result = await run(
      'report',
      () =>
        api.POST('/v1/pip/proposals/{proposalId}/report', {
          params: { path: { proposalId } },
          body: { reason, ...(note.trim() ? { note: note.trim() } : {}) },
        }),
      { quiet: true },
    );
    if (!result.ok) return setError(tc(result.code ? 'error' : 'offline'));
    onSent(proposalId);
    close();
  };

  return (
    <Sheet
      open={proposalId !== null}
      onClose={close}
      title={t('report')}
      footer={
        <Button
          label={t('send')}
          onPress={() => void send()}
          busy={busy !== null}
          disabled={!reason}
        />
      }
    >
      <Text variant="body" tone="secondary">
        {t('reportBody')}
      </Text>
      <ChoiceList
        label={t('reasonLabel')}
        options={PIP_REPORT_REASONS.map((value) => ({ value, label: t(`reasons.${value}`) }))}
        value={reason}
        onChange={setReason}
      />
      <TextField
        label={t('note')}
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={PIP_REPORT_NOTE_MAX}
      />
      <FieldError message={error} />
    </Sheet>
  );
}

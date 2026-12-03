'use server';

import { revalidatePath } from 'next/cache';
import {
  CHECKLIST_GROUPS,
  type ChecklistGroup,
  CHECKLIST_LABEL_MAX_LENGTH,
  type DepartureStepKey,
} from '@globetrot/domain';
import { actionApiClient } from '../../../lib/action-client';

/** "I set this aside this week". Whether it saved, and the stamps it earned for the first time. */
export async function checkIn(
  tripId: string,
  amount: string,
): Promise<{ ok: boolean; stampsEarned: readonly string[] }> {
  const client = await actionApiClient();
  if (!client || !tripId || !/^\d{1,12}([.,]\d{1,2})?$/.test(amount.trim())) {
    return { ok: false, stampsEarned: [] };
  }
  const { data } = await client.POST('/v1/trips/{id}/checkin', {
    params: { path: { id: tripId } },
    body: { amount: amount.trim().replace(',', '.') },
  });
  if (data) {
    revalidatePath('/app/today');
    revalidatePath('/app/budget');
  }
  return { ok: Boolean(data), stampsEarned: data?.stampsEarned ?? [] };
}

/** Marks a step until departure (ADR-0044) as done or not. `true` when it did. */
export async function setDepartureStep(
  tripId: string,
  step: DepartureStepKey,
  done: boolean,
): Promise<boolean> {
  const client = await actionApiClient();
  if (!client || !tripId) return false;
  const { data } = await client.PUT('/v1/trips/{id}/departure/{step}', {
    params: { path: { id: tripId, step } },
    body: { done },
  });
  if (data) revalidatePath('/app/trip');
  return Boolean(data);
}

/** Adds a phase's suggestion to the trip's checklist, in the person's language. `true` when it did. */
export async function addPhaseTask(
  tripId: string,
  group: ChecklistGroup,
  label: string,
): Promise<boolean> {
  const client = await actionApiClient();
  if (!client || !label.trim() || !CHECKLIST_GROUPS.includes(group)) return false;
  const { data } = await client.POST('/v1/trips/{id}/checklist', {
    params: { path: { id: tripId } },
    body: { items: [{ group, label: label.trim().slice(0, CHECKLIST_LABEL_MAX_LENGTH) }] },
  });
  return Boolean(data);
}

'use server';

import { revalidatePath } from 'next/cache';
import { getDb } from '@budgettrellis/database';
import {
  manualPublishKit,
  markPinFailed,
  markPinPublished,
  markPinsReady,
  planDailyQueue,
} from '@budgettrellis/services';
import { requireAdmin } from '@/lib/auth';

export async function planQueueAction(): Promise<{ message?: string; error?: string }> {
  await requireAdmin();
  try {
    const result = await planDailyQueue(new Date());
    revalidatePath('/admin/pins');
    revalidatePath('/admin');
    return { message: `Planned ${result.created} pins for today.` };
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Planning failed.' };
  }
}

export async function markPinsReadyAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const ids = formData.getAll('pinId').map(String).filter(Boolean);
  if (ids.length === 0) return;
  await markPinsReady(ids);
  revalidatePath('/admin/pins');
}

export async function markPinPublishedAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const pinId = String(formData.get('pinId'));
  const externalId = String(formData.get('externalId') ?? '').trim() || undefined;
  if (!pinId) return;
  await markPinPublished(pinId, externalId);
  revalidatePath('/admin/pins');
  revalidatePath('/admin');
}

export async function markPinFailedAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const pinId = String(formData.get('pinId'));
  const reason = String(formData.get('reason') ?? 'manual failure');
  if (!pinId) return;
  await markPinFailed(pinId, reason);
  revalidatePath('/admin/pins');
}

/** Assemble the copy-paste kit for manual Pinterest publishing. */
export async function getPublishKitAction(pinId: string) {
  await requireAdmin();
  return manualPublishKit(pinId);
}

export async function reschedulePinAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const pinId = String(formData.get('pinId'));
  const when = String(formData.get('scheduledFor') ?? '');
  if (!pinId || !when) return;
  const date = new Date(when);
  if (Number.isNaN(date.getTime())) return;
  await getDb().pin.update({
    where: { id: pinId },
    data: { scheduledFor: date, status: 'SCHEDULED' },
  });
  revalidatePath('/admin/pins');
}

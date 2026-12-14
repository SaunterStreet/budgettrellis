'use server';

import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { getDb } from '@budgettrellis/database';
import {
  reconcilePin,
  submitPin,
  syncBoardIds,
  pinterestDisconnect,
  type BoardSyncReport,
} from '@budgettrellis/services';

/**
 * Official-API publication actions. Every action is operator-triggered —
 * nothing here runs on a schedule or auto-publishes anything.
 */

export async function submitPinAction(pinId: string): Promise<{ ok: boolean; message: string }> {
  await requireAdmin();
  const result = await submitPin(pinId);
  await getDb()
    .auditLog.create({
      data: {
        action: `publishing.api_submit:${result.outcome}`,
        entityType: 'Pin',
        entityId: pinId,
      },
    })
    .catch(() => {});
  revalidatePath('/admin/publishing');
  revalidatePath('/admin/queue');
  const message =
    result.outcome === 'PUBLISHED'
      ? `Published on Pinterest (pin ${result.externalId}).`
      : result.outcome === 'ALREADY_PUBLISHED'
        ? `Already published (pin ${result.externalId}).`
        : result.outcome === 'UNCERTAIN'
          ? `Submission result uncertain (${result.reason}). Run Reconcile before any retry — BudgetTrellis will not re-POST blindly.`
          : result.outcome === 'FAILED'
            ? `Pinterest rejected the pin: ${result.reason}`
            : result.reason;
  return { ok: result.outcome === 'PUBLISHED' || result.outcome === 'ALREADY_PUBLISHED', message };
}

export async function reconcilePinAction(pinId: string): Promise<{ ok: boolean; message: string }> {
  await requireAdmin();
  const result = await reconcilePin(pinId);
  revalidatePath('/admin/publishing');
  revalidatePath('/admin/queue');
  const message =
    result.outcome === 'PUBLISHED'
      ? `Reconciled: the pin exists on Pinterest (id ${result.externalId}) — marked published, no duplicate created.`
      : result.outcome === 'ALREADY_PUBLISHED'
        ? `Already published (pin ${result.externalId}).`
        : result.outcome === 'NOT_FOUND_READY'
          ? `${result.reason} The pin is back to READY — it is now safe to submit again.`
          : `${result.reason} The pin stays UNCERTAIN; nothing was re-submitted.`;
  return { ok: result.outcome === 'PUBLISHED' || result.outcome === 'ALREADY_PUBLISHED', message };
}

export async function syncBoardsAction(): Promise<{
  ok: boolean;
  message: string;
  report?: BoardSyncReport;
}> {
  await requireAdmin();
  try {
    const report = await syncBoardIds();
    revalidatePath('/admin/publishing');
    revalidatePath('/admin/settings');
    return {
      ok: true,
      message: `Matched ${report.matched.length} board(s). Unmatched local: ${report.unmatchedLocal.length ? report.unmatchedLocal.join(', ') : 'none'}.`,
      report,
    };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : 'board sync failed' };
  }
}

export async function disconnectPinterestAction(): Promise<{ ok: boolean; message: string }> {
  await requireAdmin();
  await pinterestDisconnect();
  revalidatePath('/admin/settings');
  return { ok: true, message: 'Pinterest disconnected. Stored OAuth tokens were deleted.' };
}

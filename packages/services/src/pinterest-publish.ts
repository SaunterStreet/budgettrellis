/**
 * Pin publication via the official API (business loop: PUBLICATION
 * IDEMPOTENCY).
 *
 * Durable identity: the Pin row IS the operation identity. The state machine
 * guarantees no duplicate Pinterest submissions:
 *
 *   READY/SCHEDULED --claim--> SUBMITTING (submittedAt set, in a row lock)
 *     -> 201 + pin id       --> PUBLISHED (externalId persisted)
 *     -> timeout/5xx/network -> UNCERTAIN (a POST may or may not have landed)
 *        -> reconcile(): list recent pins, match by link URL (deterministic
 *           UTM identity). Found -> PUBLISHED. Not found -> back to READY
 *           (safe to resubmit — nothing was created).
 *     -> 4xx validation      -> FAILED (actionable reason; never retried
 *        blindly)
 *
 * A worker retry / deploy / crash can therefore never create a duplicate Pin:
 * SUBMITTING and UNCERTAIN states are never re-POSTed without reconciliation
 * first.
 */
import { getDb } from '@budgettrellis/database';
import { project as defaultProjectConfig, siteUrl } from '@budgettrellis/config';
import {
  PinterestApiError,
  createPin,
  listRecentPins,
  pinterestConnectionState,
} from './pinterest-client';

export type SubmitResult =
  | { outcome: 'PUBLISHED'; externalId: string }
  | { outcome: 'UNCERTAIN'; reason: string }
  | { outcome: 'FAILED'; reason: string }
  | { outcome: 'NOT_READY'; reason: string }
  | { outcome: 'ALREADY_PUBLISHED'; externalId: string };

/** Claim a pin for API submission. Returns false if another path owns it. */
async function claimForSubmission(pinId: string): Promise<boolean> {
  const db = getDb();
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Pin" WHERE id = ${pinId} FOR UPDATE`;
    const pin = await tx.pin.findUnique({
      where: { id: pinId },
      select: { status: true, externalId: true },
    });
    if (!pin) throw new Error('pin not found');
    if (pin.status === 'PUBLISHED') return false;
    if (pin.status === 'SUBMITTING' || pin.status === 'UNCERTAIN') return false;
    if (!['READY', 'SCHEDULED', 'NEEDS_ATTENTION'].includes(pin.status)) return false;
    await tx.pin.update({
      where: { id: pinId },
      data: { status: 'SUBMITTING', submittedAt: new Date() },
    });
    return true;
  });
}

function publicImageUrl(pin: { creative: { mediaAsset: { storageKey: string } | null } }): string {
  const key = pin.creative.mediaAsset?.storageKey;
  if (!key) throw new Error('creative has no rendered media asset');
  return `${siteUrl()}/media/${key}`;
}

/**
 * Submit one pin through the official API. NO blind re-POST: callers route
 * UNCERTAIN outcomes to reconcilePin before any retry.
 */
export async function submitPin(pinId: string): Promise<SubmitResult> {
  const db = getDb();
  const connection = await pinterestConnectionState();
  if (!connection.connected)
    return {
      outcome: 'NOT_READY',
      reason: 'Pinterest is not connected — complete OAuth or set a token in Settings',
    };

  const claimed = await claimForSubmission(pinId);
  if (!claimed) {
    const pin = await db.pin.findUniqueOrThrow({
      where: { id: pinId },
      select: { status: true, externalId: true },
    });
    if (pin.status === 'PUBLISHED' && pin.externalId)
      return { outcome: 'ALREADY_PUBLISHED', externalId: pin.externalId };
    return {
      outcome: 'NOT_READY',
      reason: `pin status ${pin.status} — reconcile before resubmitting`,
    };
  }

  // Full pre-publish validation (human approval + render + math + board +
  // published article) INSIDE the claimed state so a failure is actionable.
  const { validatePinReady } = await import('./publishing');
  const check = await validatePinReady(pinId);
  if (!check.ready) {
    await db.pin.update({
      where: { id: pinId },
      data: { status: 'READY', failedReason: check.issues.join('; ').slice(0, 500) },
    });
    return { outcome: 'NOT_READY', reason: check.issues.join('; ') };
  }

  const pin = await db.pin.findUniqueOrThrow({
    where: { id: pinId },
    include: { board: true, creative: { include: { mediaAsset: true } }, article: true },
  });
  if (!pin.board?.externalId) {
    await db.pin.update({
      where: { id: pinId },
      data: {
        status: 'READY',
        failedReason: 'board has no Pinterest board id — run Board sync in Publishing Station',
      },
    });
    return { outcome: 'NOT_READY', reason: 'board has no Pinterest board id (run Board sync)' };
  }

  try {
    const created = await createPin({
      boardId: pin.board.externalId,
      title: pin.overrideTitle ?? pin.title,
      description: pin.overrideDescription ?? pin.description,
      imageUrl: publicImageUrl(pin),
      link: pin.destinationUrl,
      altText: pin.altText,
    });
    await db.pin.update({
      where: { id: pinId },
      data: {
        status: 'PUBLISHED',
        publishedAt: new Date(),
        externalId: created.id,
        pinUrl: `https://www.pinterest.com/pin/${created.id}/`,
        failedReason: null,
      },
    });
    await db.auditLog.create({
      data: { action: 'pin.publish_api', entityType: 'Pin', entityId: pinId },
    });
    return { outcome: 'PUBLISHED', externalId: created.id };
  } catch (error) {
    if (error instanceof PinterestApiError) {
      if (error.transient || error.status === 0) {
        // Network/timeout/5xx/429 — the submission MAY have landed.
        await db.pin.update({
          where: { id: pinId },
          data: { status: 'UNCERTAIN', failedReason: error.message.slice(0, 500) },
        });
        return { outcome: 'UNCERTAIN', reason: error.message };
      }
      await db.pin.update({
        where: { id: pinId },
        data: { status: 'FAILED', failedReason: error.message.slice(0, 500) },
      });
      return { outcome: 'FAILED', reason: error.message };
    }
    const message = error instanceof Error ? error.message : 'unknown submission error';
    await db.pin.update({
      where: { id: pinId },
      data: { status: 'UNCERTAIN', failedReason: message.slice(0, 500) },
    });
    return { outcome: 'UNCERTAIN', reason: message };
  }
}

export type ReconcileResult =
  | { outcome: 'PUBLISHED'; externalId: string }
  | { outcome: 'NOT_FOUND_READY'; reason: string }
  | { outcome: 'STILL_UNCERTAIN'; reason: string }
  | { outcome: 'ALREADY_PUBLISHED'; externalId: string };

/**
 * Resolve an UNCERTAIN submission by matching the account's recent pins on
 * our deterministic destination URL. Never re-POSTs. Either we find the pin
 * (PUBLISHED + external id) or we prove it never landed (back to READY).
 */
export async function reconcilePin(pinId: string): Promise<ReconcileResult> {
  const db = getDb();
  const pin = await db.pin.findUniqueOrThrow({
    where: { id: pinId },
    select: { status: true, externalId: true, destinationUrl: true, publishedAt: true },
  });
  if (pin.status === 'PUBLISHED' && pin.externalId)
    return { outcome: 'ALREADY_PUBLISHED', externalId: pin.externalId };
  if (pin.status !== 'UNCERTAIN' && pin.status !== 'SUBMITTING') {
    return { outcome: 'STILL_UNCERTAIN', reason: `nothing to reconcile (status ${pin.status})` };
  }
  await db.pin.update({ where: { id: pinId }, data: { status: 'RECONCILING' } });
  try {
    const recent = await listRecentPins();
    const match = recent.find((p) => p.link === pin.destinationUrl);
    if (match) {
      await db.pin.update({
        where: { id: pinId },
        data: {
          status: 'PUBLISHED',
          publishedAt: pin.publishedAt ?? new Date(),
          externalId: match.id,
          pinUrl: `https://www.pinterest.com/pin/${match.id}/`,
          failedReason: null,
        },
      });
      await db.auditLog.create({
        data: { action: 'pin.reconciled', entityType: 'Pin', entityId: pinId },
      });
      return { outcome: 'PUBLISHED', externalId: match.id };
    }
    // Not among recent pins: the submission did not land — safe to resubmit.
    await db.pin.update({
      where: { id: pinId },
      data: { status: 'READY', failedReason: 'reconciled: submission never landed on Pinterest' },
    });
    return {
      outcome: 'NOT_FOUND_READY',
      reason: 'no recent Pinterest pin matches this destination URL',
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'reconciliation error';
    await db.pin.update({
      where: { id: pinId },
      data: { status: 'UNCERTAIN', failedReason: `reconcile failed: ${message}`.slice(0, 500) },
    });
    return { outcome: 'STILL_UNCERTAIN', reason: message };
  }
}

export interface BoardSyncReport {
  matched: { boardId: string; name: string; externalId: string }[];
  unmatchedLocal: string[];
  remoteOnly: string[];
}

/**
 * Sync board external ids: match local Board rows to the connected
 * account's boards by name (case-insensitive). Never creates Pinterest
 * boards — the operator owns board creation.
 */
export async function syncBoardIds(options: { dryRun?: boolean } = {}): Promise<BoardSyncReport> {
  const db = getDb();
  const { listBoards } = await import('./pinterest-client');
  const remote: { id: string; name: string }[] = [];
  let bookmark: string | null = null;
  do {
    const page = await listBoards(bookmark ?? undefined);
    remote.push(...page.boards.map((b) => ({ id: b.id, name: b.name })));
    bookmark = page.bookmark;
  } while (bookmark);

  const projectId = (
    await db.project.findFirstOrThrow({
      where: { key: defaultProjectConfig.key },
      select: { id: true },
    })
  ).id;
  const local = await db.board.findMany({ where: { projectId } });
  const matched: BoardSyncReport['matched'] = [];
  const unmatchedLocal: string[] = [];
  const matchedRemote = new Set<string>();
  for (const board of local) {
    const name = board.name.trim().toLowerCase();
    const candidates = remote.filter((r) => r.name.trim().toLowerCase() === name);
    const hit =
      candidates.length === 1 &&
      local.filter((b) => b.name.trim().toLowerCase() === name).length === 1
        ? candidates[0]
        : undefined;
    if (hit) {
      if (board.externalId && board.externalId !== hit.id) {
        unmatchedLocal.push(board.name);
        continue;
      }
      if (!options.dryRun && !board.externalId) {
        const changed = await db.board.updateMany({
          where: { id: board.id, externalId: null },
          data: { externalId: hit.id },
        });
        if (!changed.count) {
          unmatchedLocal.push(board.name);
          continue;
        }
      }
      matched.push({ boardId: board.id, name: board.name, externalId: hit.id });
      matchedRemote.add(hit.id);
    } else {
      unmatchedLocal.push(board.name);
    }
  }
  return {
    matched,
    unmatchedLocal,
    remoteOnly: remote.filter((r) => !matchedRemote.has(r.id)).map((r) => r.name),
  };
}

/** Publishable summary for the station (which pins could go out via API). */
export async function apiPublishableCount(): Promise<{
  ready: number;
  uncertain: number;
  missingBoardIds: number;
}> {
  const db = getDb();
  const [ready, uncertain, missingBoardIds] = await Promise.all([
    db.pin.count({ where: { status: { in: ['READY', 'SCHEDULED'] } } }),
    db.pin.count({ where: { status: { in: ['UNCERTAIN', 'SUBMITTING', 'RECONCILING'] } } }),
    db.pin.count({
      where: {
        status: { in: ['READY', 'SCHEDULED'] },
        board: { OR: [{ externalId: null }, { enabled: false }] },
      },
    }),
  ]);
  void defaultProjectConfig;
  return { ready, uncertain, missingBoardIds };
}

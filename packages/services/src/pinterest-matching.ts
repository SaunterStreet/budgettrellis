/**
 * Deterministic Pinterest Pin ↔ BudgetTrellis Pin matching (read-only on the
 * Pinterest side; the only write is persisting proven external ids).
 *
 * Evidence precedence (never title alone):
 *  1. an already-stored externalId / pinUrl (no-op);
 *  2. exact destination-URL match between the Pinterest pin's link and the
 *     BudgetTrellis Pin's destinationUrl;
 *  3. utm_content=<creativePublicId> in the remote link → the creative → the
 *     single unmatched local Pin for that creative.
 * Anything ambiguous or unmatched is reported, never guessed.
 */
import { getDb } from '@budgettrellis/database';
import { listRecentPins, type PinterestPinObject } from './pinterest-client';

export interface PinMatchOutcome {
  matched: { pinId: string; externalId: string; evidence: 'destination-url' | 'utm-content' }[];
  /** Remote pins whose link matches nothing locally. */
  unmatchedRemote: { externalId: string; title: string | null; link: string | null }[];
  /** Local pins whose stored externalId was absent from the fetched remote set. */
  possiblyDeleted: string[];
  /** Remote links that matched more than one local candidate. */
  ambiguous: number;
  remoteFetched: number;
}

function creativePublicId(link: string | null): string | undefined {
  if (!link) return undefined;
  try {
    const values = new URL(link).searchParams.getAll('utm_content');
    return values.length === 1 && /^[a-zA-Z0-9]{6,20}$/.test(values[0]!) ? values[0] : undefined;
  } catch {
    return undefined;
  }
}

/** Match and persist. Throws nothing on individual misses; a remote fetch
 * failure propagates to the caller (sync reports it without erasing data). */
export async function matchPinterestPins(
  opts: { dryRun?: boolean } = {},
): Promise<PinMatchOutcome> {
  const db = getDb();
  const local = await db.pin.findMany({
    select: {
      id: true,
      externalId: true,
      destinationUrl: true,
      pinUrl: true,
      creativeId: true,
      title: true,
    },
  });
  const remote = await listRecentPins(6);

  const byId = new Map(remote.map((p) => [p.id, p]));
  const outcome: PinMatchOutcome = {
    matched: [],
    unmatchedRemote: [],
    possiblyDeleted: [],
    ambiguous: 0,
    remoteFetched: remote.length,
  };

  // Local pins already carrying a remote id: verify presence (deletion check).
  for (const pin of local) {
    if (pin.externalId && !byId.has(pin.externalId)) outcome.possiblyDeleted.push(pin.externalId);
  }

  const pending = local.filter((p) => !p.externalId);
  if (pending.length === 0 || remote.length === 0) {
    for (const r of remote)
      if (!local.some((p) => p.externalId === r.id))
        outcome.unmatchedRemote.push({
          externalId: r.id,
          title: r.title ?? null,
          link: r.link ?? null,
        });
    return outcome;
  }

  const creatives = await db.creative.findMany({
    select: { id: true, publicId: true },
  });
  const creativeByPublicId = new Map(
    creatives.filter((c) => c.publicId).map((c) => [c.publicId!, c.id]),
  );

  const destKey = (url: string): string | null => {
    try {
      const u = new URL(url);
      if (!['http:', 'https:'].includes(u.protocol)) return null;
      u.hash = '';
      u.searchParams.sort();
      return u.href;
    } catch {
      return null;
    }
  };
  const sameHost = (left: string, right: string) => {
    try {
      return new URL(left).host === new URL(right).host;
    } catch {
      return false;
    }
  };
  const localByDest = new Map<string, typeof pending>();
  for (const pin of pending) {
    const key = destKey(pin.destinationUrl);
    if (key) localByDest.set(key, [...(localByDest.get(key) ?? []), pin]);
  }

  const claimed = new Set<string>();
  const matchOne = async (
    pin: (typeof pending)[number],
    remotePin: PinterestPinObject,
    evidence: 'destination-url' | 'utm-content',
  ) => {
    if (!opts.dryRun)
      await db.pin.update({
        where: { id: pin.id },
        data: {
          externalId: remotePin.id,
          pinUrl: `https://www.pinterest.com/pin/${remotePin.id}/`,
        },
      });
    outcome.matched.push({ pinId: pin.id, externalId: remotePin.id, evidence });
  };

  for (const remotePin of remote) {
    if (local.some((p) => p.externalId === remotePin.id)) continue; // already matched
    const link = remotePin.link ?? null;

    // Evidence 2: full URL with normalized query order. Preserve UTM identity
    // and path case: a shared article URL is not an exact creative match.
    if (link) {
      const key = destKey(link);
      const candidates = key ? (localByDest.get(key) ?? []) : [];
      const unclaimed = candidates.filter((c) => !claimed.has(c.id));
      if (unclaimed.length === 1) {
        claimed.add(unclaimed[0]!.id);
        await matchOne(unclaimed[0]!, remotePin, 'destination-url');
        continue;
      }
      if (unclaimed.length > 1) outcome.ambiguous++;
    }

    // Evidence 3: utm_content → creative publicId → the single local pin of
    // that creative still unmatched.
    const publicId = creativePublicId(link);
    if (publicId) {
      const creativeId = creativeByPublicId.get(publicId);
      if (creativeId) {
        const candidates = pending.filter(
          (p) =>
            p.creativeId === creativeId &&
            !claimed.has(p.id) &&
            link &&
            sameHost(link, p.destinationUrl),
        );
        if (candidates.length === 1) {
          claimed.add(candidates[0]!.id);
          await matchOne(candidates[0]!, remotePin, 'utm-content');
          continue;
        }
        if (candidates.length > 1) outcome.ambiguous++;
      }
    }

    outcome.unmatchedRemote.push({
      externalId: remotePin.id,
      title: remotePin.title ?? null,
      link,
    });
  }

  return outcome;
}

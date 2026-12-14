/**
 * Attribution (business loop Parts 2-3): stable public identities for
 * creatives, deterministic UTM destination URLs for Pins, and anonymous
 * first-party visit attribution events.
 *
 * Privacy rules: the only identifier is a random first-party cookie uuid —
 * no PII, no fingerprinting, no cross-site tracking. Events are idempotent
 * (unique anonId+event+path+day) and pruned after 180 days.
 */
import { randomBytes } from 'node:crypto';
import { getDb, Prisma } from '@budgettrellis/database';

export const UTM_CAMPAIGN = 'pinterest-organic';
export const ATTRIBUTION_COOKIE = 'bt_anon';
export const ATTRIBUTION_RETENTION_DAYS = 180;

/** Obvious-bot UA sniffing (best-effort exclusion, nothing adversarial). */
const BOT_UA =
  /(bot|crawler|spider|scraper|preview|lighthouse|headless|curl|wget|monitor|pingdom|uptime)/i;

/** Short stable PUBLIC creative id (base36, 10 chars, no sequential info). */
export function newCreativePublicId(): string {
  return randomBytes(8)
    .toString('base64url')
    .replace(/[-_]/g, '')
    .toLowerCase()
    .slice(0, 10)
    .padEnd(10, 'x');
}

/** Backfill a missing publicId on an existing creative (one read + one write). */
export async function ensureCreativePublicId(
  creativeId: string,
  tx?: Prisma.TransactionClient,
): Promise<string> {
  const db = tx ?? getDb();
  const row = await db.creative.findUniqueOrThrow({
    where: { id: creativeId },
    select: { publicId: true },
  });
  if (row.publicId) return row.publicId;
  const publicId = newCreativePublicId();
  // A uniqueness collision aborts PostgreSQL transactions unless isolated.
  if (tx) await tx.$executeRaw`SAVEPOINT creative_public_id`;
  try {
    const updated = await db.creative.update({ where: { id: creativeId }, data: { publicId } });
    if (tx) await tx.$executeRaw`RELEASE SAVEPOINT creative_public_id`;
    return updated.publicId ?? publicId;
  } catch (error) {
    if (tx) {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT creative_public_id`;
      await tx.$executeRaw`RELEASE SAVEPOINT creative_public_id`;
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return ensureCreativePublicId(creativeId, tx);
    }
    throw error;
  }
}

/**
 * Deterministic Pin destination URL with attribution parameters. The URL is
 * built once at Pin creation and persisted — a republished/retried Pin keeps
 * the exact same identity.
 */
export function pinDestinationUrl(input: {
  base: string;
  slug: string;
  creativePublicId: string;
  campaign?: string;
}): string {
  const base = input.base.replace(/\/$/, '');
  const params = new URLSearchParams({
    utm_source: 'pinterest',
    utm_medium: 'organic',
    utm_campaign: input.campaign ?? UTM_CAMPAIGN,
    utm_content: input.creativePublicId,
  });
  return `${base}/article/${input.slug}?${params.toString()}`;
}

export interface AttributionParams {
  source: string;
  medium?: string;
  campaign?: string;
  content?: string;
}

/** Parse Pinterest attribution from landing query params (strict allowlist). */
export function parseAttribution(params: URLSearchParams): AttributionParams | null {
  const source = (params.get('utm_source') ?? '').toLowerCase();
  if (source !== 'pinterest') return null;
  return {
    source: 'pinterest',
    medium: (params.get('utm_medium') ?? 'organic').toLowerCase().slice(0, 40),
    campaign: (params.get('utm_campaign') ?? '').slice(0, 60) || undefined,
    content: (params.get('utm_content') ?? '').slice(0, 40) || undefined,
  };
}

export interface RecordAttributionInput {
  projectId: string;
  anonId: string;
  event: 'LANDING' | 'ARTICLE_VIEW' | 'ENGAGED' | 'SCROLL_75';
  landingPath: string;
  attribution?: AttributionParams | null;
  articleId?: string | null;
  userAgent?: string | null;
  referrer?: string | null;
  secondsBucket?: number;
}

const dayOf = (at: Date): Date =>
  new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()));

/**
 * Record one anonymous attribution event. Idempotent by unique constraint;
 * obvious bots are skipped; ~1% of calls prune events past retention so the
 * table stays bounded without a separate cron.
 */
export async function recordAttributionEvent(
  input: RecordAttributionInput,
): Promise<{ recorded: boolean; reason?: string }> {
  if (input.userAgent && BOT_UA.test(input.userAgent)) return { recorded: false, reason: 'bot' };
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(input.anonId))
    return { recorded: false, reason: 'invalid anon id' };
  const db = getDb();
  const now = new Date();
  const referrerDomain = input.referrer
    ? (() => {
        try {
          return new URL(input.referrer).hostname.slice(0, 100);
        } catch {
          return null;
        }
      })()
    : null;
  try {
    await db.attributionEvent.create({
      data: {
        projectId: input.projectId,
        anonId: input.anonId,
        event: input.event,
        creativePublicId: input.attribution?.content ?? null,
        articleId: input.articleId ?? null,
        campaign: input.attribution?.campaign ?? null,
        medium: input.attribution?.medium ?? null,
        source: input.attribution?.source ?? 'pinterest',
        landingPath: input.landingPath.slice(0, 200),
        referrerDomain,
        secondsBucket: input.secondsBucket ?? null,
        day: dayOf(now),
        occurredAt: now,
      },
    });
  } catch (error) {
    if (
      (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') ||
      (error as { code?: string })?.code === 'P2002'
    ) {
      return { recorded: false, reason: 'duplicate' };
    }
    // Analytics must never break the visitor path.
    return { recorded: false, reason: 'storage error' };
  }
  if (Math.random() < 0.01) {
    const cutoff = dayOf(new Date(now.getTime() - ATTRIBUTION_RETENTION_DAYS * 86_400_000));
    await db.attributionEvent.deleteMany({ where: { day: { lt: cutoff } } }).catch(() => {});
  }
  return { recorded: true };
}

/** Resolve a creative by PUBLIC id (attribution join — never the DB id). */
export async function creativeIdByPublicId(publicId: string): Promise<string | null> {
  const row = await getDb().creative.findUnique({ where: { publicId }, select: { id: true } });
  return row?.id ?? null;
}

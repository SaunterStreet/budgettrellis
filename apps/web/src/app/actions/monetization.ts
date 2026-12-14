'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getDb, Prisma } from '@budgettrellis/database';
import { project } from '@budgettrellis/config';
import { requireAdmin } from '@/lib/auth';

const schema = z.object({
  enabled: z.boolean(),
  clientId: z
    .string()
    .regex(/^ca-pub-\d{10,20}$/)
    .or(z.literal('')),
  afterIntro: z
    .string()
    .regex(/^\d{8,20}$/)
    .or(z.literal('')),
  midContent: z
    .string()
    .regex(/^\d{8,20}$/)
    .or(z.literal('')),
  bottom: z
    .string()
    .regex(/^\d{8,20}$/)
    .or(z.literal('')),
  sidebar: z
    .string()
    .regex(/^\d{8,20}$/)
    .or(z.literal('')),
});

/** Typed monetization settings (I1–I4): AdSense-only, validated ids, no arbitrary scripts. */
export async function saveMonetizationAction(formData: FormData): Promise<{ error?: string }> {
  await requireAdmin();
  const parsed = schema.safeParse({
    enabled: formData.get('enabled') === 'on',
    clientId: String(formData.get('clientId') ?? '').trim(),
    afterIntro: String(formData.get('afterIntro') ?? '').trim(),
    midContent: String(formData.get('midContent') ?? '').trim(),
    bottom: String(formData.get('bottom') ?? '').trim(),
    sidebar: String(formData.get('sidebar') ?? '').trim(),
  });
  if (!parsed.success)
    return {
      error: 'AdSense client id must look like ca-pub-0123456789 and slots are digits only.',
    };
  const d = parsed.data;
  const enabled = d.enabled && d.clientId !== '';
  const db = getDb();
  const settings = await db.siteSetting.findFirstOrThrow({
    where: { project: { key: project.key } },
  });
  const current = (settings.config as Record<string, unknown>) ?? {};
  const ads = {
    enabled,
    provider: enabled ? 'adsense' : 'none',
    adsense: enabled
      ? {
          clientId: d.clientId,
          slots: {
            ARTICLE_AFTER_INTRO: d.afterIntro,
            ARTICLE_MID_CONTENT: d.midContent,
            ARTICLE_BOTTOM: d.bottom,
            SIDEBAR_DESKTOP: d.sidebar,
          },
        }
      : undefined,
  };
  await db.siteSetting.update({
    where: { id: settings.id },
    data: { config: { ...current, ads } as Prisma.InputJsonValue },
  });
  revalidatePath('/admin/settings');
  revalidatePath('/');
  return {};
}

// ---------------------------------------------------------------------------
// Business loop Parts 6-9: multi-provider monetization + measurement settings
// ---------------------------------------------------------------------------

const STATUSES = [
  'DISABLED',
  'CONFIGURED',
  'PENDING_APPROVAL',
  'ACTIVE',
  'PAUSED',
  'REJECTED',
] as const;
type Status = (typeof STATUSES)[number];
const PLACEMENTS = [
  'ARTICLE_AFTER_INTRO',
  'ARTICLE_MID_CONTENT',
  'ARTICLE_BOTTOM',
  'SIDEBAR_DESKTOP',
] as const;

function statusOf(v: FormDataEntryValue | null): Status {
  const s = String(v ?? 'DISABLED');
  return (STATUSES as readonly string[]).includes(s) ? (s as Status) : 'DISABLED';
}

/**
 * Typed multi-provider monetization config (Coinzilla / Adsterra / AdSense).
 * Statuses are explicit; ids are validated by format; nothing arbitrary is
 * stored. Rendering additionally requires status ACTIVE + valid ids.
 */
export async function saveMonetizationProvidersAction(
  formData: FormData,
): Promise<{ error?: string; message?: string }> {
  await requireAdmin();
  const coinzillaStatus = statusOf(formData.get('coinzillaStatus'));
  const adsterraStatus = statusOf(formData.get('adsterraStatus'));
  const adsenseStatus = statusOf(formData.get('adsenseStatus'));
  const monetagStatus = statusOf(formData.get('monetagStatus'));
  const monetagZone = String(formData.get('monetagZone') ?? '').trim();
  const monetagVerification = String(formData.get('monetagVerification') ?? '').trim();
  const monetagTagUrl = String(formData.get('monetagTagUrl') ?? '').trim();
  const monetagCspOrigins = String(formData.get('monetagCspOrigins') ?? '').trim();
  const monetagVignette = formData.get('monetagVignette') === 'on';
  const monetagInPagePush = formData.get('monetagInPagePush') === 'on';
  if (monetagZone && !/^\d{5,12}$/.test(monetagZone))
    return { error: 'Monetag zone id must be the numeric zone id from the Monetag dashboard.' };
  if (monetagVerification && !/^[a-f0-9]{16,64}$/i.test(monetagVerification))
    return {
      error: 'Monetag verification token must be the hex token from the Monetag dashboard.',
    };
  if (
    monetagTagUrl &&
    !/^https:\/\/[a-z0-9][a-z0-9-]{1,24}\.com\/tag\.min\.js$/.test(monetagTagUrl)
  )
    return {
      error: 'Monetag tag URL must be the exact https://…/tag.min.js URL from the dashboard tag.',
    };
  const cspOriginList = monetagCspOrigins ? monetagCspOrigins.split(/[\s,]+/).filter(Boolean) : [];
  if (cspOriginList.some((o) => !/^https:\/\/[a-z0-9][a-z0-9.-]{1,60}$/.test(o)))
    return { error: 'Monetag CSP origins must be bare https:// origins (no paths, no wildcards).' };
  if (monetagStatus === 'ACTIVE' && !monetagZone)
    return { error: 'A Monetag zone id is required to activate Monetag.' };
  if (monetagStatus === 'ACTIVE' && !monetagVignette && !monetagInPagePush)
    return {
      error:
        'Enable at least one Monetag format (Vignette or In-Page Push). OnClick/Push are intentionally not offered.',
    };

  const zone = (p: string) => String(formData.get(`coinzilla_${p}`) ?? '').trim();
  const ckey = (p: string) => String(formData.get(`adsterra_${p}`) ?? '').trim();
  const aslot = (p: string) => String(formData.get(`adsense_${p}`) ?? '').trim();
  const adsenseClient = String(formData.get('adsenseClient') ?? '').trim();

  const invalid: string[] = [];
  for (const p of PLACEMENTS) {
    if (zone(p) && !/^\d{5,12}$/.test(zone(p))) invalid.push(`Coinzilla zone ${p}`);
    if (ckey(p) && !/^[a-f0-9]{6,20}$/i.test(ckey(p))) invalid.push(`Adsterra key ${p}`);
    if (aslot(p) && !/^\d{8,20}$/.test(aslot(p))) invalid.push(`AdSense slot ${p}`);
  }
  if (adsenseClient && !/^ca-pub-\d{10,20}$/.test(adsenseClient)) invalid.push('AdSense client id');
  if (invalid.length > 0) return { error: `Invalid ids: ${invalid.join(', ')}.` };
  const active = [coinzillaStatus, adsterraStatus, adsenseStatus, monetagStatus].filter(
    (s) => s === 'ACTIVE',
  );
  if (active.length > 1)
    return { error: 'Only one display provider can be ACTIVE at a time (terms-safe).' };

  const db = getDb();
  const settings = await db.siteSetting.findFirstOrThrow({
    where: { project: { key: project.key } },
  });
  const current = (settings.config as Record<string, unknown>) ?? {};
  const ads = {
    enabled: active.length === 1,
    provider:
      active.length === 1
        ? coinzillaStatus === 'ACTIVE'
          ? 'coinzilla'
          : adsterraStatus === 'ACTIVE'
            ? 'adsterra'
            : monetagStatus === 'ACTIVE'
              ? 'monetag'
              : 'adsense'
        : 'none',
    providers: {
      coinzilla: {
        status: coinzillaStatus,
        placements: Object.fromEntries(PLACEMENTS.map((p) => [p, zone(p)])),
      },
      adsterra: {
        status: adsterraStatus,
        placements: Object.fromEntries(
          PLACEMENTS.map((p) => [p, { key: ckey(p), width: 728, height: 90 }]),
        ),
      },
      adsense: {
        status: adsenseStatus,
        clientId: adsenseClient,
        slots: Object.fromEntries(PLACEMENTS.map((p) => [p, aslot(p)])),
      },
      monetag: {
        status: monetagStatus,
        zoneId: monetagZone,
        formats: { vignette: monetagVignette, inPagePush: monetagInPagePush },
        ...(monetagVerification ? { verificationToken: monetagVerification } : {}),
        ...(monetagTagUrl ? { tagUrl: monetagTagUrl } : {}),
        ...(cspOriginList.length ? { cspOrigins: cspOriginList } : {}),
      },
    },
  };
  await db.siteSetting.update({
    where: { id: settings.id },
    data: { config: { ...current, ads } as Prisma.InputJsonValue },
  });
  revalidatePath('/admin/settings');
  revalidatePath('/');
  return {
    message: 'Monetization providers saved. Ads render only for an ACTIVE provider with valid ids.',
  };
}

/** GA4 + Pinterest Tag (business loop Parts 6-7) — public ids only, never secrets. */
export async function saveAnalyticsIntegrationsAction(
  formData: FormData,
): Promise<{ error?: string; message?: string }> {
  await requireAdmin();
  const ga4 = String(formData.get('ga4MeasurementId') ?? '').trim();
  const tagEnabled = formData.get('pinterestTagEnabled') === 'on';
  const tagId = String(formData.get('pinterestTagId') ?? '').trim();
  if (ga4 && !/^G-[A-Z0-9]{6,12}$/.test(ga4))
    return { error: 'GA4 measurement id must look like G-XXXXXXXXXX.' };
  if (tagEnabled && !/^\d{10,20}$/.test(tagId))
    return { error: 'Pinterest Tag id must be the numeric tag id.' };
  const db = getDb();
  const settings = await db.siteSetting.findFirstOrThrow({
    where: { project: { key: project.key } },
  });
  const current = (settings.config as Record<string, unknown>) ?? {};
  const analytics = {
    ga4: ga4 ? { measurementId: ga4 } : undefined,
    pinterestTag: tagEnabled ? { enabled: true, tagId } : { enabled: false },
  };
  await db.siteSetting.update({
    where: { id: settings.id },
    data: { config: { ...current, analytics } as Prisma.InputJsonValue },
  });
  revalidatePath('/admin/settings');
  revalidatePath('/');
  return {
    message:
      'Analytics integrations saved. Scripts load only when configured; failures never affect rendering.',
  };
}

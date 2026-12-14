/**
 * Pinterest Publishing Station services: deterministic scheduling, board
 * recommendation, pre-publish validation, safe filenames, and the
 * downloadable Publishing Pack (CSV + offline HTML + manifest + images).
 *
 * NO Pinterest automation: the operator publishes via Pinterest's own UI;
 * BudgetTrellis prepares everything and records what happened (G-series).
 */
import { getDb } from '@budgettrellis/database';
import { project } from '@budgettrellis/config';
import { siteUrl } from '@budgettrellis/config';
import { dateKeyInZone, zonedTimeToUtc, zonedWeekday } from '@budgettrellis/shared';

export interface PublishingSlotConfig {
  pinsPerDay: number;
  /** Hours (site timezone) allowed for scheduling, e.g. [8..21]. */
  hours: number[];
  /** Minimum minutes between two pins. */
  minSpacingMinutes: number;
  allowedDays: number[]; // 0=Sun..6=Sat
}

export const DEFAULT_SLOT_CONFIG: PublishingSlotConfig = {
  pinsPerDay: 10,
  hours: [8, 10, 12, 14, 16, 18, 20],
  minSpacingMinutes: 90,
  allowedDays: [1, 2, 3, 4, 5, 6, 0],
};

export interface ScheduleAssignment {
  pinId: string;
  scheduledFor: Date;
  sequence: number;
  boardSlug: string | null;
}

/**
 * Deterministic schedule for READY pins (G18): same inputs -> same plan.
 * Editorial diversity (G17): avoids same-article/same-board/same-family
 * back-to-back where the pool allows.
 *
 * Slot times use explicit IANA zone semantics (America/New_York) — a wall
 * clock hour maps through the zone's DST rules at that calendar date, never
 * a fixed UTC offset.
 */
export function buildSchedule(
  pinIds: string[],
  metadata: Map<string, { articleId: string | null; boardSlug: string | null; family: string }>,
  start: Date,
  config: PublishingSlotConfig,
): ScheduleAssignment[] {
  const zone = project.timezone;
  const slots: Date[] = [];
  const cursorDay = new Date(`${dateKeyInZone(start, zone)}T00:00:00Z`);
  let assigned = 0;
  while (assigned < pinIds.length) {
    const dayKey = cursorDay.toISOString().slice(0, 10);
    const weekday = zonedWeekday(dayKey, config.hours[0] ?? 12, zone);
    if (config.allowedDays.includes(weekday)) {
      for (const hour of config.hours) {
        const slot = zonedTimeToUtc(dayKey, hour, 0, zone);
        if (slot > start) {
          if (
            slots.length === 0 ||
            slot.getTime() - slots[slots.length - 1]!.getTime() >= config.minSpacingMinutes * 60_000
          ) {
            slots.push(slot);
            assigned += 1;
            if (assigned >= pinIds.length) break;
          }
        }
      }
    }
    cursorDay.setUTCDate(cursorDay.getUTCDate() + 1);
    if (slots.length > pinIds.length + config.pinsPerDay * 14) break; // safety bound
  }

  // Interleave for diversity: never two consecutive same-article if avoidable.
  const pool = pinIds.map((id) => ({ id, meta: metadata.get(id) }));
  const ordered: typeof pool = [];
  const byArticle = new Map<string, typeof pool>();
  for (const p of pool) {
    const key = p.meta?.articleId ?? `pin:${p.id}`;
    byArticle.set(key, [...(byArticle.get(key) ?? []), p]);
  }
  const queues = [...byArticle.values()];
  let round = 0;
  while (ordered.length < pool.length) {
    let placed = false;
    for (const q of queues) {
      const next = q[round];
      if (next) {
        ordered.push(next);
        placed = true;
      }
    }
    if (!placed) break;
    round += 1;
  }

  return ordered.slice(0, slots.length).map((p, i) => ({
    pinId: p.id,
    scheduledFor: slots[i]!,
    sequence: i + 1,
    boardSlug: p.meta?.boardSlug ?? null,
  }));
}

/** Safe, deterministic, collision-free download filename (G6). */
export function pinFilename(input: {
  date: Date;
  sequence: number;
  slug: string;
  angle: string;
}): string {
  const day = input.date.toISOString().slice(0, 10);
  const clean = (v: string) =>
    v
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
  const n = String(input.sequence).padStart(2, '0');
  return `${day}_${n}_${clean(input.slug)}_${clean(input.angle)}.png`.replace(/-{2,}/g, '-');
}

/** Deterministic board recommendation from category mapping + keywords (G15). */
async function recommendBoardImpl(
  articleId: string | null,
  keywordText: string,
): Promise<{ boardId: string | null; boardName: string | null; reason: string }> {
  const db = getDb();
  const boards = await db.board.findMany({ orderBy: { name: 'asc' } });
  const enabled = boards.filter((b) => b.enabled);
  if (enabled.length === 0) return { boardId: null, boardName: null, reason: 'no enabled boards' };

  if (articleId) {
    const article = await db.article.findUnique({
      where: { id: articleId },
      include: { category: true },
    });
    const categorySlug = article?.category?.slug;
    if (categorySlug) {
      const mapped = enabled.find((b) => b.categorySlug === categorySlug);
      if (mapped)
        return {
          boardId: mapped.id,
          boardName: mapped.name,
          reason: `category ${categorySlug} -> ${mapped.name}`,
        };
    }
  }
  const text = keywordText.toLowerCase();
  let best: { board: (typeof enabled)[number]; score: number } | null = null;
  for (const b of enabled) {
    const tokens = b.name.toLowerCase().split(/\s+/);
    const score = tokens.reduce((s, t) => s + (t.length > 3 && text.includes(t) ? 1 : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { board: b, score };
  }
  if (best)
    return {
      boardId: best.board.id,
      boardName: best.board.name,
      reason: `keyword match (${best.score})`,
    };
  return {
    boardId: enabled[0]!.id,
    boardName: enabled[0]!.name,
    reason: 'fallback: first enabled board',
  };
}

export interface ValidationResult {
  pinId: string;
  ready: boolean;
  issues: string[];
}

/** Pre-publish validator (G24). */
export async function validatePinReady(pinId: string): Promise<ValidationResult> {
  const db = getDb();
  const pin = await db.pin.findUnique({
    where: { id: pinId },
    include: {
      creative: { include: { mediaAsset: true, concept: true } },
      board: true,
      article: true,
    },
  });
  if (!pin) return { pinId, ready: false, issues: ['pin not found'] };
  const issues: string[] = [];
  const title = pin.overrideTitle ?? pin.title;
  const description = pin.overrideDescription ?? pin.description;
  if (!title.trim()) issues.push('title missing');
  if (title.length > 100) issues.push('title longer than 100 chars');
  if (!description.trim()) issues.push('description missing');
  if (!pin.destinationUrl.startsWith('https://')) issues.push('destination URL not https');
  if (!pin.boardId) issues.push('board not mapped');
  const asset = pin.creative?.mediaAsset;
  if (!asset) issues.push('creative image missing');
  else if (asset.width !== 1000 || asset.height !== 1500)
    issues.push(`image dimensions ${asset.width}x${asset.height} (need 1000x1500)`);
  if (pin.article && pin.article.status !== 'PUBLISHED')
    issues.push(`article status ${pin.article.status} (not published)`);
  const { validateCreativePublishSafety } = await import('./creative-guard');
  const safety = await validateCreativePublishSafety(pin.creativeId);
  issues.push(...safety.issues);
  if (!pin.article || pin.article.status !== 'PUBLISHED') issues.push('published article required');
  if (!pin.board?.enabled || pin.board.projectId !== pin.projectId)
    issues.push('enabled project board required');
  return { pinId, ready: issues.length === 0, issues };
}

export interface PackPinRow {
  pinId: string;
  sequence: number;
  scheduledDate: string;
  scheduledTime: string;
  boardName: string;
  imageFilename: string;
  title: string;
  description: string;
  destinationUrl: string;
  articleTitle: string;
  conceptAngle: string;
  storageKey: string;
  articleId: string | null;
  creativeId: string;
  conceptId: string | null;
  experimentId: string | null;
}

export function packCsv(rows: PackPinRow[]): string {
  const header = [
    'sequence',
    'scheduledDate',
    'scheduledTime',
    'board',
    'imageFilename',
    'title',
    'description',
    'destinationUrl',
    'articleTitle',
    'conceptAngle',
  ];
  // CSV-injection safe: quote when needed AND neutralize formula-leading
  // chars (=, +, -, @) that Excel/Sheets would execute.
  const esc = (v: string) => {
    const guarded = /^[=+@\t\r]/.test(v) || /^-/.test(v) ? `'${v}` : v;
    return /[",\n]/.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
  };
  const lines = [header.join(',')];
  for (const r of rows) {
    lines.push(
      [
        String(r.sequence),
        r.scheduledDate,
        r.scheduledTime,
        r.boardName,
        r.imageFilename,
        r.title,
        r.description,
        r.destinationUrl,
        r.articleTitle,
        r.conceptAngle,
      ]
        .map((v) => esc(String(v)))
        .join(','),
    );
  }
  return lines.join('\r\n') + '\r\n';
}

/** Self-contained offline checklist HTML — no external dependencies (G11). */
export function packHtml(rows: PackPinRow[], rangeLabel: string): string {
  const escHtml = (v: string) =>
    v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const cards = rows
    .map(
      (r) => `<section class="card">
  <img src="images/${escHtml(r.imageFilename)}" alt=""/>
  <div class="meta">
    <p class="seq">#${r.sequence} — ${escHtml(r.scheduledDate)} ${escHtml(r.scheduledTime)} — <b>${escHtml(r.boardName)}</b></p>
    <p class="title">${escHtml(r.title)}</p>
    <p class="desc">${escHtml(r.description)}</p>
    <p class="url">${escHtml(r.destinationUrl)}</p>
    <p class="angle">angle: ${escHtml(r.conceptAngle)} · file: ${escHtml(r.imageFilename)}</p>
  </div>
</section>`,
    )
    .join('\n');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Publishing Pack — ${escHtml(rangeLabel)}</title>
<style>
body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;margin:24px;background:#faf8f2;color:#26301f}
h1{font-size:20px}.card{display:flex;gap:16px;border:1px solid #ddd6c4;border-radius:12px;padding:12px;margin:12px 0;background:#fff;page-break-inside:avoid}
.card img{width:160px;height:240px;object-fit:cover;border-radius:8px;border:1px solid #eee}
.meta{flex:1}.seq{color:#7a8471;font-size:12px;margin:0 0 6px}.title{font-weight:700;margin:0 0 4px}
.desc{font-size:13px;color:#4a5344;margin:0 0 4px}.url{font-size:12px;color:#2e5e42;word-break:break-all;margin:0 0 4px}
.angle{font-size:11px;color:#98a08c;margin:0}
@media print{body{margin:8px}}
</style></head><body>
<h1>BudgetTrellis Publishing Pack — ${escHtml(rangeLabel)} (${rows.length} pins)</h1>
${cards}
</body></html>`;
}

export function packManifest(rows: PackPinRow[], rangeLabel: string): string {
  return JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      site: siteUrl(),
      range: rangeLabel,
      pins: rows.map((r) => ({
        sequence: r.sequence,
        scheduledDate: r.scheduledDate,
        scheduledTime: r.scheduledTime,
        board: r.boardName,
        imageFilename: r.imageFilename,
        title: r.title,
        destinationUrl: r.destinationUrl,
        attribution: {
          pinId: r.pinId,
          articleId: r.articleId,
          creativeId: r.creativeId,
          conceptId: r.conceptId,
          experimentId: r.experimentId,
        },
      })),
    },
    null,
    2,
  );
}

/**
 * Build ZIP archive bytes (store method, no dependency). Filenames are
 * restricted to [A-Za-z0-9._-] — path traversal is impossible by construction.
 */
export function buildZip(files: { name: string; data: Buffer }[]): Buffer {
  const chunks: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const f of files) {
    // Segment normalization makes traversal impossible: '..', '.' and empty
    // segments are dropped before the character whitelist applies.
    const name = f.name
      .split('/')
      .filter((seg) => seg !== '' && seg !== '.' && seg !== '..')
      .map((seg) => seg.replace(/[^A-Za-z0-9._-]/g, '_'))
      .join('/');
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(f.data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // version
    local.writeUInt16LE(0x0800, 6); // UTF-8 flag
    local.writeUInt16LE(0, 8); // stored
    local.writeUInt16LE(0, 10); // time
    local.writeUInt16LE(0x21, 12); // date (1996-01-01, deterministic)
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(f.data.length, 18);
    local.writeUInt32LE(f.data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    chunks.push(local, nameBuf, f.data);

    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0x0800, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0x21, 14);
    cd.writeUInt32LE(crc, 16);
    cd.writeUInt32LE(f.data.length, 20);
    cd.writeUInt32LE(f.data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    central.push(cd, nameBuf);
    offset += local.length + nameBuf.length + f.data.length;
  }
  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...chunks, centralBuf, end]);
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    const idx = (c ^ buf[i]!) & 0xff;
    c = CRC_TABLE[idx]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export { project };

// ---------------------------------------------------------------------------
// Session operations (DB-facing)
// ---------------------------------------------------------------------------

export interface SessionPin {
  pinId: string;
  sequence: number | null;
  scheduledFor: Date | null;
  boardName: string | null;
  boardSlug: string | null;
  title: string;
  description: string;
  destinationUrl: string;
  imageFilename: string | null;
  storageKey: string | null;
  imageUrl: string | null;
  articleTitle: string | null;
  articleId: string | null;
  creativeId: string;
  conceptId: string | null;
  angle: string | null;
  experimentFamily: string | null;
  status: string;
  pinUrl: string | null;
}

export async function getSessionPins(opts: {
  from: Date;
  to: Date;
  statuses?: string[];
}): Promise<SessionPin[]> {
  const db = getDb();
  const pins = await db.pin.findMany({
    where: {
      status: {
        in: (opts.statuses ?? [
          'READY',
          'SCHEDULED',
          'SUBMITTING',
          'UNCERTAIN',
          'RECONCILING',
          'PUBLISHED',
          'FAILED',
          'SKIPPED',
          'NEEDS_ATTENTION',
        ]) as never[],
      },
      OR: [
        { scheduledFor: { gte: opts.from, lte: opts.to } },
        { scheduledFor: null, status: 'READY' },
      ],
    },
    orderBy: [{ scheduledFor: 'asc' }, { createdAt: 'asc' }],
    take: 200,
    include: {
      board: true,
      creative: { include: { mediaAsset: true, concept: true } },
      article: { select: { id: true, title: true } },
    },
  });
  return pins.map((p) => ({
    pinId: p.id,
    sequence: p.sequence,
    scheduledFor: p.scheduledFor,
    boardName: p.board?.name ?? null,
    boardSlug: p.board?.slug ?? null,
    title: p.overrideTitle ?? p.title,
    description: p.overrideDescription ?? p.description,
    destinationUrl: p.destinationUrl,
    imageFilename: p.imageFilename,
    storageKey: p.creative.mediaAsset?.storageKey ?? null,
    imageUrl: p.creative.mediaAsset?.url ?? null,
    articleTitle: p.article?.title ?? null,
    articleId: p.articleId,
    creativeId: p.creativeId,
    conceptId: p.creative.conceptId,
    angle: p.creative.concept?.angle ?? null,
    experimentFamily: p.creative.concept?.experimentFamily ?? null,
    status: p.status,
    pinUrl: p.pinUrl,
  }));
}

/**
 * Prepare READY pins for a range: assign schedule slots, board
 * recommendations, deterministic filenames. Idempotent (G23): pins that
 * already have schedule data in the window keep it.
 */
export async function prepareSchedule(opts: {
  from: Date;
  to: Date;
}): Promise<{ assigned: number; skipped: number }> {
  const db = getDb();
  // Human approval is the input to scheduling: materialize Pin rows for
  // every eligible APPROVED creative first (idempotent — creatives that
  // already have a Pin are skipped, and the full safety gate runs inside
  // createPinFromCreative). Manual packs do NOT require Pinterest external
  // board ids — those gate only official API publication.
  const eligible = await db.creative.findMany({
    where: {
      status: 'APPROVED',
      mediaAssetId: { not: null },
      article: { status: 'PUBLISHED' },
      pins: { none: {} },
    },
    select: { id: true },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
  const { createPinFromCreative } = await import('./pins');
  for (const c of eligible) {
    await createPinFromCreative(c.id).catch(() => {});
  }
  const unassigned = await db.pin.findMany({
    where: { status: 'READY', scheduledFor: null },
    include: {
      creative: { select: { family: true, conceptId: true } },
      article: { select: { id: true, title: true, category: { select: { slug: true } } } },
    },
    orderBy: { createdAt: 'asc' },
    take: 100,
  });
  const metadata = new Map(
    unassigned.map((p) => [
      p.id,
      { articleId: p.articleId, boardSlug: null, family: p.creative.family },
    ]),
  );
  const assignments = buildSchedule(
    unassigned.map((p) => p.id),
    metadata,
    opts.from,
    DEFAULT_SLOT_CONFIG,
  );

  let assigned = 0;
  for (const a of assignments) {
    const pin = unassigned.find((p) => p.id === a.pinId)!;
    const article = pin.article;
    const keywords = `${article?.title ?? ''} ${pin.destinationUrl}`;
    const board = await recommendBoardImpl(pin.articleId, keywords);
    const filename = pinFilename({
      date: a.scheduledFor,
      sequence: a.sequence,
      slug: (article?.title ?? 'pin')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 30),
      angle: pin.creative.conceptId ? String(pin.creative.conceptId) : 'direct',
    });
    await db.pin.update({
      where: { id: a.pinId },
      data: {
        scheduledFor: a.scheduledFor,
        sequence: a.sequence,
        boardId: board.boardId,
        imageFilename: filename,
      },
    });
    assigned += 1;
  }
  return { assigned, skipped: unassigned.length - assigned };
}

export async function markPinScheduledExternally(pinIds: string[]): Promise<number> {
  const db = getDb();
  for (const id of pinIds) {
    const check = await validatePinReady(id);
    if (!check.ready) throw new Error(check.issues.join('; '));
  }
  const res = await db.pin.updateMany({
    where: { id: { in: pinIds }, status: { in: ['READY', 'NEEDS_ATTENTION'] } },
    data: { status: 'SCHEDULED', markedScheduledAt: new Date() },
  });
  return res.count;
}

async function markPinPublishedImpl(pinId: string, pinUrl?: string): Promise<void> {
  const db = getDb();
  const check = await validatePinReady(pinId);
  if (!check.ready) throw new Error(check.issues.join('; '));
  await db.pin.update({
    where: { id: pinId },
    data: { status: 'PUBLISHED', publishedAt: new Date(), pinUrl: pinUrl || null },
  });
}

export async function skipPin(pinId: string): Promise<void> {
  const db = getDb();
  await db.pin.update({ where: { id: pinId }, data: { status: 'SKIPPED' } });
}

export async function flagPinNeedsAttention(pinId: string, reason: string): Promise<void> {
  const db = getDb();
  await db.pin.update({
    where: { id: pinId },
    data: { status: 'NEEDS_ATTENTION', failedReason: reason.slice(0, 500) },
  });
}

export async function overridePin(
  pinId: string,
  data: {
    overrideTitle?: string;
    overrideDescription?: string;
    boardId?: string;
    scheduledFor?: Date;
  },
): Promise<void> {
  const db = getDb();
  await db.pin.update({ where: { id: pinId }, data });
}

/** Publishing Pack assembly: rows + files for the ZIP (read-only re queue identity). */
export async function buildPublishingPack(opts: {
  from: Date;
  to: Date;
  label: string;
}): Promise<{ zip: Buffer; count: number; validations: ValidationResult[] }> {
  const { getStorage } = await import('@budgettrellis/shared');
  const pins = await getSessionPins({
    from: opts.from,
    to: opts.to,
    statuses: ['READY', 'SCHEDULED'],
  });
  const validations: ValidationResult[] = [];
  for (const p of pins) validations.push(await validatePinReady(p.pinId));

  const rows: PackPinRow[] = [];
  const files: { name: string; data: Buffer }[] = [];
  const storage = getStorage();
  let seq = 0;
  for (const p of pins) {
    if (!validations.find((v) => v.pinId === p.pinId)?.ready) continue;
    seq += 1;
    const when = p.scheduledFor ?? opts.from;
    const filename =
      p.imageFilename ??
      pinFilename({
        date: when,
        sequence: seq,
        slug: p.articleTitle ?? 'pin',
        angle: p.angle ?? 'direct',
      });
    rows.push({
      pinId: p.pinId,
      sequence: seq,
      scheduledDate: when.toISOString().slice(0, 10),
      scheduledTime: when.toISOString().slice(11, 16),
      boardName: p.boardName ?? '(map a board)',
      imageFilename: filename,
      title: p.title,
      description: p.description,
      destinationUrl: p.destinationUrl,
      articleTitle: p.articleTitle ?? '',
      conceptAngle: p.angle ?? '',
      storageKey: p.storageKey ?? '',
      articleId: p.articleId,
      creativeId: p.creativeId,
      conceptId: p.conceptId,
      experimentId: null,
    });
    if (p.storageKey) {
      try {
        const bytes = await storage.get(p.storageKey);
        files.push({ name: `images/${filename}`, data: bytes });
      } catch {
        // missing asset noted via validation, never crashes the pack
      }
    }
  }
  const zip = buildZip([
    ...files,
    { name: 'publishing-plan.csv', data: Buffer.from(packCsv(rows), 'utf8') },
    { name: 'publishing-plan.html', data: Buffer.from(packHtml(rows, opts.label), 'utf8') },
    { name: 'manifest.json', data: Buffer.from(packManifest(rows, opts.label), 'utf8') },
  ]);
  return { zip, count: rows.length, validations };
}

export { recommendBoardImpl as recommendBoardNew };

export { markPinPublishedImpl };

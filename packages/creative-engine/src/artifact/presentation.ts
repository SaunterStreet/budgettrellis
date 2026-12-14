import { packagePurposeParts } from './package-purpose';
import { narrativePresentationContract } from '../../../content-engine/src/narrative-presentation-contract';
import { drawPackageUtility, packageReaderCta } from './package-design';
import { packagePresentationIssues } from './package-presentation';
import { sealedArtifactUtility } from './package-role';
import { renderExpandedArtifact } from './expanded-presentation';
/** Present source-bound artifacts through the existing bounded DesignPlan renderer. */
import {
  artifactClaimsNumbers,
  artifactHash,
  extractVisualArtifacts,
  validateArtifact,
  type ArtifactArticle,
  type VisualArtifact,
} from './model';
import {
  articleHook,
  canvasBalance,
  categoryHeadline,
  parseGroupBody,
  presentationGrammar,
  semanticHeadlineLines,
  type WorksheetTopology,
} from './grammar';
import {
  decomposeAction,
  decomposeActionSet,
  decomposeCategoryItem,
  TIMING_LABEL,
} from './presentation-copy';
import {
  portfolioTopologies,
  defaultTopology,
  type ArtifactTopologyId,
} from './presentation-diversity';
import { readContentPlan } from '../../../content-engine/src/content-plan';
import { buildFactSheet } from '../facts';
import { factView, resolveCopy } from '../v4/concept/compiler';
import { parseDesignPlan, type DesignNode, type DesignPlan } from '../v4/concept/design-plan';
import { materialityFor } from '../v4/concept/visual-profile';
import { renderDesignPlan } from '../v4/concept/renderer';
import { conceptFromSeed, CONCEPT_LIBRARY } from '../v4/concept/fallback';

/** True only when the artifact binds every certified plan object: then (and
 * only then) may copy speak of completing the article's routine. Any doubt —
 * missing plan, unreadable plan, partial binding — reads as partial. */
function routineCoverageComplete(artifact: VisualArtifact, article: ArtifactArticle): boolean {
  if (article.content.contentPlan === undefined) return false;
  try {
    const plan = readContentPlan(article.content.contentPlan);
    return plan.objects.length === artifact.payload.planSource?.objectIds.length;
  } catch {
    return false;
  }
}

const titleCase = (value: string) => value.replace(/\b[a-z]/g, (c) => c.toUpperCase());
const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);
/** Full canonical statement of an item: label is always a prefix of the source. */
const sourceSentence = (item: { label: string; detail: string }) =>
  `${item.label} ${item.detail}`.replace(/\s+/g, ' ').trim();

const COORDINATION = /\b(?:or|and|nor|versus|vs\.?)\b/i;
const SHORT_FUNCTION_WORD =
  /^(?:and|or|nor|but|that|which|who|to|of|for|with|without|your|the|a|an|in|on|at|by|from|per)$/i;

/** A shortened headline is acceptable ONLY when it is semantically whole:
 * it must not strand a connective, must not keep one side of an A-or-B while
 * losing the other, and must not end before the noun that completes the
 * meaning. Otherwise the full meaningful title is used and wrapped instead. */
function semanticShortTitle(candidate: string, fullTitle: string): string | null {
  const trimmed = candidate.trim().replace(/[.,;:]+$/, '');
  if (trimmed.length < 4) return null;
  const words = trimmed.split(/\s+/);
  if (SHORT_FUNCTION_WORD.test(words[words.length - 1]!)) return null;
  const segment = fullTitle.split(/[:?]/)[0] ?? fullTitle;
  if (COORDINATION.test(segment)) {
    const segWords = segment.split(/\s+/);
    const coordAt = (() => {
      for (let i = segWords.length - 2; i > 0; i--)
        if (/^(?:or|and|nor|versus|vs\.?)$/i.test(segWords[i]!)) return i;
      return -1;
    })();
    if (coordAt > 0) {
      const left = segWords.slice(0, coordAt).filter((w) => !SHORT_FUNCTION_WORD.test(w));
      const right = segWords.slice(coordAt + 1).filter((w) => !SHORT_FUNCTION_WORD.test(w));
      const lower = words.map((w) => w.toLowerCase().replace(/[^\w]/g, ''));
      const covers = (side: string[]) =>
        side.length > 0 && side.every((w) => lower.includes(w.toLowerCase().replace(/[^\w]/g, '')));
      // Partial coverage of a coordination severs the A-or-B: either both
      // sides survive the shortening or the full title is kept.
      if (covers(left) !== covers(right)) return null;
    }
  }
  return trimmed;
}

/** Serif display hooks are sized to fit one measured line, never shrunk to dust.
 * The 88px floor keeps the anchor/body hierarchy ratio above 2.0 for 40px
 * bodies and satisfies the quiet-canvas anchor gate. Long hooks wrap to two
 * lines inside the 200px headline box. */
const hookSize = (text: string) =>
  Math.max(88, Math.min(112, Math.floor(840 / Math.max(8, text.length * 0.62) / 4) * 4));
/** Display size for a headline that may wrap onto two semantic lines: the
 * longest line sets the size, with a 72px floor (feed-hook gate is 58px) so a
 * semantically whole two-line title never shrinks to dust. */
const twoLineHookSize = (lines: string) => {
  const longest = Math.max(8, ...lines.split('\n').map((l) => l.length));
  // Two lines at the cap must fit the 180-200px headline boxes vertically;
  // the 64px floor keeps a semantically whole two-line title above the 58px
  // feed-hook gate instead of letting CSS sever a coordination.
  const cap = lines.includes('\n') ? (longest <= 18 ? 88 : 80) : 112;
  const widthFactor = lines.includes('\n') ? 0.52 : 0.62;
  return Math.max(64, Math.min(cap, Math.floor(840 / (longest * widthFactor) / 4) * 4));
};
export interface RenderArtifactOptions {
  /** Explicit worksheet topology (batch selection is history-aware; this keeps
   * the render a pure function of its inputs once chosen). */
  worksheetTopology?: WorksheetTopology;
  /** Explicit material topology from the presentation-diversity model. Must
   * be semantically compatible with the artifact; incompatible requests fall
   * back to the certified default so the render is never unfaithful. */
  topology?: ArtifactTopologyId;
}
/** Resolve the topology actually rendered: requested → validated → default.
 * Legacy worksheetTopology requests map onto their catalog id. */
function resolveTopology(
  artifact: VisualArtifact,
  presentation: 'OBJECT' | 'REFERENCE',
  opts: RenderArtifactOptions,
): ArtifactTopologyId {
  if (presentation !== 'OBJECT') return 'ideas-list';
  const requested =
    opts.topology ??
    (opts.worksheetTopology
      ? (`worksheet-${opts.worksheetTopology.toLowerCase().replace(/_/g, '-')}` as ArtifactTopologyId)
      : undefined);
  if (requested && portfolioTopologies(artifact).includes(requested)) return requested;
  return defaultTopology(artifact);
}
const worksheetTopologyOf = (topology: ArtifactTopologyId): WorksheetTopology | undefined =>
  topology.startsWith('worksheet-')
    ? (topology.replace('worksheet-', '').toUpperCase().replace(/-/g, '_') as WorksheetTopology)
    : undefined;
export function renderArtifact(
  artifact: VisualArtifact,
  article: ArtifactArticle,
  presentation: 'OBJECT' | 'REFERENCE' = 'OBJECT',
  opts: RenderArtifactOptions = {},
) {
  const topology = resolveTopology(artifact, presentation, opts);
  let chosenWorksheetTopology: WorksheetTopology | undefined = worksheetTopologyOf(topology);
  if (artifact.version === 'article-artifact@2')
    return renderExpandedArtifact(artifact, article, presentation);
  const issues = validateArtifact(artifact, article);
  if (issues.length) throw new Error(issues.join(','));
  const facts =
    artifact.payload.facts ??
    extractVisualArtifacts(article).find((a) => a.payload.facts)?.payload.facts ??
    buildFactSheet({
      title: article.title,
      blocks: article.content.blocks.map((b) => ({ type: String(b.type) })),
    });
  // Digit-free artifacts carry no numeric claim; the fact sheet stays empty and
  // any {fact:} token would still throw inside the renderer's empty view.
  // A challenge artifact carries its own plan-verified operands and result,
  // and a plan-bound artifact's digits are plan-sealed by articlePlanIssues.
  if (
    !facts &&
    !artifact.payload.challenge &&
    !artifact.payload.planSource &&
    artifactClaimsNumbers(artifact)
  )
    throw new Error('NO_CHECKED_FACT_CONTEXT');
  // Recover punctuation at the extraction label/detail boundary from the
  // sealed source. Artifact/value identities stay unchanged; typography sees
  // the exact original sentence, including colon, comma and terminal period.
  const canonicalItems =
    article.content.contentPlan === undefined
      ? []
      : readContentPlan(article.content.contentPlan)
          .objects.filter((o) => artifact.payload.planSource?.objectIds.includes(o.id))
          .flatMap((o) =>
            o.block.type === 'list'
              ? o.block.items.filter((x): x is string => typeof x === 'string')
              : [],
          );
  const normalizeSentence = (copy: string) =>
    copy
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const exactItem = (item: { label: string; detail: string }) => {
    const copy = sourceSentence(item);
    const matches = canonicalItems.filter(
      (raw) => normalizeSentence(raw) === normalizeSentence(copy),
    );
    if (new Set(matches).size > 1)
      throw new Error('ARTIFACT_SOURCE_COPY_CHANGED: ambiguous punctuation boundary');
    return matches[0] ?? copy;
  };
  const packageMetadata =
    article.content.contentPlan === undefined
      ? undefined
      : readContentPlan(article.content.contentPlan).briefSnapshot.contentPackage;
  const packageUtility = packageMetadata ? sealedArtifactUtility(artifact, article) : null;
  const packageUtilityLabel =
    packageUtility?.role === 'SECONDARY'
      ? packageUtility.label
      : packageMetadata?.centralUtilityName;
  const packageHook = packageMetadata ? semanticHeadlineLines(packageUtilityLabel!, 26) : null;
  const readerHook = packageHook ?? articleHook(article.title);
  const readerHookSize = packageMetadata ? twoLineHookSize : hookSize;
  const sourcePeriod = (entry: { period: string }, i: number) =>
    packageMetadata
      ? (canonicalItems[i]?.match(/^\s*((?:day|week|month)\s+\d+)\s*:/i)?.[1] ?? entry.period)
      : entry.period;
  const nodes: DesignNode[] = [];
  const claims: string[] = [];
  function text(
    id: string,
    copy: string,
    x: number,
    y: number,
    w: number,
    h: number,
    size: number,
    role: DesignNode['role'] = 'proof',
    claim = false,
    opts: Partial<DesignNode> & { forceText?: boolean } = {},
  ) {
    if (copy.length > 220)
      throw new Error(
        `ARTIFACT_PRESENTATION_CAPACITY: ${id} complete source copy has ${copy.length} characters; node limit is 220`,
      );
    const hasDigits = /\d/.test(copy.replace(/\{fact:[a-z_]+\}/g, ''));
    // forceText keeps headlines set as display lines even when they carry a
    // digit ("7-Day No-Spend Reset") — the hook is copy, not a data value.
    // Headlines are display copy: digit-bearing hooks ("7-Day No-Spend Reset")
    // stay TEXT nodes — provenance-bound source copy, not data values.
    const numeric =
      (hasDigits || /\{fact:/.test(copy)) &&
      // A long qualification containing digits is complete prose, not a
      // single-line numeric item (whose value budget is 40 characters).
      copy.length <= 40 &&
      opts.forceText !== true &&
      role !== 'headline' &&
      // A digit inside a sealed action sentence is prose, not a value tile.
      // NUMBER scene-total is single-line and can silently ellipsize it.
      !(
        artifact.kind === 'ACTION_CHECKLIST' &&
        artifact.payload.planSource &&
        ['proof', 'dominant'].includes(role)
      );
    nodes.push({
      id,
      kind: numeric ? 'NUMBER' : 'TEXT',
      ...(numeric ? {} : hasDigits ? { displayCopy: true } : {}),
      role,
      box: { x: x / 1000, y: y / 1500, w: w / 1000, h: h / 1500 },
      fitMax: size,
      fitMin: size,
      typographyRole: role === 'headline' ? 'display' : 'body',
      lineHeight: 1.12,
      ...(numeric ? { items: [{ value: copy }], variant: 'scene-total' } : { text: copy }),
      ...(('forceText' in opts && delete (opts as { forceText?: boolean }).forceText,
      opts) as Partial<DesignNode>),
    });
    if (claim) claims.push(id);
  }
  function paper(
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    bgRole: DesignNode['bgRole'] = 'accentSoft',
  ) {
    nodes.push({
      id,
      kind: 'PANEL',
      role: 'decor',
      box: { x: x / 1000, y: y / 1500, w: w / 1000, h: h / 1500 },
      bgRole,
    });
  }
  text('brand', 'BUDGETTRELLIS', 80, 80, 840, 40, 26, 'brand');
  let seed: string, title: string;
  let packageUtilityDrawn = false;
  const fullRoutine = routineCoverageComplete(artifact, article);
  if (
    packageMetadata?.version === 'content-package@2' &&
    presentation === 'OBJECT' &&
    (packageUtilityDrawn = drawPackageUtility(
      artifact,
      packageUtilityLabel!,
      topology,
      {
        text,
        paper,
      },
      {
        practicalLayout: packageMetadata.articleWriting === 'WHOLE_ARTICLE',
        sourceBodySpacing: narrativePresentationContract(packageMetadata.narrativeOutput)
          .sourceBodySpacing,
        coherentChecklistMarkers: narrativePresentationContract(packageMetadata.narrativeOutput)
          .coherentUtilityCopy,
      },
    ))
  ) {
    seed = artifact.payload.checkedCalculation ? 'equation-explained' : 'save-more-list';
  } else if (artifact.kind === 'CALCULATION' && artifact.payload.challenge) {
    const c = artifact.payload.challenge;
    seed = 'equation-explained';
    title = readerHook ?? 'The challenge math';
    const size = readerHookSize(title);
    text('headline', title, 80, 160, 840, 200, size, 'headline', false, {
      fitMin: size - 12,
      forceText: true,
    });
    paper('card', 80, 430, 840, 340, 'accentSoft');
    text('daily', `$${c.dailyDollars}`, 120, 470, 340, 120, 88, 'dominant', true, { fitMin: 60 });
    text('dailyLabel', 'PER DAY', 120, 600, 340, 40, 30, 'proof', false, { tracking: 0.1 });
    text('times', '×', 470, 480, 80, 100, 72, 'decor', false, { align: 'center' });
    text('days', String(c.days), 570, 470, 300, 120, 88, 'dominant', true, { fitMin: 60 });
    text('daysLabel', c.days === 1 ? 'DAY' : 'DAYS', 570, 600, 300, 40, 30, 'proof', false, {
      tracking: 0.1,
    });
    paper('answer', 200, 830, 600, 230, 'accent');
    text('total', `$${Math.round(c.totalDollars)}`, 240, 845, 520, 130, 104, 'dominant', true, {
      fgRole: 'onAccent',
      fitMin: 72,
    });
    text('totalLabel', 'CHALLENGE TOTAL', 240, 990, 520, 46, 30, 'proof', false, {
      fgRole: 'onAccent',
      tracking: 0.08,
    });
    text(
      'qualification',
      `Illustrative: $${c.dailyDollars} set aside daily for ${c.days} days.`,
      80,
      1105,
      840,
      60,
      30,
    );
    text('note', 'Adjust the daily amount to your own challenge.', 80, 1175, 840, 50, 28);
  } else if (artifact.kind === 'CALCULATION') {
    // Calculation payloads always carry their own checked fact sheet; the
    // generic gate above already rejected any numeric artifact without one.
    if (!facts) throw new Error('NO_CHECKED_FACT_CONTEXT');
    seed = 'equation-explained';
    title = 'Plan the monthly amount';
    text('headline', title, 80, 160, 840, 190, 78, 'headline');
    text('rule', 'Cost ÷ months until due', 80, 375, 840, 65, 48, 'proof', true);
    if (topology === 'calculation-ledger') {
      // Ledger calculation: ruled input rows with the result as a hero total —
      // a paper ledger page, not an equation of panels.
      const rows: [string, string][] = [
        ['EXPENSE TO COVER', artifact.payload.expenseLabel ?? 'Example expense'],
        ['TOTAL COST', '{fact:annual_goal}'],
        ['MONTHLY PORTIONS', `${facts.months}`],
      ];
      let y = 470;
      for (const [i, [label, value]] of rows.entries()) {
        nodes.push({
          id: `ledgerRule${i}`,
          kind: 'RULE',
          role: 'decor',
          box: { x: 80 / 1000, y: (y + 96) / 1500, w: 840 / 1000, h: 6 / 1500 },
        });
        text(`ledgerLabel${i}`, label, 104, y + 18, 420, 44, 26, 'proof', false, {
          tracking: 0.06,
        });
        if (value.includes('{fact:')) {
          text(`ledgerValue${i}`, value, 480, y + 6, 400, 80, 56, 'dominant', true, {
            fitMin: 44,
            align: 'right',
          });
        } else {
          text(
            `ledgerValue${i}`,
            value,
            480,
            y + 16,
            400,
            60,
            i === 0 ? 40 : 56,
            i === 0 ? 'dominant' : 'proof',
            true,
            { fitMin: 32, forceText: i === 0, align: i === 0 ? 'right' : undefined },
          );
        }
        y += 110;
      }
      paper('answerpaper', 120, 830, 760, 260, 'accent');
      text('result', '{fact:monthly_target}', 160, 850, 680, 140, 104, 'dominant', true, {
        fgRole: 'onAccent',
        align: 'center',
      });
      text('resultlabel', 'SET ASIDE EVERY MONTH', 160, 1000, 680, 46, 32, 'proof', false, {
        fgRole: 'onAccent',
        tracking: 0.08,
        align: 'center',
      });
      text(
        'qualification',
        'Rounded to cents; adjust the final transfer if needed.',
        80,
        1150,
        840,
        90,
        32,
      );
    } else if (presentation === 'OBJECT') {
      paper('costpaper', 80, 500, 425, 365);
      text(
        'expense',
        artifact.payload.expenseLabel ?? 'Example expense',
        110,
        525,
        365,
        140,
        40,
        'proof',
        true,
      );
      text(
        'cost',
        '{fact:annual_goal}',
        110,
        685,
        365,
        120,
        factView(facts).display.annual_goal.length > 6 ? 64 : 96,
        'dominant',
        true,
      );
      text('due', 'COST TO COVER', 110, 825, 365, 35, 30);
      text(
        'allocationTitle',
        `${facts.months} monthly portions`,
        555,
        495,
        365,
        80,
        36,
        'proof',
        true,
      );
      const columns = factView(facts).display.monthly_target.length > 4 ? 2 : 3;
      const cellWidth = columns === 2 ? 170 : 110;
      for (let n = 0; n < facts.months; n++) {
        const x = 555 + (n % columns) * (cellWidth + 12),
          y = 605 + Math.floor(n / columns) * 55;
        paper(`portion${n}`, x, y, cellWidth, 50, n % columns === 1 ? 'accentSoft' : 'bgAlt');
        text(
          `portionValue${n}`,
          '{fact:monthly_target}',
          x + 5,
          y + 3,
          cellWidth - 10,
          45,
          30,
          'proof',
          true,
        );
      }
      paper('answerpaper', 200, 980, 720, 200, 'accent');
      text('result', '{fact:monthly_target}', 240, 995, 600, 130, 104, 'dominant', true, {
        fgRole: 'onAccent',
      });
      text('resultlabel', 'TRANSFER EACH MONTH', 240, 1135, 600, 40, 32, 'proof', false, {
        fgRole: 'onAccent',
      });
    } else {
      paper('ref', 80, 480, 840, 690);
      text('cost', '{fact:annual_goal}', 120, 530, 740, 115, 100, 'dominant', true);
      text('period', `÷ ${facts.months} months`, 120, 700, 740, 90, 64, 'proof', true);
      text('result', '= {fact:monthly_target}', 120, 880, 740, 120, 100, 'dominant', true);
      text('resultlabel', 'EVERY MONTH', 120, 1035, 740, 60, 36);
    }
    if (topology !== 'calculation-ledger')
      text(
        'qualification',
        'Rounded to cents; adjust the final transfer if needed.',
        80,
        1195,
        840,
        75,
        32,
      );
  } else if (
    artifact.kind === 'COMPARISON' &&
    artifact.payload.planSource &&
    artifact.payload.alternativeNames &&
    Array.isArray(artifact.payload.rows) &&
    presentation === 'OBJECT'
  ) {
    // Plan-source comparison: two aligned alternative panels with the
    // source-stated difference per side. No label duplication, no stagger.
    seed = 'two-paths-two-weeks';
    const [left = 'Option A', right = 'Option B'] = artifact.payload.alternativeNames;
    title = `${left} vs ${right}`.slice(0, 40);
    const size = readerHookSize(title);
    text('headline', title, 80, 160, 840, 180, size, 'headline', false, {
      fitMin: size - 12,
      forceText: true,
    });
    text('instruction', 'THE SOURCE DIFFERENCE', 80, 370, 840, 44, 30, 'proof', false, {
      tracking: 0.12,
    });
    const row = artifact.payload.rows[0] as unknown[] | undefined;
    paper('leftpad', 80, 440, 410, 620, 'accentSoft');
    paper('rightpad', 510, 440, 410, 620, 'bgAlt');
    text('leftName', left, 110, 465, 350, 70, 40, 'dominant', true, {
      fitMin: 30,
      forceText: true,
    });
    text('rightName', right, 540, 465, 350, 70, 40, 'proof', true, {
      fitMin: 30,
      forceText: true,
    });
    const sentenceCase = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
    text('leftDiff', sentenceCase(String(row?.[1] ?? '')), 110, 560, 350, 460, 34, 'proof', true, {
      fitMin: 26,
      forceText: true,
    });
    text('rightDiff', sentenceCase(String(row?.[2] ?? '')), 540, 560, 350, 460, 34, 'proof', true, {
      fitMin: 26,
      forceText: true,
    });
  } else if (artifact.kind === 'COMPARISON') {
    seed = 'two-paths-two-weeks';
    title = artifact.payload.alternativeNames?.every((x) => /fund/i.test(x))
      ? 'Which fund?'
      : 'Which one?';
    text('headline', title, 80, 160, 840, 185, title.length > 11 ? 88 : 112, 'headline');
    const columns = artifact.payload.alternativeNames
        ? ['', ...artifact.payload.alternativeNames]
        : artifact.payload.columns!,
      rows = artifact.payload.rows!;
    // Source excerpts are complete table cells, not AI paraphrases.
    const examples = rows[0]!,
      timing = rows[1]!;
    if (presentation === 'OBJECT') {
      text(
        'question',
        /planned/i.test(artifact.payload.columns![1]!) &&
          /unknown/i.test(artifact.payload.columns![2]!)
          ? 'Can you plan for the expense?'
          : 'Compare the two alternatives',
        80,
        385,
        840,
        115,
        50,
        'proof',
        false,
      );
      paper('left', 80, 565, 390, 570, 'accentSoft');
      paper('right', 530, 670, 390, 570, 'bgAlt');
      text('leftLabel', columns[1]!, 110, 590, 330, 180, 46, 'proof', true);
      text('leftExamples', `${examples[0]}: ${examples[1]}`, 110, 870, 330, 240, 38, 'proof', true);
      text('rightLabel', columns[2]!, 560, 695, 330, 170, 46, 'proof', true);
      text(
        'rightExamples',
        `${examples[0]}: ${examples[2]}`,
        560,
        970,
        330,
        240,
        38,
        'proof',
        true,
      );
      text('leftMeaning', artifact.payload.columns![1]!, 110, 745, 330, 90, 34, 'proof', true);
      text('rightMeaning', artifact.payload.columns![2]!, 560, 850, 330, 75, 34, 'proof', true);
    } else {
      paper('reference', 80, 455, 840, 790);
      text('leftLabel', columns[1]!, 115, 490, 755, 95, 48, 'proof', true);
      text('leftExamples', `${examples[0]}: ${examples[1]}`, 115, 620, 755, 130, 38, 'proof', true);
      text('rightLabel', columns[2]!, 115, 855, 755, 80, 48, 'proof', true);
      text(
        'rightExamples',
        `${examples[0]}: ${examples[2]}`,
        115,
        985,
        755,
        130,
        38,
        'proof',
        true,
      );
    }
    void timing;
  } else {
    seed = 'save-more-list';
    title = artifact.kind === 'ACTION_CHECKLIST' ? 'Actions to take' : 'Ideas to consider';
    const grammar =
      presentation === 'OBJECT'
        ? presentationGrammar(artifact)
        : { id: 'IDEAS_LIST' as const, items: (artifact.payload.items ?? []).slice(0, 4) };
    const actionParts = decomposeActionSet(
      grammar.items.map((item) => ({ ...item, sourceText: exactItem(item) })),
      (part) =>
        topology !== 'rows-checklist' ||
        (grammar.items.length <= 6 && part.primary.length <= 30 && part.secondary.length <= 60),
    );
    const hook = readerHook;
    if (topology === 'two-step-cards' || topology === 'two-step-split') {
      seed = 'step-sequence';
      title = hook ?? (fullRoutine ? 'Do these steps' : 'Do these first');
      const size = readerHookSize(title);
      text(
        'kicker',
        grammar.chips ? 'TWO STEPS' : 'TWO-STEP START',
        80,
        168,
        400,
        40,
        30,
        'proof',
        false,
        { tracking: 0.14 },
      );
      text('headline', title, 80, 218, 840, 200, size, 'headline', false, { fitMin: size - 12 });
      if (topology === 'two-step-split') {
        // Side-by-side split: two half-canvas panels joined by an arrow — a
        // materially different composition from the stacked cards.
        const cardW = 380,
          gap = 60;
        const cardTop = 460,
          cardH = grammar.chips ? 440 : 560;
        grammar.items.slice(0, 2).forEach((item, i) => {
          const x = 80 + i * (cardW + gap);
          paper(`card${i}`, x, cardTop, cardW, cardH, i === 0 ? 'accentSoft' : 'bgAlt');
          paper(`badgepad${i}`, x + 24, cardTop + 24, 72, 72, 'accent');
          text(`badge${i}`, String(i + 1), x + 24, cardTop + 24, 72, 72, 40, 'decor', false, {
            fgRole: 'onAccent',
            align: 'center',
          });
          const parts = actionParts[i];
          if (parts) {
            text(
              `step${i}`,
              parts.primary.toUpperCase(),
              x + 24,
              cardTop + 116,
              cardW - 48,
              96,
              38,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 30, tracking: 0.02 },
            );
            text(
              `stepdetail${i}`,
              parts.secondary,
              x + 24,
              cardTop + 222,
              cardW - 48,
              cardH - 250,
              28,
              'proof',
              true,
              { fitMin: 26 },
            );
          } else {
            text(
              `step${i}`,
              exactItem(item),
              x + 24,
              cardTop + 116,
              cardW - 48,
              cardH - 140,
              36,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 28, forceText: true },
            );
          }
        });
        text('flowArrow', '→', 462, cardTop + cardH / 2 - 44, 56, 88, 56, 'decor', false, {
          align: 'center',
        });
      } else {
        const cardGap = 40;
        const cardTop = 475,
          cardH = grammar.chips ? 290 : 345;
        grammar.items.slice(0, 2).forEach((item, i) => {
          const y = cardTop + i * (cardH + cardGap);
          paper(`card${i}`, 80, y, 840, cardH, i === 0 ? 'accentSoft' : 'bgAlt');
          paper(`badgepad${i}`, 110, y + (cardH - 96) / 2, 96, 96, 'accent');
          text(`badge${i}`, String(i + 1), 110, y + (cardH - 96) / 2, 96, 96, 56, 'decor', false, {
            fgRole: 'onAccent',
            align: 'center',
          });
          const parts = actionParts[i];
          if (parts) {
            // PRIMARY action dominates; timing/qualifiers stay readable below.
            text(
              `step${i}`,
              parts.primary.toUpperCase(),
              240,
              y + 26,
              650,
              92,
              40,
              i === 0 ? 'dominant' : 'proof',
              true,
              {
                fitMin: 32,
                tracking: 0.02,
              },
            );
            text(
              `stepdetail${i}`,
              parts.secondary,
              240,
              y + 128,
              650,
              cardH - 156,
              28,
              'proof',
              true,
              {
                fitMin: 26,
              },
            );
          } else {
            text(
              `step${i}`,
              exactItem(item),
              240,
              y + 28,
              650,
              cardH - 56,
              40,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 32 },
            );
          }
        });
      }
      grammar.chips?.slice(0, 3).forEach((chip, i) => {
        const x = 80 + i * 287;
        paper(`chip${i}`, x, 1108, 272, 162, 'bgAlt');
        text(
          `chipname${i}`,
          titleCase(chip.name),
          x + 18,
          1122,
          236,
          chip.examples ? 82 : 128,
          34,
          'proof',
          true,
          {
            fitMin: 28,
          },
        );
        if (chip.examples)
          text(
            `chipex${i}`,
            chip.examples.replace(/,\s*/g, ' · '),
            x + 18,
            1204,
            236,
            58,
            26,
            'proof',
            true,
          );
      });
    } else if (topology.startsWith('steps-')) {
      seed = 'step-sequence';
      title = hook ?? (fullRoutine ? 'Do these steps' : 'Do these first');
      const size = readerHookSize(title);
      text(
        'headline',
        semanticHeadlineLines(title, 17),
        80,
        160,
        840,
        200,
        size,
        'headline',
        false,
        {
          fitMin: size - 12,
        },
      );
      const n = Math.min(grammar.items.length, 5);
      // Compression only when the detail tier genuinely fits the card: a
      // secondary needs ~30px per ~43-character line at the 26px floor.
      const detailFits = (_secondary: string, detailH: number) =>
        actionParts.every(
          (part) => part !== null && detailH >= 34 + Math.ceil(part.secondary.length / 43) * 30,
        );
      if (topology === 'steps-action-cards') {
        // Grouped action cards: full-width cards with a number chip, the
        // PRIMARY headline and the secondary detail — no shared rail.
        const gap = 24;
        const top = 430,
          bottom = 1240;
        const cardH = Math.floor((bottom - top - (n - 1) * gap) / n);
        grammar.items.slice(0, n).forEach((item, i) => {
          const y = top + i * (cardH + gap);
          paper(`card${i}`, 80, y, 840, cardH, i === 0 ? 'accentSoft' : 'bgAlt');
          paper(`badgepad${i}`, 108, y + (cardH - 68) / 2, 68, 68, 'accent');
          text(`badge${i}`, String(i + 1), 108, y + (cardH - 68) / 2, 68, 68, 38, 'decor', false, {
            fgRole: 'onAccent',
            align: 'center',
          });
          const parts = actionParts[i];
          if (parts && detailFits(parts.secondary, cardH - 104)) {
            text(
              `step${i}`,
              parts.primary.toUpperCase(),
              204,
              y + 12,
              690,
              80,
              36,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 30, tracking: 0.02 },
            );
            text(
              `stepdetail${i}`,
              parts.secondary,
              204,
              y + 96,
              690,
              cardH - 104,
              28,
              'proof',
              true,
              { fitMin: 26 },
            );
          } else {
            text(
              `step${i}`,
              exactItem(item),
              204,
              y + 12,
              690,
              cardH - 24,
              34,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 28, forceText: true },
            );
          }
        });
      } else if (topology === 'steps-flow') {
        // Flow: ordered bands joined by explicit downward arrows — the order
        // is the visual, not a badge rail.
        const arrowGap = 44;
        const top = 430,
          bottom = 1240;
        const bandH = Math.floor((bottom - top - (n - 1) * arrowGap) / n);
        grammar.items.slice(0, n).forEach((item, i) => {
          const y = top + i * (bandH + arrowGap);
          paper(`band${i}`, 80, y, 840, bandH, i === 0 ? 'accentSoft' : 'bgAlt');
          const parts = actionParts[i];
          const lead = `${i + 1}. `;
          if (parts && detailFits(parts.secondary, bandH - 104)) {
            text(
              `step${i}`,
              lead + parts.primary.toUpperCase(),
              116,
              y + 12,
              768,
              80,
              36,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 30, tracking: 0.02, forceText: true },
            );
            text(
              `stepdetail${i}`,
              parts.secondary,
              116,
              y + 96,
              768,
              bandH - 104,
              28,
              'proof',
              true,
              { fitMin: 26 },
            );
          } else {
            text(
              `step${i}`,
              lead + exactItem(item),
              116,
              y + 12,
              768,
              bandH - 24,
              34,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 28, forceText: true },
            );
          }
          if (i < n - 1)
            text(`arrow${i}`, '↓', 462, y + bandH + 2, 76, 40, 34, 'decor', false, {
              align: 'center',
            });
        });
      } else if (topology === 'steps-timeline') {
        // Timeline: a left spine of period chips — only for sources whose own
        // steps carry timing (day/week cadence or explicit ordering words).
        const top = 430,
          bottom = 1240;
        const blockH = Math.floor((bottom - top) / n);
        grammar.items.slice(0, n).forEach((item, i) => {
          const y = top + i * blockH;
          const chip =
            TIMING_LABEL.test(item.label) && words(item.label).length <= 4
              ? item.label.replace(/:$/, '')
              : `Step ${i + 1}`;
          const chipH = Math.min(110, blockH - 16);
          paper(`chipPad${i}`, 80, y + 8, 190, chipH, 'accent');
          text(`chip${i}`, chip, 92, y + 8 + 10, 166, chipH - 20, 28, 'decor', false, {
            fgRole: 'onAccent',
            align: 'center',
            forceText: true,
          });
          const parts = actionParts[i];
          const primaryH = n <= 4 ? 84 : 64;
          if (parts && detailFits(parts.secondary, blockH - primaryH - 20)) {
            text(
              `step${i}`,
              parts.primary.toUpperCase(),
              320,
              y + 8,
              580,
              primaryH,
              36,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 30, tracking: 0.02 },
            );
            text(
              `stepdetail${i}`,
              parts.secondary,
              320,
              y + primaryH + 8,
              580,
              blockH - primaryH - 20,
              28,
              'proof',
              true,
              { fitMin: 26 },
            );
          } else {
            text(
              `step${i}`,
              exactItem(item),
              320,
              y + 8,
              580,
              blockH - 20,
              32,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 28, forceText: true },
            );
          }
        });
        nodes.push({
          id: 'timelineSpine',
          kind: 'RULE',
          role: 'decor',
          box: { x: 288 / 1000, y: top / 1500, w: 6 / 1000, h: (bottom - top) / 1500 },
        });
      } else {
        const span = 1235 - 440,
          blockH = Math.floor(span / n);
        grammar.items.slice(0, n).forEach((item, i) => {
          const y = 440 + i * blockH;
          paper(`badgepad${i}`, 80, y + (blockH - 84) / 2, 84, 84, 'accent');
          text(`badge${i}`, String(i + 1), 80, y + (blockH - 84) / 2, 84, 84, 48, 'decor', false, {
            fgRole: 'onAccent',
            align: 'center',
          });
          const parts = actionParts[i];
          const primaryH = n <= 4 ? 88 : 72;
          if (parts && detailFits(parts.secondary, blockH - primaryH - 20)) {
            text(
              `step${i}`,
              parts.primary.toUpperCase(),
              200,
              y + 8,
              660,
              primaryH,
              40,
              i === 0 ? 'dominant' : 'proof',
              true,
              {
                fitMin: 32,
                tracking: 0.02,
              },
            );
            text(
              `stepdetail${i}`,
              parts.secondary,
              200,
              y + primaryH + 8,
              660,
              blockH - primaryH - 20,
              28,
              'proof',
              true,
              {
                fitMin: 26,
              },
            );
          } else {
            text(
              `step${i}`,
              exactItem(item),
              200,
              y + 8,
              660,
              blockH - 16,
              40,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 32, forceText: true },
            );
          }
        });
      }
    } else if (topology.startsWith('rows-')) {
      title = hook ?? 'Actions to take';
      const size = readerHookSize(title);
      text('headline', title, 80, 160, 840, 200, size, 'headline', false, {
        fitMin: size - 12,
      });
      if (topology === 'rows-checklist-poster') {
        // Compact checklist poster: two columns of checkbox lines — a poster
        // you pin, not a document you read. Labels are the source's own short
        // labels (compatibility gate), so nothing is compressed away.
        const n = grammar.items.length;
        const rows = Math.ceil(n / 2);
        const colW = 400;
        const top = 420,
          bottom = 1240;
        const rowH = Math.floor((bottom - top) / rows);
        grammar.items.forEach((item, i) => {
          const col = Math.floor(i / rows);
          const x = 80 + col * (colW + 40);
          const y = top + (i % rows) * rowH;
          text(`check${i}`, '□', x, y + (rowH - 52) / 2, 46, 52, 34, 'decor');
          const parts = actionParts[i];
          if (
            parts &&
            actionParts.every(
              (part) => part !== null && part.primary.length <= 30 && part.secondary.length <= 64,
            )
          ) {
            text(
              `item${i}`,
              parts.primary.toUpperCase(),
              x + 58,
              y + 6,
              colW - 58,
              76,
              32,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 26, tracking: 0.02 },
            );
            if (parts.secondary)
              text(
                `itemdetail${i}`,
                parts.secondary,
                x + 58,
                y + 84,
                colW - 58,
                rowH - 94,
                26,
                'proof',
                true,
              );
          } else {
            text(
              `item${i}`,
              exactItem(item),
              x + 58,
              y + 4,
              colW - 58,
              rowH - 12,
              30,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 26, forceText: true },
            );
          }
        });
      } else if (topology === 'rows-checklist-grid') {
        // Checklist grid: bounded cells, each an action card with its check.
        const n = grammar.items.length;
        const rows = Math.ceil(n / 2);
        const gap = 18;
        const top = 420,
          bottom = 1240;
        const cardW = Math.floor((840 - gap) / 2);
        const cardH = Math.floor((bottom - top - (rows - 1) * gap) / rows);
        grammar.items.forEach((item, i) => {
          const x = 80 + (i % 2) * (cardW + gap);
          const y = top + Math.floor(i / 2) * (cardH + gap);
          paper(`card${i}`, x, y, cardW, cardH, i === 0 ? 'accentSoft' : 'bgAlt');
          text(`check${i}`, '□', x + 20, y + 18, 40, 46, 30, 'decor');
          text(
            `item${i}`,
            item.label,
            x + 20,
            y + 70,
            cardW - 40,
            cardH - 84,
            30,
            i === 0 ? 'dominant' : 'proof',
            true,
            { fitMin: 26, forceText: true },
          );
        });
      } else {
        const n = grammar.items.length,
          rowH = Math.floor((1240 - 430) / n);
        grammar.items.forEach((item, i) => {
          const y = 430 + i * rowH;
          text(`check${i}`, '□', 80, y + (rowH - 56) / 2, 50, 56, 36, 'decor');
          // Dense lists (7+) render full source sentences: compressing them
          // would starve either tier below the feed floor. Within 6 rows a
          // compressed pair must fit its line budget or the full source renders.
          const parts = n <= 6 ? actionParts[i] : null;
          const fits = parts;
          if (fits && parts) {
            text(
              `item${i}`,
              parts.primary.toUpperCase(),
              150,
              y + 4,
              690,
              56,
              34,
              i === 0 ? 'dominant' : 'proof',
              true,
              {
                fitMin: 28,
                tracking: 0.02,
              },
            );
            text(`itemdetail${i}`, parts.secondary, 150, y + 62, 690, rowH - 72, 26, 'proof', true);
          } else {
            text(
              `item${i}`,
              exactItem(item),
              150,
              y + 6,
              690,
              rowH - 12,
              36,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 26, forceText: true },
            );
          }
        });
      }
    } else if (artifact.payload.decision && presentation === 'OBJECT') {
      // Decision: every source condition stacked, then the two outcomes —
      // condition → choice legible at feed size. When the source states BOTH
      // sides' conditions (paired Choose-X-when lists), a split register shows
      // each outcome with its own verbatim conditions — never fabricated.
      seed = 'two-paths-two-weeks';
      const d = artifact.payload.decision;
      if (
        !d.conditions.length ||
        d.conditions.length >
          (d.noConditions?.length ? 6 : topology === 'decision-condition-cards' ? 4 : 3) ||
        (d.noConditions?.length ?? 0) > 6
      )
        throw new Error('ARTIFACT_CAPACITY: all decision conditions must be visible');
      title = d.question;
      const yesLanguage = d.conditions.length === 1 ? 'YES' : 'YES TO ALL';
      if (d.noConditions?.length) {
        // New split card: the question wraps at safe semantic boundaries.
        const qLines = semanticHeadlineLines(title, 22);
        const qSize = twoLineHookSize(qLines);
        text('headline', qLines, 80, 160, 840, 180, qSize, 'headline', false, {
          fitMin: qSize - 14,
          forceText: true,
        });
      } else if (topology !== 'decision-condition-panels') {
        // New single-sided topologies: a long question never clips — the
        // article's own hook headlines, the question stays a readable line.
        const articleHookText = readerHook;
        if (articleHookText && title.length > 40) {
          const hSize = hookSize(articleHookText);
          text('headline', articleHookText, 80, 160, 840, 190, hSize, 'headline', false, {
            fitMin: hSize - 12,
            forceText: true,
          });
          text('question', title, 80, 362, 840, 94, 30, 'proof', false, { forceText: true });
        } else {
          const qLines = semanticHeadlineLines(title, 22);
          const qSize = twoLineHookSize(qLines);
          text('headline', qLines, 80, 160, 840, 180, qSize, 'headline', false, {
            fitMin: qSize - 14,
            forceText: true,
          });
        }
      } else {
        // Legacy single-sided decision: original sizing, unchanged behavior.
        const qSize = readerHookSize(title);
        text('headline', title, 80, 160, 840, 180, qSize, 'headline', false, {
          fitMin: qSize - 14,
          forceText: true,
        });
      }
      // A rendered question line pushes the content start down with it.
      const decisionContentTop = nodes.some((nd) => nd.id === 'question') ? 480 : 420;
      if (d.noConditions?.length) {
        const leftConditions = d.conditions;
        const rightConditions = d.noConditions;
        const top = 380,
          bottom = 1240;
        const headerH = Math.max(74, Math.ceil(Math.max(d.yes.length, d.no.length) / 14) * 42 + 28);
        const leftRowH = Math.floor((bottom - top - headerH) / leftConditions.length);
        const rightRowH = Math.floor((bottom - top - headerH) / rightConditions.length);
        paper('leftPad', 80, top, 410, bottom - top, 'accentSoft');
        paper('rightPad', 510, top, 410, bottom - top, 'bgAlt');
        text(
          'yesLabel',
          d.yes.toUpperCase(),
          104,
          top + 14,
          362,
          headerH - 24,
          36,
          'dominant',
          true,
          {
            tracking: 0.08,
            fitMin: 34,
          },
        );
        text('noLabel', d.no.toUpperCase(), 534, top + 14, 362, headerH - 24, 36, 'proof', true, {
          tracking: 0.08,
          fitMin: 34,
        });
        leftConditions.forEach((condition, i) => {
          const y = top + headerH + i * leftRowH;
          text(
            `condition${i}`,
            condition,
            94,
            y + 8,
            382,
            leftRowH - 16,
            leftConditions.length + rightConditions.length > 6 ? 30 : 36,
            'proof',
            true,
            {
              fitMin: 28,
              forceText: true,
            },
          );
        });
        rightConditions.forEach((condition, i) => {
          const y = top + headerH + i * rightRowH;
          text(
            `noCondition${i}`,
            condition,
            524,
            y + 8,
            382,
            rightRowH - 16,
            leftConditions.length + rightConditions.length > 6 ? 30 : 36,
            'proof',
            true,
            {
              fitMin: 28,
              forceText: true,
            },
          );
        });
      } else if (topology === 'decision-tree') {
        // Decision tree: the conditions form a question chain on the left;
        // branches lead to the two outcomes on the right. Same verbatim
        // conditions/outcomes as the stacked layout, materially different
        // composition (chain + branch, not stack + footer).
        if (!nodes.some((nd) => nd.id === 'question'))
          text('instruction', 'Answer every line:', 80, 355, 840, 46, 30, 'proof', false, {
            tracking: 0.06,
          });
        const conditions = d.conditions;
        const chainX = 80,
          chainW = 520;
        const top = decisionContentTop;
        const nodeH = conditions.length >= 3 ? 150 : 190;
        const gap = 24;
        conditions.forEach((condition, i) => {
          const y = top + i * (nodeH + gap);
          paper(`conditionpad${i}`, chainX, y, chainW, nodeH, i === 0 ? 'accentSoft' : 'bgAlt');
          text(
            `condition${i}`,
            condition,
            chainX + 28,
            y + 18,
            chainW - 56,
            nodeH - 36,
            36,
            i === 0 ? 'dominant' : 'proof',
            true,
            { fitMin: 28, forceText: true },
          );
          if (i < conditions.length - 1)
            text(
              `chainArrow${i}`,
              '↓',
              chainX + chainW / 2 - 20,
              y + nodeH + 2,
              40,
              22,
              26,
              'decor',
            );
        });
        const branchX = 640,
          branchW = 280;
        paper('yespad', branchX, top, branchW, 340, 'accent');
        text(
          'yesLabel',
          d.conditions.length === 1 ? 'YES' : 'ALL YES',
          branchX + 24,
          top + 18,
          branchW - 48,
          34,
          28,
          'proof',
          false,
          {
            fgRole: 'onAccent',
            tracking: 0.1,
          },
        );
        text('yesAnswer', d.yes, branchX + 24, top + 66, branchW - 48, 250, 38, 'dominant', true, {
          fgRole: 'onAccent',
          fitMin: 28,
          forceText: true,
        });
        const noTop = top + 380;
        paper('nopad', branchX, noTop, branchW, 340, 'bgAlt');
        text(
          'noLabel',
          d.conditions.length === 1 ? 'NO' : 'ANY NO',
          branchX + 24,
          noTop + 18,
          branchW - 48,
          34,
          28,
          'proof',
          false,
          {
            tracking: 0.1,
          },
        );
        text('noAnswer', d.no, branchX + 24, noTop + 66, branchW - 48, 250, 38, 'proof', true, {
          fitMin: 28,
          forceText: true,
        });
        text('branchYesArrow', '→', 600, top + 140, 38, 56, 40, 'decor', false, {
          align: 'center',
        });
        text('branchNoArrow', '→', 600, noTop + 140, 38, 56, 40, 'decor', false, {
          align: 'center',
        });
      } else if (topology === 'decision-condition-cards') {
        // Condition cards: a bounded card grid of the source's own conditions
        // with an outcome strip — checklist-card reading, not a stacked flow.
        const conditions = d.conditions;
        const cols = conditions.length <= 2 ? conditions.length : 2;
        const rows = Math.ceil(conditions.length / cols);
        const gap = 18;
        const top = decisionContentTop,
          gridBottom = 1000;
        const cardW = Math.floor((840 - (cols - 1) * gap) / cols);
        const cardH = Math.floor((gridBottom - top - (rows - 1) * gap) / rows);
        conditions.forEach((condition, i) => {
          const x = 80 + (i % cols) * (cardW + gap);
          const y = top + Math.floor(i / cols) * (cardH + gap);
          paper(`card${i}`, x, y, cardW, cardH, i === 0 ? 'accentSoft' : 'bgAlt');
          text(`cardQ${i}`, 'CHECK', x + 20, y + 16, cardW - 40, 44, 26, 'proof');
          text(
            `condition${i}`,
            condition,
            x + 20,
            y + 74,
            cardW - 40,
            cardH - 88,
            32,
            i === 0 ? 'dominant' : 'proof',
            true,
            { fitMin: 26, forceText: true },
          );
        });
        const stripY = 1030;
        paper('yespad', 80, stripY, 410, 210, 'accent');
        text('yesLabel', yesLanguage, 104, stripY + 16, 350, 34, 28, 'proof', false, {
          fgRole: 'onAccent',
          tracking: 0.1,
        });
        text('yesAnswer', d.yes, 104, stripY + 60, 350, 130, 38, 'dominant', true, {
          fgRole: 'onAccent',
          fitMin: 28,
          forceText: true,
        });
        paper('nopad', 510, stripY, 410, 210, 'bgAlt');
        text('noLabel', 'OTHERWISE', 534, stripY + 16, 350, 34, 28, 'proof', false, {
          tracking: 0.1,
        });
        text('noAnswer', d.no, 534, stripY + 60, 350, 130, 38, 'proof', true, {
          fitMin: 28,
          forceText: true,
        });
      } else {
        text(
          'instruction',
          d.conditions.length === 1 ? 'If this applies:' : 'If every condition applies:',
          80,
          360,
          840,
          50,
          32,
          'proof',
          false,
          { tracking: 0.04 },
        );
        d.conditions.forEach((condition, i) => {
          const y = 430 + i * 150;
          paper(`conditionpad${i}`, 80, y, 840, 120, i === 0 ? 'accentSoft' : 'bgAlt');
          text(
            `condition${i}`,
            condition,
            110,
            y + 18,
            780,
            84,
            40,
            i === 0 ? 'dominant' : 'proof',
            true,
            {
              fitMin: 28,
              forceText: true,
            },
          );
        });
        const panelsY = 900;
        paper('yespad', 80, panelsY, 410, 240, 'accent');
        paper('nopad', 510, panelsY, 410, 240, 'bgAlt');
        text('yesLabel', yesLanguage, 110, panelsY + 16, 350, 34, 28, 'proof', false, {
          fgRole: 'onAccent',
          tracking: 0.1,
        });
        text('yesAnswer', d.yes, 110, panelsY + 60, 350, 160, 40, 'dominant', true, {
          fgRole: 'onAccent',
          fitMin: 28,
          forceText: true,
        });
        text('noLabel', 'OTHERWISE', 540, panelsY + 16, 350, 34, 28, 'proof', false, {
          tracking: 0.1,
        });
        text('noAnswer', d.no, 540, panelsY + 60, 350, 160, 40, 'proof', true, {
          fitMin: 28,
          forceText: true,
        });
      }
    } else if (artifact.payload.tracker && presentation === 'OBJECT') {
      // Challenge tracker: a period rail with one check-off action per row.
      seed = 'step-sequence';
      title = readerHook ?? 'Day-by-day tracker';
      const size = readerHookSize(title);
      text('headline', title, 80, 160, 840, 200, size, 'headline', false, {
        fitMin: size - 12,
        forceText: true,
      });
      const tracker = artifact.payload.tracker;
      const n = tracker.entries.length;
      if (topology === 'tracker-calendar') {
        // Calendar grid: one cell per period — days/weeks read as a calendar
        // page you cross off, not a list you read. Only for sources whose own
        // periods are all numbered (day/week N).
        const entries = tracker.entries.slice(0, 8);
        const cols = entries.length <= 4 ? 2 : 2;
        const rows = Math.ceil(entries.length / cols);
        const gap = 16;
        const top = 420,
          bottom = 1240;
        const cellW = Math.floor((840 - (cols - 1) * gap) / cols);
        const cellH = Math.floor((bottom - top - (rows - 1) * gap) / rows);
        entries.forEach((entry, i) => {
          const x = 80 + (i % cols) * (cellW + gap);
          const y = top + Math.floor(i / cols) * (cellH + gap);
          paper(`cell${i}`, x, y, cellW, cellH, i === 0 ? 'accentSoft' : 'bgAlt');
          text(
            `daynum${i}`,
            sourcePeriod(entry, i).toUpperCase(),
            x + 20,
            y + 14,
            cellW - 40,
            40,
            32,
            i === 0 ? 'dominant' : 'proof',
            true,
            {
              tracking: 0.08,
              fitMin: packageMetadata?.version === 'content-package@2' ? 32 : 26,
              forceText: true,
            },
          );
          text(
            `row${i}`,
            entry.label,
            x + 20,
            y + (packageMetadata?.version === 'content-package@2' ? 80 : 58),
            cellW - 68,
            cellH - (packageMetadata?.version === 'content-package@2' ? 96 : 72),
            packageMetadata?.version === 'content-package@2' ? 40 : 28,
            'proof',
            true,
            {
              fitMin: packageMetadata?.version === 'content-package@2' ? 40 : 26,
              forceText: true,
            },
          );
          text(`check${i}`, '□', x + cellW - 46, y + 14, 34, 38, 28, 'decor');
        });
      } else if (topology === 'tracker-checkoff') {
        // Check-off composition: a column of large check boxes with the
        // action beside each — progress IS the visual.
        const entries = tracker.entries.slice(0, 7);
        const top = 430,
          bottom = 1240;
        const rowH = Math.floor((bottom - top) / entries.length);
        entries.forEach((entry, i) => {
          const y = top + i * rowH;
          text(`check${i}`, '□', 84, y + 10, 96, 96, 64, 'decor', false, {
            fgRole: 'accent',
          });
          text(
            `daynum${i}`,
            sourcePeriod(entry, i).toUpperCase(),
            220,
            y + 12,
            700,
            36,
            28,
            'proof',
            false,
            {
              tracking: 0.1,
              forceText: true,
            },
          );
          text(
            `row${i}`,
            entry.label,
            220,
            y + 52,
            700,
            rowH - 62,
            30,
            i === 0 ? 'dominant' : 'proof',
            true,
            { fitMin: 26, forceText: true },
          );
        });
      } else {
        const top = 430,
          bottom = 1240;
        const rowH = Math.floor((bottom - top) / n);
        // Consistent grammar: compress EVERY row or none — mixed casing reads
        // as two different pins on one canvas.
        const rows = tracker.entries.slice(0, 8);
        const compactPeriodRail =
          packageMetadata?.version === 'content-package@2' &&
          narrativePresentationContract(packageMetadata.narrativeOutput).sourceBodySpacing;
        // Size the label column for the literal period labels, rather than
        // spending 200px on short Day labels and clipping the useful action.
        // All copy, row heights and existing font floors stay unchanged.
        const periodW = compactPeriodRail
            ? Math.min(
                200,
                Math.max(
                  90,
                  Math.ceil(
                    Math.max(...rows.map((entry, i) => sourcePeriod(entry, i).length)) * 40 * 0.55 +
                      20,
                  ),
                ),
              )
            : packageMetadata?.version === 'content-package@2'
              ? 200
              : 150,
          rowX = 80 + periodW + 30,
          rowW = 850 - rowX;
        const compressed = rows.map((entry) => decomposeAction(entry.label));
        const allFit = compressed.every(
          (parts) =>
            parts !== null &&
            parts.primary.length <= 26 &&
            parts.secondary.length <= 52 &&
            parts.secondary.length > 0,
        );
        rows.forEach((entry, i) => {
          const y = top + i * rowH;
          paper(`rowpad${i}`, 80, y + 4, periodW, rowH - 10, 'accent');
          text(
            `daynum${i}`,
            sourcePeriod(entry, i),
            80,
            y + (rowH - 52) / 2,
            periodW,
            52,
            40,
            'decor',
            false,
            {
              fgRole: 'onAccent',
              align: 'center',
            },
          );
          const parts = compressed[i];
          if (allFit && parts) {
            text(
              `row${i}`,
              parts.primary.toUpperCase(),
              rowX,
              y + 6,
              rowW,
              50,
              32,
              i === 0 ? 'dominant' : 'proof',
              true,
              {
                fitMin: 26,
                tracking: 0.02,
                ...(compactPeriodRail
                  ? { typographyRole: 'reader' as const, lineHeight: 1.24 }
                  : {}),
              },
            );
            text(
              `rowdetail${i}`,
              parts.secondary,
              rowX,
              y + 58,
              rowW,
              rowH - 66,
              26,
              'proof',
              true,
              compactPeriodRail ? { typographyRole: 'reader', lineHeight: 1.24 } : {},
            );
          } else {
            text(
              `row${i}`,
              entry.label,
              rowX,
              y + 6,
              rowW,
              rowH - 14,
              32,
              i === 0 ? 'dominant' : 'proof',
              true,
              {
                fitMin: 26,
                ...(compactPeriodRail
                  ? { typographyRole: 'reader' as const, lineHeight: 1.24 }
                  : {}),
              },
            );
          }
          text(`check${i}`, '□', 880, y + (rowH - 46) / 2, 44, 46, 32, 'decor');
        });
      }
    } else if (artifact.payload.worksheet && presentation === 'OBJECT') {
      // Copyable worksheet: field labels with fill-in rules. The headline is
      // the article's own opening words — never placeholder scaffolding. Five
      // materially different certified topologies (vertical form, card grid,
      // ledger split, split planner, fill-in card) keep a Pinterest profile
      // from repeating one shape; the choice is deterministic per artifact
      // and history-aware at batch time.
      seed = 'save-more-list';
      // Default stays FORM so every retained worksheet re-renders pixel-stable;
      // the batch layer passes the history-aware choice explicitly.
      const wsTopology: WorksheetTopology = chosenWorksheetTopology ?? 'FORM';
      chosenWorksheetTopology = wsTopology;
      const titleWords = article.title
        .split(/:\s/)[0]!
        .split(/\s+/)
        .filter((w) => !/^(?:a|an|the)$/i.test(w));
      let cut = Math.min(4, titleWords.length);
      while (
        cut > 2 &&
        /^(?:that|which|who|and|or|to|of|for|with|your)\b/i.test(titleWords[cut - 1]!)
      )
        cut--;
      const shortened = titleWords
        .slice(0, cut)
        .join(' ')
        .replace(/[.,;:]+$/, '');
      const fullSegment = (article.title.split(/[:?]/)[0] ?? article.title).trim();
      // A shortened headline must never lose one side of an A-or-B, strand a
      // connective, or drop the noun that completes the meaning: only accept a
      // cut that is semantically whole, otherwise fit the complete title.
      const hook = readerHook;
      title =
        (hook ? semanticShortTitle(hook, article.title) : null) ??
        semanticShortTitle(shortened, article.title) ??
        fullSegment;
      // Two-line display budget: 22 chars fit near the 64px floor; the fit
      // probe may still shrink a hair, always above the 58px feed-hook gate.
      const wrappedTitle = semanticHeadlineLines(title, 22);
      const size = wrappedTitle.includes('\n')
        ? twoLineHookSize(wrappedTitle)
        : hookSize(wrappedTitle);
      text('kicker', 'COPY THIS', 80, 168, 400, 40, 30, 'proof', false, { tracking: 0.14 });
      // Leave room for two full display lines above the fields (start 460).
      // Short hooks use the normal strong anchor tier; give natural wrapping
      // room instead of shrinking them below the quiet-canvas anchor gate.
      text('headline', wrappedTitle, 80, 218, 840, 240, size, 'headline', false, {
        fitMin: size - 12,
        forceText: true,
      });
      const fields = artifact.payload.worksheet.fields.slice(0, 6);
      if (wsTopology === 'CARD_GRID') {
        // Card-grid worksheet: 2×N bordered cards, each a labeled field with
        // its own write-in rule — a grid of small forms, not one long form.
        const n = fields.length;
        const cols = 2;
        const rows = Math.ceil(n / cols);
        const top = 460,
          bottom = 1240;
        const gap = 18;
        const cardW = Math.floor((840 - (cols - 1) * gap) / cols);
        const cardH = Math.floor((bottom - top - (rows - 1) * gap) / rows);
        fields.forEach((field, i) => {
          const col = i % cols;
          const row = Math.floor(i / cols);
          const x = 80 + col * (cardW + gap);
          const y = top + row * (cardH + gap);
          paper(`card${i}`, x, y, cardW, cardH, i === 0 ? 'accentSoft' : 'bgAlt');
          text(
            `fieldLabel${i}`,
            field.label.toUpperCase(),
            x + 24,
            y + 20,
            cardW - 48,
            60,
            fields.length > 4 ? 30 : 32,
            i === 0 ? 'dominant' : 'proof',
            true,
            { tracking: 0.06, fitMin: 24 },
          );
          text(
            `rule${i}`,
            '＿'.repeat(fields.length > 4 ? 7 : 9),
            x + 24,
            y + Math.floor(cardH * 0.52),
            cardW - 48,
            40,
            30,
            'decor',
          );
          text(`hint${i}`, 'write in', x + 24, y + cardH - 44, cardW - 48, 30, 26, 'proof', false, {
            tracking: 0.08,
          });
        });
      } else if (wsTopology === 'LEDGER_SPLIT') {
        // Ledger worksheet: a split register — label column left, write-in
        // column right, ruled rows like a paper ledger page.
        const n = fields.length;
        const top = 480,
          bottom = 1240;
        const rowH = Math.floor((bottom - top) / n);
        text('colLabel', 'FIELD', 104, top - 44, 380, 34, 26, 'proof', false, { tracking: 0.12 });
        text('colWrite', 'YOUR ENTRY', 540, top - 44, 380, 34, 26, 'proof', false, {
          tracking: 0.12,
        });
        fields.forEach((field, i) => {
          const y = top + i * rowH;
          nodes.push({
            id: `ledgerRule${i}`,
            kind: 'RULE',
            role: 'decor',
            box: { x: 80 / 1000, y: (y + rowH - 8) / 1500, w: 840 / 1000, h: 8 / 1500 },
          });
          if (i === 0) paper(`rowPad${i}`, 80, y, 840, rowH - 8, 'accentSoft');
          text(
            `fieldLabel${i}`,
            field.label.toUpperCase(),
            104,
            y + Math.floor((rowH - 76) / 2),
            380,
            76,
            34,
            i === 0 ? 'dominant' : 'proof',
            true,
            { tracking: 0.06, fitMin: 28 },
          );
          nodes.push({
            id: `entryRule${i}`,
            kind: 'RULE',
            role: 'decor',
            box: {
              x: 540 / 1000,
              y: (y + Math.floor(rowH / 2)) / 1500,
              w: 350 / 1000,
              h: 8 / 1500,
            },
          });
        });
      } else if (wsTopology === 'SPLIT') {
        // Split planner: the plan's own fields as chips on a top band, then a
        // ruled 'your version' band to copy them into — a split worksheet, not
        // a form. Semantically honest: the reader copies the plan structure.
        const n = fields.length;
        const planTop = 460,
          planBottom = 800;
        text('planBandLabel', 'THE PLAN FIELDS', 104, planTop - 34, 400, 34, 26, 'proof', false, {
          tracking: 0.12,
        });
        // Two columns keep each chip's label on one measured line.
        const chipCols = Math.min(2, n);
        const chipRows = Math.ceil(n / chipCols);
        const chipGap = 14;
        const chipW = Math.floor((840 - (chipCols - 1) * chipGap) / chipCols);
        const chipH = Math.floor((planBottom - planTop - (chipRows - 1) * chipGap) / chipRows);
        fields.forEach((field, i) => {
          const x = 80 + (i % chipCols) * (chipW + chipGap);
          const y = planTop + Math.floor(i / chipCols) * (chipH + chipGap);
          paper(`planChip${i}`, x, y, chipW, chipH, i === 0 ? 'accentSoft' : 'bgAlt');
          text(
            `fieldLabel${i}`,
            field.label.toUpperCase(),
            x + 18,
            y + Math.floor((chipH - 76) / 2),
            chipW - 36,
            76,
            34,
            i === 0 ? 'dominant' : 'proof',
            true,
            { tracking: 0.05, fitMin: 28, forceText: true },
          );
        });
        const copyTop = 860,
          copyBottom = 1240;
        text('yourBandLabel', 'YOUR VERSION', 104, copyTop - 34, 400, 34, 26, 'proof', false, {
          tracking: 0.12,
        });
        const copyH = Math.floor((copyBottom - copyTop) / n);
        fields.forEach((field, i) => {
          const y = copyTop + i * copyH;
          const namedEntry = packageMetadata?.version === 'content-package@2';
          nodes.push({
            id: `copyRule${i}`,
            kind: 'RULE',
            role: 'decor',
            box: {
              x: (namedEntry ? 510 : 80) / 1000,
              y: (y + copyH - 8) / 1500,
              w: (namedEntry ? 410 : 840) / 1000,
              h: 8 / 1500,
            },
          });
          if (namedEntry)
            text(`copyLabel${i}`, field.label, 96, y + 8, 390, copyH - 16, 40, 'proof', true, {
              fitMin: 40,
              forceText: true,
            });
          else {
            text(`copyDot${i}`, '→', 96, y + 8, 40, 40, 28, 'decor');
            text(`hint${i}`, 'write in', 150, y + 10, 400, 32, 26, 'proof', false, {
              tracking: 0.08,
            });
          }
        });
      } else if (wsTopology === 'FILL_IN_CARD') {
        // Structured fill-in card: ONE bordered card holding the whole
        // worksheet — a pocket planner rather than a page form.
        const n = fields.length;
        const cardX = 110,
          cardW = 780;
        const cardTop = 460,
          cardBottom = 1240;
        paper('fillCard', cardX, cardTop, cardW, cardBottom - cardTop, 'accentSoft');
        const padTop = cardTop + 70;
        const rowH = Math.floor((cardBottom - padTop - 60) / n);
        text('cardTag', 'FILL IN', cardX + cardW - 190, cardTop + 18, 170, 38, 28, 'proof', false, {
          tracking: 0.14,
        });
        fields.forEach((field, i) => {
          const y = padTop + i * rowH;
          text(
            `fieldLabel${i}`,
            field.label.toUpperCase(),
            cardX + 44,
            y + 4,
            cardW - 88,
            76,
            34,
            i === 0 ? 'dominant' : 'proof',
            true,
            { tracking: 0.06, fitMin: 28 },
          );
          text(`rule${i}`, '＿'.repeat(12), cardX + 44, y + 84, cardW - 88, rowH - 94, 32, 'decor');
        });
      } else {
        // Classic vertical form: stacked labels with long write-in rules.
        const n = fields.length;
        const top = 440,
          bottom = 1240;
        const rowH = Math.floor((bottom - top) / n);
        fields.forEach((field, i) => {
          const y = top + i * rowH;
          text(
            `fieldLabel${i}`,
            field.label.toUpperCase(),
            104,
            y + 6,
            792,
            48,
            34,
            i === 0 ? 'dominant' : 'proof',
            true,
            {
              tracking: 0.06,
              fitMin: 28,
            },
          );
          // A write-in rule: a long underscore line the reader fills on paper/screen.
          text(`rule${i}`, '＿'.repeat(14), 104, y + 58, 792, rowH - 70, 34, 'decor');
        });
      }
    } else if (topology === 'category-cards' || topology === 'category-grid') {
      seed = 'save-more-list';
      title =
        artifact.payload.utilityRole === 'CATEGORY_SET'
          ? (hook ?? article.title.split(':')[0]!)
          : (categoryHeadline(grammar.items.length) ?? hook ?? 'Ideas to consider');
      const size = readerHookSize(title);
      text('headline', title, 80, 160, 840, 200, size, 'headline', false, {
        fitMin: size - 12,
      });
      if (topology === 'category-grid') {
        // Category grid: the same labelled groups as a 2-column card grid —
        // quadrant reading instead of a stacked list.
        const n = grammar.items.length;
        const cols =
          artifact.payload.utilityRole === 'CATEGORY_SET' &&
          n > 6 &&
          packageMetadata?.version !== 'content-package@2'
            ? 3
            : 2;
        const rows = Math.ceil(n / cols);
        const gap = 18;
        const top = 420,
          bottom = 1240;
        const cardW = Math.floor((840 - gap) / cols);
        const cardH = Math.floor((bottom - top - (rows - 1) * gap) / rows);
        grammar.items.slice(0, n).forEach((item, i) => {
          const x = 80 + (i % cols) * (cardW + gap);
          const y = top + Math.floor(i / cols) * (cardH + gap);
          paper(`card${i}`, x, y, cardW, cardH, i === 0 ? 'accentSoft' : 'bgAlt');
          if (artifact.payload.utilityRole === 'CATEGORY_SET') {
            // Exact source category names; explanatory sentences remain in
            // the bound artifact and destination, never rewritten as claims.
            text(
              `category${i}`,
              item.label,
              x + 18,
              y + 14,
              cardW - 36,
              cardH - 28,
              36,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 28, forceText: true },
            );
            return;
          }
          const category = decomposeCategoryItem(item.label, item.detail);
          const name = category?.name ?? item.detail;
          text(
            `groupname${i}`,
            name,
            x + 24,
            y + 20,
            cardW - 48,
            cardH * 0.5,
            34,
            i === 0 ? 'dominant' : 'proof',
            true,
            { fitMin: 28, forceText: true },
          );
          if (category?.examples)
            text(
              `groupex${i}`,
              category.examples,
              x + 24,
              y + cardH - 96,
              cardW - 48,
              80,
              26,
              'proof',
              true,
              { fitMin: 26, forceText: true },
            );
        });
      } else {
        const n = grammar.items.length;
        const listTop = 450,
          listBottom = 1240;
        const cardH = Math.floor((listBottom - listTop - (n - 1) * 16) / n);
        grammar.items.slice(0, n).forEach((item, i) => {
          const y = listTop + i * (cardH + 16);
          paper(`card${i}`, 80, y, 840, cardH, i === 0 ? 'accentSoft' : 'bgAlt');
          const category = decomposeCategoryItem(item.label, item.detail);
          if (category) {
            // The semantic NAME is the useful content and dominates; the group
            // letter is metadata and never outranks it.
            const textX = category.index ? 208 : 104;
            const textW = 840 - (textX - 80) - 24;
            if (category.index) {
              paper(`indexpad${i}`, 104, y + (cardH - 64) / 2, 64, 64, 'accent');
              text(
                `groupindex${i}`,
                category.index,
                104,
                y + (cardH - 64) / 2,
                64,
                64,
                32,
                'decor',
                false,
                {
                  fgRole: 'onAccent',
                  align: 'center',
                },
              );
            }
            const nameH = category.examples ? 58 : 74;
            text(
              `groupname${i}`,
              category.name,
              textX,
              y + (cardH - nameH - 46) / 2,
              textW,
              nameH,
              36,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 30, forceText: true },
            );
            if (category.examples)
              text(
                `groupex${i}`,
                category.examples,
                textX,
                y + (cardH - nameH - 46) / 2 + nameH + 8,
                textW,
                40,
                26,
                'proof',
                true,
              );
          } else {
            text(
              `grouplabel${i}`,
              item.label.toUpperCase(),
              104,
              y + 16,
              160,
              30,
              26,
              'proof',
              true,
              {
                tracking: 0.1,
              },
            );
            const body = parseGroupBody(item.detail);
            const name = body?.name ?? item.detail;
            text(
              `groupname${i}`,
              name,
              270,
              y + 14,
              620,
              cardH - 76,
              36,
              i === 0 ? 'dominant' : 'proof',
              true,
              { fitMin: 30, forceText: true },
            );
            if (body?.examples)
              text(
                `groupex${i}`,
                body.examples.replace(/,\s*/g, ' · '),
                270,
                y + cardH - 56,
                620,
                44,
                28,
                'proof',
                true,
                { fitMin: 26, forceText: true },
              );
          }
        });
      }
    } else {
      text('headline', title, 80, 160, 840, 250, 96, 'headline');
      const items = (artifact.payload.items ?? []).slice(0, 4);
      items.forEach((item, i) => {
        const y = 445 + i * 195;
        text(`check${i}`, '□', 80, y, 60, 70, 48);
        text(`item${i}`, item.label, 165, y, 725, 80, 44, 'proof', true);
        if (item.detail.trim())
          text(`detail${i}`, item.detail, 165, y + 85, 725, 95, 34, 'proof', true);
      });
    }
  }
  text(
    'cta',
    ['package-design@3', 'package-design@4'].includes(artifact.payload.sourceDesignVersion ?? '')
      ? packageReaderCta(
          artifact,
          narrativePresentationContract(packageMetadata?.narrativeOutput).literalReaderCta
            ? readContentPlan(article.content.contentPlan).readerPromise?.kind
            : undefined,
        )
      : artifact.payload.utilityRole === 'QUESTION_FILTER'
        ? 'Read the explanation of these questions'
        : artifact.continuation.kind === 'CALCULATOR'
          ? 'Use the calculator for your own numbers'
          : artifact.kind === 'CHECKLIST'
            ? 'Read the notes behind these examples'
            : artifact.kind === 'ACTION_CHECKLIST'
              ? fullRoutine
                ? 'Read the full steps in the article'
                : 'Use the full routine in the article'
              : 'Read the explanation of these choices',
    80,
    1300,
    840,
    70,
    32,
    'cta',
    false,
    { variant: 'TEXT_LINE' },
  );
  text('url', 'budgettrellis.com', 80, 1390, 840, 35, 26, 'brand');
  if (packageMetadata?.version === 'content-package@2')
    for (let i = nodes.length - 1; i >= 0; i--)
      if (nodes[i]!.id === 'kicker' || /^hint\d+$/.test(nodes[i]!.id)) nodes.splice(i, 1);
  const purposeParts =
    packageMetadata?.articleWriting === 'WHOLE_ARTICLE'
      ? packagePurposeParts(packageUtilityLabel!, artifact.payload.alternativeNames)
      : null;
  const decomposedPurpose = purposeParts?.qualification ? purposeParts : null;
  if (decomposedPurpose) {
    const firstTop = Math.min(
      ...nodes
        .filter((n) => ['proof', 'dominant', 'context'].includes(n.role))
        .map((n) => n.box.y * 1500),
    );
    const height = decomposedPurpose.qualification.length > 40 ? 108 : 56;
    text(
      'headlineQualification',
      decomposedPurpose.qualification,
      80,
      firstTop - height - 12,
      840,
      height,
      44,
      'context',
      false,
      { fitMin: 44, forceText: true, typographyRole: 'reader', lineHeight: 1.15 },
    );
  }
  for (const n of nodes) {
    if (packageMetadata?.version === 'content-package@2' && n.role === 'headline') {
      n.text = decomposedPurpose?.primary ?? packageUtilityLabel!;
      n.box = {
        x: 0.08,
        y: 0.085,
        w: 0.84,
        h:
          (['package-design@3', 'package-design@4'].includes(
            artifact.payload.sourceDesignVersion ?? '',
          ) && (artifact.payload.reference?.entries.length ?? 0) >= 7
            ? 330
            : 410) / 1500,
      };
      n.lineHeight = 1.15;
      n.fitMin = 88;
      n.fitMax = 96;
      if (
        packageMetadata.articleWriting === 'WHOLE_ARTICLE' ||
        narrativePresentationContract(packageMetadata.narrativeOutput).coherentUtilityCopy
      ) {
        const firstCopyTop = Math.min(
          ...nodes
            .filter(
              (node) => node.id !== n.id && ['proof', 'dominant', 'context'].includes(node.role),
            )
            .map((node) => node.box.y),
        );
        if (Number.isFinite(firstCopyTop))
          n.box.h = Math.min(n.box.h, Math.max(0, firstCopyTop - n.box.y - 0.008));
        // 80 / 40 retains the existing 2.0 hierarchy gate. Fitting chooses
        // the largest whole-copy headline that stays above the useful body.
        n.fitMin = 80;
        if (packageMetadata.articleWriting === 'WHOLE_ARTICLE') {
          n.box.x = 0.08;
          n.box.w = 0.84;
          n.box.y = 0.085;
          n.box.h = Math.max(0, firstCopyTop - n.box.y - 0.002);
          n.lineHeight = 1.15;
          n.fitMin = 88;
        }
        // A checked calculation has a source-owned numeric result as its
        // dominant anchor. Let its complete purpose title fit above that
        // anchor; the unchanged feed readability and hierarchy gates still
        // assess the actual fitted title, numeric result, and body together.
        if (
          artifact.payload.checkedCalculation &&
          nodes.some(
            (node) =>
              node.kind === 'NUMBER' && node.role === 'dominant' && (node.fitMin ?? 0) >= 80,
          )
        )
          n.fitMin = 72;
      }
    }
    if (
      packageMetadata?.version === 'content-package@2' &&
      n.kind === 'TEXT' &&
      ['proof', 'dominant'].includes(n.role) &&
      !/^daynum|^period|^column/.test(n.id)
    ) {
      if (
        narrativePresentationContract(packageMetadata.narrativeOutput).coherentUtilityCopy &&
        /^option\d+$/.test(n.id)
      ) {
        n.typographyRole = 'reader';
        n.lineHeight = 1.24;
      }
      if (
        narrativePresentationContract(packageMetadata.narrativeOutput).coherentUtilityCopy &&
        /^item\d+$/.test(n.id) &&
        artifact.payload.actionOrder === 'UNORDERED'
      )
        n.lineHeight = 1.24;
      n.fitMin = Math.max(40, n.fitMin ?? 40);
      n.fitMax = Math.max(n.fitMin, n.fitMax ?? 40);
      // Long reader copy needs a text face distinct from the display hook.
      // Apply one coherent face to comparable siblings; exact copy and font
      // floors are unchanged. Numeric anchors keep their display treatment.
      if (
        /^(?:category|step|detail|condition|value\d+_)/.test(n.id) ||
        (/^item/.test(n.id) && artifact.payload.actionOrder === 'UNORDERED')
      ) {
        n.typographyRole = 'reader';
        n.lineHeight = ['package-design@3', 'package-design@4'].includes(
          artifact.payload.sourceDesignVersion ?? '',
        )
          ? (n.lineHeight ?? 1.24)
          : 1.24;
      }
    }
    if (
      packageMetadata?.version === 'content-package@2' &&
      !packageUtilityDrawn &&
      n.role !== 'headline' &&
      n.box.y >= 0.28 &&
      n.box.y < 0.84
    ) {
      n.box.y = (550 + ((n.box.y * 1500 - 420) * 730) / 820) / 1500;
      n.box.h *= 730 / 820;
    }
    if (n.id === 'leftLabel' || n.id === 'item0') n.role = 'dominant';
    if (n.kind === 'NUMBER' && n.text) n.variant = 'scene-anchor';
  }
  const grammarId =
    artifact.kind === 'CALCULATION' || artifact.kind === 'COMPARISON' || presentation !== 'OBJECT'
      ? undefined
      : presentationGrammar(artifact).id;
  // Material topology drives the process/branch/timeline markers and the
  // connector visuals; legacy grammar ids stay equivalent for retained renders.
  const processTopologies: ArtifactTopologyId[] = [
    'two-step-cards',
    'two-step-split',
    'steps-numbered-rail',
    'steps-action-cards',
    'steps-flow',
  ];
  const isProcess =
    artifact.payload.actionOrder !== 'UNORDERED' &&
    (processTopologies.includes(topology) ||
      grammarId === 'TWO_STEP_FLOW' ||
      grammarId === 'NUMBERED_STEPS');
  const isTimeline = topology === 'steps-timeline';
  const plan = parseDesignPlan({
    version: 'design-plan@1',
    conceptId: `artifact-${artifact.id}`,
    territory: 'EDITORIAL_PRINT',
    composition: presentation === 'OBJECT' ? 'ASYMMETRIC_SPLIT' : 'VERTICAL_STACK',
    typography: 'EDITORIAL_SERIF',
    texture: 'FLAT',
    brandTreatment: 'TOP_SMALL',
    ctaTreatment: 'TEXT_LINE',
    canvas: { width: 1000, height: 1500, margin: 70 },
    nodes,
  } satisfies DesignPlan);
  const seedValue =
    CONCEPT_LIBRARY.find((s) => s.id === seed) ??
    CONCEPT_LIBRARY.find((s) => s.id === 'two-paths-two-weeks')!;
  const concept = {
    ...conceptFromSeed(seedValue, 'artifact'),
    communicationMode: 'REFERENCE_SAVE' as const,
    primaryHookKind: 'STATEMENT' as const,
    topology: isTimeline
      ? ('TIMELINE' as const)
      : isProcess
        ? ('PROCESS' as const)
        : topology === 'tracker-calendar'
          ? ('CALENDAR' as const)
          : topology === 'worksheet-ledger-split' || topology === 'calculation-ledger'
            ? ('LEDGER' as const)
            : artifact.kind === 'CALCULATION'
              ? ('EQUATION' as const)
              : artifact.kind === 'COMPARISON'
                ? ('COMPARISON' as const)
                : artifact.payload.branches
                  ? ('DECISION' as const)
                  : ('CHECKLIST' as const),
    texture: 'FLAT' as const,
  };
  const rendered = renderDesignPlan(plan, facts, 'sage', []);
  // Only validated source-bound nodes are eligible. Existing legacy markup has no such markers.
  let html = rendered.html;
  if (artifact.kind === 'WORKSHEET' && topology === 'worksheet-form' && presentation === 'OBJECT') {
    // A write-in rule must span the actual field. Underscore glyphs rendered
    // as short left-hand stubs, leaving most of the form unusable.
    const rules = plan.nodes.filter((n) => /^rule\d+$/.test(n.id));
    html = html.replace(/<section data-region="rule\d+"[\s\S]*?<\/section>/g, '');
    const paths = rules
      .map((n) => {
        const x = Math.round(n.box.x * 1000),
          y = Math.round(n.box.y * 1500 + Math.min(64, n.box.h * 750));
        return `<path d="M${x} ${y} H${Math.round((n.box.x + n.box.w) * 1000)}"/>`;
      })
      .join('');
    html = html.replace(
      '</body>',
      `<svg aria-hidden="true" viewBox="0 0 1000 1500" style="position:absolute;inset:0;width:1000px;height:1500px;pointer-events:none"><g fill="none" stroke="#285744" stroke-width="2">${paths}</g></svg></body>`,
    );
  }
  if ((artifact.kind === 'COMPARISON' || artifact.payload.branches) && presentation === 'OBJECT') {
    const panelIds =
      packageMetadata?.version === 'content-package@2'
        ? plan.nodes
            .filter((n) =>
              /^cell\d+_|^branch\d+$|^conditionPanel\d+$|^outcomePanel\d+$|^optionPanel\d+$|^dimensionBand\d+$/.test(
                n.id,
              ),
            )
            .map((n) => n.id)
        : ['left', 'right'];
    for (const id of panelIds) {
      const node = plan.nodes.find((n) => n.id === id);
      if (!node) continue;
      const box = node.box;
      const start = `aria-hidden="true" style="position:absolute;left:${Math.round(box.x * 1000)}px;top:${Math.round(box.y * 1500)}px`;
      html = html.replace(start, `class="branch-panel" ${start}`);
    }
  }
  if (isProcess) {
    // The numbered badges are the process markers; the connector visualizes
    // the order the source itself states (ordered steps), nothing more. A
    // flow without badge pads (steps-flow) carries its order in the numbered
    // step lines themselves.
    const markerNodes = plan.nodes.filter((x) => /^badge/.test(x.id));
    const stepNodes = plan.nodes.filter((x) => /^step\d+$/.test(x.id));
    for (const n of markerNodes.length ? markerNodes : stepNodes)
      html = html.replace(`data-region="${n.id}"`, `class="step-badge" data-region="${n.id}"`);
  }
  if (isTimeline) {
    const spine = plan.nodes.find((n) => n.id === 'timelineSpine');
    if (spine) {
      const start = `aria-hidden="true" style="position:absolute;left:${Math.round(spine.box.x * 1000)}px;top:${Math.round(spine.box.y * 1500)}px`;
      html = html.replace(start, `class="timeline-spine" ${start}`);
    }
  }
  const planSourceComparison =
    artifact.kind === 'COMPARISON' && Boolean(artifact.payload.planSource);
  if (presentation === 'OBJECT' && !planSourceComparison) {
    let path =
      artifact.kind === 'COMPARISON'
        ? '<path d="M500 505 Q500 535 275 545 L275 565 M500 505 Q500 550 725 600 L725 670"/>'
        : artifact.kind === 'CALCULATION'
          ? packageMetadata?.version === 'content-package@2'
            ? ''
            : '<path d="M505 675 L540 675 M735 940 Q735 955 560 960 L560 980"/>'
          : '';
    if (topology === 'two-step-cards') {
      const badges = [0, 1]
        .map((i) => plan.nodes.find((n) => n.id === `badgepad${i}`)?.box)
        .filter((b): b is NonNullable<typeof b> => Boolean(b))
        .sort((a, b) => a.y - b.y);
      if (badges.length === 2) {
        const x = Math.round((badges[0]!.x + badges[0]!.w / 2) * 1000);
        path = `<path d="M${x} ${Math.round((badges[0]!.y + badges[0]!.h) * 1500)} L${x} ${Math.round(badges[1]!.y * 1500)}"/>`;
      }
    } else if (topology === 'steps-numbered-rail') {
      const pads = plan.nodes
        .filter((n) => /^badgepad/.test(n.id))
        .map((n) => n.box)
        .sort((a, b) => a.y - b.y);
      if (pads.length >= 2) {
        const x = Math.round((pads[0]!.x + pads[0]!.w / 2) * 1000);
        path = `<path d="M${x} ${Math.round((pads[0]!.y + pads[0]!.h / 2) * 1500)} L${x} ${Math.round((pads[pads.length - 1]!.y + pads[pads.length - 1]!.h / 2) * 1500)}"/>`;
      }
    }
    if (path)
      html = html.replace(
        '</body>',
        `<svg aria-hidden="true" viewBox="0 0 1000 1500" style="position:absolute;inset:0;width:1000px;height:1500px;pointer-events:none"><g fill="none" stroke="#285744" stroke-width="5">${path}</g></svg></body>`,
      );
  }
  for (const id of claims)
    html = html.replace(
      `data-region="${id}"`,
      `data-artifact-claim="${artifact.id}:${artifactHash(
        resolveCopy(
          plan.nodes.find((n) => n.id === id)!.text ??
            plan.nodes
              .find((n) => n.id === id)!
              .items?.map((i) => i.value ?? '')
              .join(' ') ??
            '',
          facts
            ? factView(facts)
            : { display: {} as ReturnType<typeof factView>['display'], value: {} },
        ),
      ).slice(0, 16)}" data-region="${id}"`,
    );
  return {
    ...rendered,
    quality: {
      ...rendered.quality,
      materialityFidelity: materialityFor(concept).fidelityCheck(html),
      canvas: canvasBalance(plan.nodes),
      packageSourceIssues: packagePresentationIssues(artifact, article, rendered.texts),
    },
    html,
    concept,
    artifact,
    presentation,
    claims,
    worksheetTopology: chosenWorksheetTopology,
    /** The material topology actually rendered (catalog id). */
    topology,
  };
}

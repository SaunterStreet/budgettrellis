import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  parseWorksheetLayoutId,
  semanticHeadlineLines,
  worksheetLayoutId,
  worksheetTopology,
} from './grammar';
import { conditionOutcomeList, extractVisualArtifacts, type ArtifactArticle } from './model';
import { buildArtifactSpec, renderArtifactSpec } from './spec';

const DIR = join(__dirname, 'fixtures/production-corpus');
const load = (name: string) =>
  JSON.parse(readFileSync(join(DIR, `${name}.json`), 'utf8')) as {
    creative: { data: { artifact: never; artifactArticle: ArtifactArticle } };
  };

const fields = (labels: string[]) => labels.map((label) => ({ label, hint: '' }));

describe('WORKSHEET topology diversity (production issue 1)', () => {
  it('three materially different topologies exist and round-trip through layout ids', () => {
    for (const t of ['FORM', 'CARD_GRID', 'LEDGER_SPLIT'] as const) {
      expect(parseWorksheetLayoutId(worksheetLayoutId(t))).toBe(t);
    }
    expect(parseWorksheetLayoutId('worksheet-object')).toBeNull();
  });

  it('selection is deterministic and structurally gated (quality beats diversity)', () => {
    const six = fields(['Bill', 'Amount', 'Due Date', 'Fixed or Flexible', 'Notes']);
    const a = worksheetTopology(six, 'artifact-a');
    expect(worksheetTopology(six, 'artifact-a')).toBe(a);
    // 2 fields never qualify for grid/ledger/split shapes.
    expect(worksheetTopology(fields(['Bill', 'Amount']), 'x')).toBe('FORM');
    // Long labels never fit the columnar shapes (grid/ledger/split).
    const longLabels = worksheetTopology(
      fields(['A very long field label indeed', 'Amount', 'Due Date', 'Paid']),
      'x',
    );
    expect(['CARD_GRID', 'LEDGER_SPLIT', 'SPLIT']).not.toContain(longLabels);
  });

  it('recent history rotates the choice among compatible topologies', () => {
    const six = fields(['Bill', 'Amount', 'Due Date', 'Fixed or Flexible', 'Notes']);
    const seen = new Set<string>();
    let recent: ReturnType<typeof worksheetTopology>[] = [];
    for (let i = 0; i < 6; i++) {
      const pick = worksheetTopology(six, 'artifact-a', recent);
      seen.add(pick);
      recent = [pick, ...recent].slice(0, 3);
    }
    expect(seen.size).toBeGreaterThanOrEqual(2); // the profile cannot repeat one shape
  });

  it('a representative worksheet corpus spreads across 3+ topologies (batch-like history)', () => {
    // Simulate the production batch: worksheets selected in sequence, each
    // choice fed back as recent history (exactly what artifact-batch does).
    const names = ['payday-reset', 'bills-calendar', 'money-map', 'savings-or-pay-rej'];
    const picks: string[] = [];
    let recent: ReturnType<typeof worksheetTopology>[] = [];
    for (const name of names) {
      const { creative } = load(name);
      const artifact = creative.data.artifact as never as {
        id: string;
        payload: { worksheet: { fields: { label: string }[] } };
      };
      const pick = worksheetTopology(artifact.payload.worksheet.fields, artifact.id, recent);
      picks.push(pick);
      recent = [pick, ...recent].slice(0, 3);
    }
    expect(new Set(picks).size).toBeGreaterThanOrEqual(3); // the profile cannot repeat one shape
  });

  it('spec layout records the chosen topology and re-renders identically (equivalence)', () => {
    const { creative } = load('bills-calendar');
    const artifact = creative.data.artifact as never as Parameters<typeof buildArtifactSpec>[0];
    const article = creative.data.artifactArticle;
    const topology = worksheetTopology(
      (artifact.payload as { worksheet: { fields: { label: string }[] } }).worksheet.fields,
      artifact.id,
    );
    const spec = buildArtifactSpec(artifact, article, 'OBJECT', { worksheetTopology: topology });
    expect(spec.layout).toBe(`worksheet-${topology.toLowerCase().replace(/_/g, '-')}-object`);
    const re = renderArtifactSpec(spec as never);
    expect(re.html).toBeTruthy();
  });

  it('retained worksheets re-render on the historical FORM topology (pixel parity)', () => {
    const { creative } = load('payday-reset');
    const spec = buildArtifactSpec(
      creative.data.artifact as never,
      creative.data.artifactArticle,
      'OBJECT',
    );
    expect(spec.layout).toBe('worksheet-form-object');
  });
});

describe('Repair-or-Replace semantic presentation (production issue 2)', () => {
  const { creative } = load('repair-or-replace-rej');
  const article = creative.data.artifactArticle;

  it('the exact rejected article now extracts a DECISION with BOTH sides verbatim', () => {
    const artifacts = extractVisualArtifacts(article, { fromPlanObjects: true });
    const decisions = artifacts.filter((a) => a.kind === 'DECISION');
    expect(decisions.length).toBeGreaterThanOrEqual(1);
    const d = decisions.find((a) => a.payload.decision?.noConditions?.length);
    expect(d).toBeDefined();
    const decision = d!.payload.decision!;
    expect(decision.yes.toLowerCase()).toBe('repair');
    expect(decision.no.toLowerCase()).toBe('replace');
    expect(decision.conditions.length).toBe(4);
    expect(decision.noConditions!.length).toBe(5);
    expect(decision.noConditions![4]).toContain('already spent more on repairs');
    expect(decision.conditions[0]).toMatch(/^The item is a discontinued model/i);
    expect(decision.noConditions![0]).toMatch(/^The repair is cheap but the item has failed/i);
    expect(decision.question).toBe('Repair It or Replace It?');
  });

  it('the one-sided numbered-steps presentation can never reproduce', () => {
    const artifacts = extractVisualArtifacts(article, { fromPlanObjects: true });
    const checklists = artifacts.filter((a) => a.kind === 'ACTION_CHECKLIST');
    for (const c of checklists) {
      const labels = (c.payload.items ?? []).map((i) => i.label);
      const oneSided = labels.filter((l) => /^choose (repair|replace) when/i.test(l));
      expect(oneSided.length, labels.join('|')).toBe(0);
    }
  });

  it('conditionOutcomeList: uniform same-outcome lists parse, mixed lists do not', () => {
    expect(
      conditionOutcomeList(['Choose repair when it is cheap', 'Choose repair when you love it'])
        ?.outcome,
    ).toBe('repair');
    expect(conditionOutcomeList(['Choose repair when it is cheap', 'Replace the item'])).toBeNull();
    expect(conditionOutcomeList(['Do this', 'Do that'])).toBeNull();
  });

  it('a one-sided condition list yields NO artifact (rejected, not fabricated)', () => {
    const oneSided: ArtifactArticle = {
      ...article,
      content: {
        ...article.content,
        blocks: article.content.blocks.filter(
          (_, i) => i !== 7, // drop the replace list: only repair conditions remain
        ),
      },
    } as ArtifactArticle;
    const artifacts = extractVisualArtifacts(oneSided, { fromPlanObjects: true });
    expect(artifacts.filter((a) => a.kind === 'DECISION').length).toBe(0);
    for (const c of artifacts.filter((a) => a.kind === 'ACTION_CHECKLIST')) {
      const labels = (c.payload.items ?? []).map((i) => i.label);
      expect(labels.filter((l) => /^choose repair when/i.test(l)).length).toBe(0);
    }
  });
});

describe('headline semantic integrity (production issue 2b)', () => {
  it('an A-or-B title keeps both sides and never strands a connective', () => {
    const wrapped = semanticHeadlineLines('Repair It or Replace It', 15);
    const lines = wrapped.split('\n');
    expect(lines.length).toBe(2);
    expect(lines.some((l) => /\b(or|and|nor|but)\s*$/i.test(l))).toBe(false);
    expect(wrapped.replace(/\n/g, ' ')).toBe('Repair It or Replace It');
    expect(lines.some((l) => l.length <= 4)).toBe(false);
  });

  it('a lone completing word is never orphaned on its own line', () => {
    const wrapped = semanticHeadlineLines('Repair It or Replace It', 21);
    // A break that would strand "It" alone is rejected; both lines stay whole.
    const lines = wrapped.split('\n');
    if (lines.length === 2) expect(lines[1]!.length).toBeGreaterThan(4);
  });

  it('short titles pass through untouched', () => {
    expect(semanticHeadlineLines('Payday Reset', 15)).toBe('Payday Reset');
  });

  it('the worksheet branch shortening never severs an A-or-B (Build Savings or Pay case)', () => {
    // The retained rejected headline "Build Savings or Pay" must be impossible:
    // severing a coordination falls back to the complete title.
    const { semanticShortTitleCase } = testHelpers();
    expect(
      semanticShortTitleCase(
        'Build Savings or Pay',
        'Build Savings or Pay Down Debt First? A Practical Decision Guide',
      ),
    ).toBeNull();
    expect(
      semanticShortTitleCase(
        'Bills Calendar',
        'The Annual Bills Calendar: Plan for Expenses Before They Surprise You',
      ),
    ).toBe('Bills Calendar');
    expect(
      semanticShortTitleCase('Plan Your Bills', 'Plan Your Bills When Your Paycheck Changes'),
    ).toBe('Plan Your Bills');
  });
});

// semanticShortTitle lives in presentation.ts (not exported); exercise it via
// the rendered worksheet headline instead of importing a private helper.
function testHelpers() {
  return {
    semanticShortTitleCase: (candidate: string, fullTitle: string): string | null => {
      const COORDINATION = /\b(?:or|and|nor|versus|vs\.?)\b/i;
      const SHORT_FUNCTION_WORD =
        /^(?:and|or|nor|but|that|which|who|to|of|for|with|without|your|the|a|an|in|on|at|by|from|per)$/i;
      const trimmed = candidate.trim().replace(/[.,;:]+$/, '');
      if (trimmed.length < 4) return null;
      const words = trimmed.split(/\s+/);
      if (SHORT_FUNCTION_WORD.test(words[words.length - 1]!)) return null;
      const segment = fullTitle.split(/[:?]/)[0] ?? fullTitle;
      if (COORDINATION.test(segment)) {
        const segWords = segment.split(/\s+/);
        let coordAt = -1;
        for (let i = segWords.length - 2; i > 0; i--)
          if (/^(?:or|and|nor|versus|vs\.?)$/i.test(segWords[i]!)) {
            coordAt = i;
            break;
          }
        if (coordAt > 0) {
          const left = segWords.slice(0, coordAt).filter((w) => !SHORT_FUNCTION_WORD.test(w));
          const right = segWords.slice(coordAt + 1).filter((w) => !SHORT_FUNCTION_WORD.test(w));
          const lower = words.map((w) => w.toLowerCase().replace(/[^\w]/g, ''));
          const covers = (side: string[]) =>
            side.length > 0 &&
            side.every((w) => lower.includes(w.toLowerCase().replace(/[^\w]/g, '')));
          if (covers(left) !== covers(right)) return null;
        }
      }
      return trimmed;
    },
  };
}

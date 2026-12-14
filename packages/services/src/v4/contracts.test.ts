import { describe, it, expect } from 'vitest';
import { buildFactSheet } from '@budgettrellis/creative-engine';
import {
  factDictionary,
  resolveFactCopy,
  validateDirectionPool,
  criticSchema,
  creativeQuality,
  fingerprint,
  v4PolicySchema,
  REPAIR_MAPPING,
  type CreativeDirection,
} from './contracts';
import {
  directorRequest,
  criticRequest,
  approximateTokens,
  scaleProjection,
  type CreativeDirectorContext,
} from './prompts';
const facts = factDictionary(buildFactSheet({ title: 'Save $5,000 in a year', blocks: [] }));
const definitions = [
  ['NUMBER', 'number', 'HERO_NUMBER'],
  ['QUESTION', 'question', 'QUESTION_CARD'],
  ['HOW_TO', 'sequence', 'STEP_SEQUENCE'],
  ['LIST', 'checklist', 'CHECKLIST'],
  ['COMPARISON', 'comparison', 'BEFORE_AFTER'],
  ['CHALLENGE', 'timeline', 'PROGRESS_TRACKER'],
  ['BENEFIT', 'progress', 'PROGRESS_METER'],
  ['PROBLEM', 'decision', 'DECISION_TREE'],
  ['NUMBER', 'equation', 'CALCULATOR_CARD'],
  ['LIST', 'reference', 'STAT_GRID'],
] as const;
const pool = () => ({
  directions: definitions.map(([hookType, informationPattern, archetype], i) => ({
    id: 'direction_' + i,
    hookType,
    creativeIntent: [
      'highlight manageable daily transfers',
      'question the habit behind saving',
      'make automatic transfers procedural',
      'prepare a practical payday checklist',
      'compare monthly and weekly routines',
      'track milestone progress across the year',
      'show a visible progress checkpoint',
      'choose the transfer schedule that fits',
      'explain monthly goal arithmetic',
      'create a useful cadence reference',
    ][i]!,
    headlineTemplate: 'A practical plan for {fact:annual_goal}',
    supportingFactIds: ['annual_goal'],
    informationPattern,
    preferredArchetypes: [archetype],
    density: 'MEDIUM',
    backgroundMode: 'CODE',
    cta: 'See the savings plan',
  })),
});
const context = { facts, archetypes: definitions.map((x) => x[2]), photoAllowed: false };
describe('V4 editorial authority', () => {
  it('binds canonical figures, rejects invented ids/numeric literals and promises', () => {
    expect(resolveFactCopy('Save {fact:monthly_target} each month', facts)).toBe(
      'Save $416.67 each month',
    );
    for (const text of [
      'Save $999',
      'Save {fact:fake}',
      'Guaranteed {fact:annual_goal}',
      'Save 999',
      '{fact:monthly_target} {unbound}',
    ])
      expect(() => resolveFactCopy(text, facts)).toThrow();
  });
  it('accepts a structured varied pool', () =>
    expect(validateDirectionPool(pool(), context)).toHaveLength(10));
  it.each([
    'id',
    'fact',
    'hook',
    'intent',
    'json',
    'photo',
    'archetype',
    'duplicate',
    'mechanism',
    'numeric',
  ])('rejects adversarial director %s', (attack) => {
    const p = pool();
    const first = p.directions[0]!;
    if (attack === 'id') first.id = 'invalid id';
    if (attack === 'fact') first.supportingFactIds = ['unknown'];
    if (attack === 'hook') Object.assign(first, { hookType: 'WINNER' });
    if (attack === 'intent') first.creativeIntent = 'x'.repeat(101);
    if (attack === 'photo') first.backgroundMode = 'PHOTO';
    if (attack === 'archetype') Object.assign(first, { preferredArchetypes: ['MADE_UP'] });
    if (attack === 'duplicate') p.directions[1]!.id = first.id;
    if (attack === 'mechanism') Object.assign(first, { hookType: 'HOW_TO' });
    if (attack === 'numeric') first.headlineTemplate = 'Save $10,000';
    expect(() => validateDirectionPool(attack === 'json' ? 'not json' : p, context)).toThrow();
  });
  it('rejects relabeled number pool', () => {
    const p = pool();
    p.directions = p.directions.map((d, i) => ({
      ...d,
      hookType: 'NUMBER',
      informationPattern: 'number',
      creativeIntent: 'save a small amount each day ' + String.fromCharCode(97 + i),
    }));
    expect(() => validateDirectionPool(p, context)).toThrow();
  });
  it('rejects unknown critic reasons, prose, financial corrections and publication requests', () => {
    const good = {
      scrollStop: 'STRONG',
      saveWorthiness: 'HIGH',
      clickWorthiness: 'MEDIUM',
      oneSecondMessage: 'A useful savings plan',
      focalPoint: 'CLEAR',
      feedReadability: 'PASS',
      hierarchy: 'PASS',
      coldViewerContext: 'PASS',
      informationDensity: 'GOOD',
      visualPolish: 'GOOD',
      trustworthiness: 'PASS',
      problems: [],
    };
    expect(criticSchema.safeParse(good).success).toBe(true);
    for (const bad of [
      { ...good, problems: ['PUBLISH'] },
      { ...good, correction: '$999' },
      { ...good, publish: true },
      { ...good, oneSecondMessage: 'x'.repeat(101) },
    ])
      expect(criticSchema.safeParse(bad).success).toBe(false);
    const result = criticSchema.parse(good);
    expect(
      creativeQuality({
        math: false,
        render: true,
        fresh: true,
        distinct: true,
        humanApproved: true,
        critic: result,
      }),
    ).toBe('TECHNICALLY_BLOCKED');
    expect(
      creativeQuality({
        math: true,
        render: true,
        fresh: true,
        distinct: false,
        humanApproved: true,
        critic: result,
      }),
    ).toBe('DISTINCTNESS_BLOCKED');
    expect(
      creativeQuality({
        math: true,
        render: true,
        fresh: true,
        distinct: true,
        humanApproved: false,
        critic: result,
      }),
    ).toBe('READY_FOR_HUMAN_REVIEW');
    expect(REPAIR_MAPPING.PHOTO_TEXT_ARTIFACT).toBe('VISUAL');
  });
  it('cache identity changes for bytes hash, prompt, provider and intent', () => {
    const base = { image: 'sha:a', prompt: 'v1', provider: 'a', intent: 'how-to' };
    for (const key of Object.keys(base))
      expect(fingerprint({ ...base, [key]: 'different' })).not.toBe(fingerprint(base));
    expect(fingerprint({ a: 1, b: 2 })).toBe(fingerprint({ b: 2, a: 1 }));
  });
  it('defaults all V4 features off and bounds spend/repair policy', () => {
    expect(v4PolicySchema.parse({})).toMatchObject({
      grammar: false,
      director: false,
      critic: false,
      dailyUsd: 0,
      monthlyUsd: 0,
      maxRepairPasses: 1,
    });
    expect(() => v4PolicySchema.parse({ maxRepairPasses: 3 })).toThrow();
  });
  it('bounds context and projects calls without invented dollars', () => {
    const c: CreativeDirectorContext = {
      articleIdentity: 'revision',
      title: 'Save $5,000 in a year',
      angle: 'Make regular transfers',
      facts,
      headings: ['Choose a cadence'],
      platform: 'Pinterest',
      batch: {
        identity: 'batch3',
        hooks: { NUMBER: 3, CHALLENGE: 3 },
        archetypes: { HERO_CARD_ROW: 2 },
      },
      history: [],
      capabilities: {
        grammarVersion: 'layout-grammar@v4',
        archetypes: context.archetypes,
        patterns: [],
        photo: false,
      },
      performance: { sample: 'INSUFFICIENT_DATA', signals: [] },
    };
    const req = directorRequest(c);
    expect(approximateTokens(req.prompt + (req.system ?? ''))).toBeLessThan(3000);
    expect(() => directorRequest({ ...c, angle: 'x'.repeat(10000) })).toThrow();
    const critic = criticRequest({
      intent: pool().directions[0] as CreativeDirection,
      facts,
      recipeId: 'v4.test',
      hardQa: { math: true, render: true, distinct: true },
    });
    expect(critic.prompt).not.toContain('base64');
    expect(
      scaleProjection({
        directorInput: 1500,
        directorOutput: 1800,
        criticInput: 650,
        criticOutput: 200,
        repairShare: 0.1,
      }).map((x) => [x.directorCalls, x.primaryCriticCalls, x.repairCriticCalls, x.estimatedUsd]),
    ).toEqual([
      [17, 100, 10, null],
      [84, 500, 50, null],
      [167, 1000, 100, null],
    ]);
  });
});

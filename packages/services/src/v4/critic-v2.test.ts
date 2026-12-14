import { describe, it, expect } from 'vitest';
import {
  criticSchema,
  criticSchemaV2,
  creativeQuality,
  criticVerdict,
  fingerprint,
  CRITIC_VERSION,
} from './contracts';
import { criticRequest, approximateTokens } from './prompts';
const base = {
  scrollStop: 'STRONG',
  saveWorthiness: 'HIGH',
  clickWorthiness: 'MEDIUM',
  oneSecondMessage: 'Move a paycheck transfer toward an annual savings goal',
  focalPoint: 'CLEAR',
  feedReadability: 'PASS',
  hierarchy: 'PASS',
  coldViewerContext: 'PASS',
  informationDensity: 'GOOD',
  visualPolish: 'GOOD',
  trustworthiness: 'PASS',
  problems: [],
};
const full = {
  ...base,
  oneSecondClarity: 'CLEAR',
  informationValue: 'HIGH',
  genericness: 'LOW',
  familySemanticFidelity: 'PASS',
  evidence: [
    {
      dimension: 'FAMILY_SEMANTIC_FIDELITY',
      observation: 'The flow connects incoming pay, a savings transfer, and accumulating deposits.',
    },
  ],
};
describe('visual-critic@v2 structured advisory contract', () => {
  it('requires the new dimensions and bounded evidence while retaining v1 reading', () => {
    expect(criticSchema.parse(base)).toEqual(base);
    expect(criticSchemaV2.safeParse(base).success).toBe(false);
    expect(criticSchemaV2.parse(full)).toEqual(full);
    for (const change of [
      { score: 9.9 },
      { publish: true },
      { genericness: 'AMAZING' },
      { problems: ['INVENTED_CODE'] },
      { evidence: [{ dimension: 'POLISH', observation: 'x'.repeat(161) }] },
    ])
      expect(criticSchemaV2.safeParse({ ...full, ...change }).success).toBe(false);
  });
  it.each(['math', 'render', 'fresh', 'distinct'] as const)(
    'STRONG never overrides %s or grants approval',
    (gate) => {
      const result = criticSchemaV2.parse(full);
      const state = {
        math: true,
        render: true,
        fresh: true,
        distinct: true,
        humanApproved: true,
        critic: result,
        [gate]: false,
      };
      expect(creativeQuality(state)).toBe(
        gate === 'distinct' ? 'DISTINCTNESS_BLOCKED' : 'TECHNICALLY_BLOCKED',
      );
      expect(creativeQuality({ ...state, [gate]: true, humanApproved: false })).toBe(
        'READY_FOR_HUMAN_REVIEW',
      );
    },
  );
  it('STRONG and even old approval cannot override current deterministic semantic failure', () => {
    expect(
      creativeQuality({
        math: true,
        render: true,
        fresh: true,
        distinct: true,
        semantic: false,
        humanApproved: true,
        critic: criticSchemaV2.parse(full),
      }),
    ).toBe('SEMANTIC_FIDELITY_BLOCKED');
  });
  it('weak family semantics are editorial review, never infrastructure retry or automatic repair', () => {
    expect(criticVerdict(criticSchemaV2.parse({ ...full, familySemanticFidelity: 'FAIL' }))).toBe(
      'HUMAN_REVIEW',
    );
  });
  it('versions rubric/cache input and requests explicit categories without operator opinion or image text duplication', () => {
    const request = criticRequest({
      intent: {
        creativeIntent: 'explain a paycheck transfer routine',
        hookType: 'HOW_TO',
        supportingFactIds: ['biweekly_target'],
      },
      facts: { biweekly_target: { display: '$192.31', meaning: 'every two weeks' } },
      recipeId: 'v4.golden.v1.paycheck_plan',
      family: 'PAYCHECK_PLAN',
      hardQa: { math: true, render: true, distinct: true },
    });
    expect(request.promptVersion).toBe(CRITIC_VERSION);
    expect(CRITIC_VERSION).toBe('visual-critic@v3');
    expect(request.system).toContain('familySemanticFidelity');
    expect(request.system).toContain('evidence');
    expect(request.prompt).not.toMatch(/certif|operator|base64|cookie/i);
    expect(approximateTokens(request.system + request.prompt)).toBeLessThan(1500);
    const key = {
      assetHash: 'original PNG',
      rubric: request.promptVersion,
      provider: 'deepseek',
      model: 'deepseek-flash',
      intent: 'paycheck',
    };
    for (const field of Object.keys(key))
      expect(fingerprint({ ...key, [field]: 'changed' })).not.toBe(fingerprint(key));
  });
});

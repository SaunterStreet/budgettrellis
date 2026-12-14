import { describe, expect, it } from 'vitest';
import { structuralSignature, type CreativeSpec } from '@budgettrellis/creative-engine';
import {
  repairInformation,
  validateRepairObjective,
  type RepairObjective,
} from './repair-objective';

/** Minimal debt-domain specs: the offline debt recipes are not Golden, so the
 * savings-bound repair information source must fail closed for them. */
const debtSpec = (templateKey: string, headline: string): CreativeSpec =>
  ({
    family: 'INFOGRAPHIC',
    templateKey,
    layout: templateKey.split('.').pop()!,
    hookType: 'HOW_TO',
    headline,
    subtitle: '',
    cta: 'Start step one',
    data: { visualMode: 'CODE', visualStrategy: 'CODE_HEADLINE' },
    palette: 'sage',
  }) as unknown as CreativeSpec;

describe('targeted-repair@1 compatibility with the debt domain (Phases 18/49)', () => {
  it('repair information is savings-bound: debt specs contribute no facts, so a LOW_INFORMATION_VALUE repair can never be cosmetically satisfied', () => {
    expect(repairInformation(debtSpec('debt.payoff-setup', 'Debt payoff, step by step'))).toEqual(
      [],
    );
    const objective = {
      version: 'targeted-repair@1',
      mode: 'COPY',
      reasonCodes: ['LOW_INFORMATION_VALUE'],
      semanticReasons: [],
      requiresCritic: true,
    } as RepairObjective;
    const parent = debtSpec('debt.payoff-setup', 'Debt payoff, step by step');
    const candidate = debtSpec('debt.payoff-setup', 'A completely different, material copy change');
    expect(validateRepairObjective(objective, parent, candidate)).toContain(
      'REPAIR_INFORMATION_NOT_IMPROVED',
    );
  });

  it('the geometry materiality check is domain-agnostic and still guards debt repairs', () => {
    const objective = {
      version: 'targeted-repair@1',
      mode: 'LAYOUT',
      reasonCodes: ['GENERIC_LAYOUT'],
      semanticReasons: [],
      requiresCritic: true,
    } as RepairObjective;
    const parent = debtSpec('debt.priority-stack', 'Which debt do you pay first?');
    const sameGeometry = debtSpec('debt.priority-stack', 'Pick the right debt first');
    const otherGeometry = debtSpec('debt.payoff-setup', 'Set up the payoff');
    expect(validateRepairObjective(objective, parent, sameGeometry)).toContain(
      'REPAIR_GEOMETRY_UNCHANGED',
    );
    expect(validateRepairObjective(objective, parent, otherGeometry)).not.toContain(
      'REPAIR_GEOMETRY_UNCHANGED',
    );
    expect(structuralSignature(parent).compositionArchetype).not.toBe(
      structuralSignature(otherGeometry).compositionArchetype,
    );
  });

  it('copy-mode materiality threshold also applies to debt copy', () => {
    const objective = {
      version: 'targeted-repair@1',
      mode: 'COPY',
      reasonCodes: ['UNCLEAR_PROMISE'],
      semanticReasons: [],
      requiresCritic: true,
    } as RepairObjective;
    const parent = debtSpec('debt.payoff-setup', 'Debt payoff, step by step');
    const unchanged = debtSpec('debt.payoff-setup', 'Debt payoff, step by step');
    expect(validateRepairObjective(objective, parent, unchanged)).toContain(
      'REPAIR_NO_MATERIAL_COPY_CHANGE',
    );
  });
});

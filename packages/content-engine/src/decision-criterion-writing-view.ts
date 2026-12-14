import { readContentPlan, type ContentPlan } from './content-plan';
import { compileDecisionMap } from './decision-map';
import { ContentPlanError, planHash } from './plan-contract';

/** Prompt projection only. Complete conditions/outcomes remain in the sealed
 * object, the critic evidence and deterministic article assembly. */
export function decisionCriterionWritingView(plan: ContentPlan, sectionIndex: number) {
  readContentPlan(plan);
  const map = plan.briefSnapshot.contentPackage?.decisionMap;
  if (plan.readerPromise?.kind !== 'DECISION_RULE' || !map || ![0, 1, 2].includes(sectionIndex))
    throw new ContentPlanError(
      'A criterion writing view requires a sealed decision and its actual paragraph role.',
    );
  const compiled = compileDecisionMap(map);
  const object = plan.objects.find((o) => planHash(o.block) === planHash(compiled));
  if (!object)
    throw new ContentPlanError(
      'Decision criteria must bind to the complete compiled source object.',
    );
  const index =
    sectionIndex === 0
      ? 0
      : sectionIndex === 1
        ? [
            'plain-slot@27',
            'plain-slot@28',
            'plain-slot@29',
            'plain-slot@30',
            'plain-slot@31',
            'plain-slot@32',
            'plain-slot@33',
            'plain-slot@34',
            'plain-slot@35',
          ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '')
          ? Math.floor(map.inputs.length / 2)
          : Math.floor((map.inputs.length - 1) / 2)
        : map.inputs.length - 1;
  const criterion = map.inputs[index]!;
  return {
    objectId: object.id,
    name: object.name,
    sourceFocus: { objectId: object.id, entry: criterion },
    block: { decisionCriterion: criterion },
    writingScope:
      'Explain or contextualize this exact criterion for the assigned paragraph. Code displays every complete condition and outcome; prose does not select or retell branches.',
  };
}

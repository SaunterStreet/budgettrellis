import { readContentPlan } from './content-plan';
import type { ContentPlan } from './content-plan';
import { materializeCalculation } from './plan-catalog';
import { planHash } from './plan-contract';

export function hasDistinctCalculationInputs(plan: ContentPlan): boolean {
  const object = plan.objects.find((o) => o.block.type === 'example' && o.block.check);
  return (
    object?.block.type === 'example' &&
    Boolean(object.block.check) &&
    Object.keys(object.block.check!.inputs).length >= 2
  );
}

/** Exact source keys, not inferred input meanings or personal values. Code
 * retains every amount/formula in the article; only the writer view is scoped.
 * Preparation owns the first input, explanation the next, application the
 * checked result's personal context. Complete source goes to the reviewer. */
export function calculationWritingView(input: ContentPlan, sectionIndex: number) {
  const plan = readContentPlan(input);
  if (plan.readerPromise?.kind !== 'CALCULATION' || ![0, 1, 2].includes(sectionIndex))
    throw Error('Calculation writing view requires its exact sealed paragraph role');
  const object = plan.objects.find((o) => o.block.type === 'example' && o.block.check);
  if (!object || object.block.type !== 'example' || !object.block.check)
    throw Error('Calculation writing view requires a checked source');
  const check = object.block.check;
  const inputs = Object.keys(check.inputs).sort();
  if (inputs.length < 2) throw Error('A single-input source retains its existing writing contract');
  const key =
    sectionIndex === 2
      ? Object.keys(check.expect).sort()[0]
      : inputs[Math.min(sectionIndex, inputs.length - 1)];
  if (!key) throw Error('Calculation source lacks its checked input/result key');
  const request = plan.briefSnapshot.calculationRequests?.find(
    (candidate) => planHash(materializeCalculation(candidate)) === planHash(object.block),
  );
  const label =
    request?.kind === 'percent' && request.labels
      ? request.labels[key as keyof typeof request.labels]
      : undefined;
  return {
    objectId: object.id,
    sourceFocus: { objectId: object.id, entry: key },
    block: {
      type: 'example' as const,
      formulaKind: check.kind,
      ...(label ? { fieldLabel: label } : {}),
      inputFields: sectionIndex === 2 ? [] : [key],
      checkedResultFields: sectionIndex === 2 ? [key] : [],
      writingScope:
        sectionIndex === 0
          ? 'Prepare only this actual personal input and its chosen scope; leave the other input to its explanation.'
          : sectionIndex === 1
            ? 'Explain only this different exact input in the reader’s separate calculation, without repeating the prepared input or recomputing anything.'
            : 'Describe the chosen purpose or context beside a personal result. Do not gather either input again or treat the static source result as the reader’s result.',
    },
  };
}

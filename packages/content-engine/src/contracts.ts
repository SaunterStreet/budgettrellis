import { calculationLabelsSchema } from './calculation-labels';
import { contentPackageSchema } from './content-package';
import { utilityPlanSchema } from './reader-promise';
import { calculationKindSchema } from './blocks';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { articleContentSchema, articleClaimSchema, blockSchema } from './blocks';

export const generatedArticleSchema = articleContentSchema.extend({
  claims: articleClaimSchema.array(),
});

/**
 * LENIENT calculation-request schema for BRIEF OUTPUT ONLY.
 * The brief model signals calculation intent (kind + section + raw inputs).
 * Code normalizes input keys to canonical formula keys in buildPlanningCatalog
 * via CERTIFIED_INPUT_ALIASES — the model never needs to remember exact key
 * names, and wrong keys are resolved or the calculation is skipped (never a
 * generation failure). The strict formulaRequestSchema applies only AFTER
 * normalization, inside the planning catalog.
 */
const lenientCalculationRequest = z
  .object({
    kind: calculationKindSchema,
    purpose: z.literal('ILLUSTRATIVE_ASSUMPTION'),
    sourceSection: z.number().int().nonnegative(),
    inputs: z.record(z.string(), z.number().finite().nonnegative()),
    labels: calculationLabelsSchema.optional(),
    cadence: z
      .union([
        z.enum(['MONTHLY', 'BIWEEKLY', 'WEEKLY']),
        z.literal('DAILY').transform(() => 'MONTHLY' as const),
      ])
      .optional(),
  })
  .strict();

export const briefOutputSchema = z.object({
  angle: z.string().min(10),
  outline: z.array(
    z.object({
      heading: z.string().min(1),
      points: z.array(z.string()),
      blockTypes: z.array(
        z.enum(
          blockSchema.options.map((option) => option.shape.type.value) as [string, ...string[]],
        ),
      ),
    }),
  ),
  keywords: z.array(z.string()),
  wordTarget: z.number().int().min(600).max(4000),
  claims: articleClaimSchema.array(),
  utilityPlan: utilityPlanSchema.optional(),
  contentPackage: contentPackageSchema.optional(),
  calculationRequests: lenientCalculationRequest.array().max(8).optional(),
});

/** Prompt contract is generated from the SAME schemas used after normalization.
 * JSON-mode adapters do not enforce schemas remotely; strict local validation remains mandatory.
 */
export const articleOutputContract = zodToJsonSchema(generatedArticleSchema, {
  $refStrategy: 'none',
});
export const briefOutputContract = zodToJsonSchema(briefOutputSchema, { $refStrategy: 'none' });
export const blockOutputContract = zodToJsonSchema(blockSchema, { $refStrategy: 'none' });

export function replacementBlockContract(targetJson: string) {
  try {
    const type = JSON.parse(targetJson)?.type;
    const schema = blockSchema.options.find((option) => option.shape.type.value === type);
    if (schema) return zodToJsonSchema(schema, { $refStrategy: 'none' });
  } catch {
    /* Invalid targets remain subject to strict patch validation. */
  }
  return blockOutputContract;
}

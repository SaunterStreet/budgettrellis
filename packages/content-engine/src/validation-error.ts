import type { ZodIssue } from 'zod';
import type { TextGenerationResult } from '@budgettrellis/ai';

/** A successful provider response failed our content contract. Terminal to queue retries. A new package may explicitly replace its unsealed brief or same-plan narrative once at the authoring boundary; provider faults are never treated as contract retries. */
export class GenerationContractError extends Error {
  readonly retryable = false;
  evidence?: unknown;
  constructor(
    label: string,
    readonly issues: ZodIssue[],
    readonly output: TextGenerationResult<unknown>,
  ) {
    super(
      `${label} failed validation: ${issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`).join('; ')}`,
    );
    this.name = 'GenerationContractError';
  }
}

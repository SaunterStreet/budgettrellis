import { createHash } from 'node:crypto';
import { canonicalOperationJson } from './source-operations';
export const planHash = (value: unknown) =>
  createHash('sha256').update(canonicalOperationJson(value)).digest('hex');
export class ContentPlanError extends Error {
  readonly retryable = false;
  evidence?: unknown;
  constructor(message: string) {
    super(`CONTENT_PLAN: ${message}`);
    this.name = 'ContentPlanError';
  }
}

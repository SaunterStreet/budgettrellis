import { ProviderResponseError, type GenerationMetadata } from '@budgettrellis/ai';
/** Only a completed paid reasoning response can trigger one receipt retry.
 * No timeout, unknown usage, verdict rejection or prose rewrite enters it. */
export function paidCriticTruncation(error: unknown): GenerationMetadata | undefined {
  if (
    !(error instanceof ProviderResponseError) ||
    !error.message.includes('incomplete completion (finish_reason=length;')
  )
    return;
  const m = error.metadata;
  if (
    !m ||
    m.tokenUsageSource !== 'provider' ||
    !Number.isFinite(m.inputTokens) ||
    !Number.isFinite(m.outputTokens) ||
    (m.inputTokens ?? 0) <= 0 ||
    (m.outputTokens ?? 0) <= 0 ||
    !Number.isFinite(m.thinkingTokens) ||
    (m.thinkingTokens ?? 0) <= 0
  )
    return;
  return m;
}

import { monetaryEntryIssues } from './monetary-entry-context';
import { decisionProseBoundaryIssues } from './decision-prose-boundary';
import { readerFrameIssues } from './reader-frame-quality';
import { applicationClaimIssues } from './application-claim-quality';
import type { ContentPlan } from './content-plan';

/** Fresh prose-only readability and referent checks. No source is shortened
 * or rewritten; a failed paragraph uses the normal bounded slot repair. */
export function readerCopyQualityIssues(text: string, plan: ContentPlan): string[] {
  if (
    ![
      'plain-slot@11',
      'plain-slot@12',
      'plain-slot@13',
      'plain-slot@14',
      'plain-slot@15',
      'plain-slot@16',
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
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
  )
    return [];
  const issues: string[] = [
    ...readerFrameIssues(text, plan),
    ...monetaryEntryIssues(text, plan),
    ...decisionProseBoundaryIssues(text, plan),
  ];
  if (
    ['plain-slot@34', 'plain-slot@35'].includes(
      plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
    ) &&
    plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL'
  ) {
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      if (
        /\bpurchase\b[^.!?]{0,100}\b(?:supports?|serves?|match(?:es|ing)?)\b[^.!?]{0,45}\bpriorit(?:y|ies)\b[^.!?]{0,70}\b(?:can|may)\s+proceed\b/i.test(
          sentence,
        ) &&
        !/\b(?:not|never|cannot|can't|don't|do not)\b/i.test(sentence) &&
        !/\b(?:afford|affordable|available (?:money|funds)|fits? (?:your |the )?budget|within (?:your |the )?(?:budget|spending limit))\b/i.test(
          sentence,
        )
      )
        issues.push(
          `A chosen priority alone does not establish spending feasibility. Replace the unsupported purchase permission in ${JSON.stringify(sentence)}; keep the reader’s actual budget constraints unresolved unless established.`,
        );
    }
  }
  if (
    ['plain-slot@32', 'plain-slot@33', 'plain-slot@34', 'plain-slot@35'].includes(
      plan.briefSnapshot.contentPackage?.narrativeOutput ?? '',
    )
  ) {
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      if (/\?\s*$|\bwhether\b/i.test(sentence)) continue;
      if (
        plan.readerPromise?.kind === 'CATEGORY_SET' &&
        /\b(?:when|if|because)\b[^.!?]{0,90}\bpaid\b[^.!?]{0,65}\b(?:group|everyone)\b[^.!?]{0,90}\b(?:record|keep|enter|include)\b[^.!?]{0,45}\b(?:full|whole|only|share|portion)\b/i.test(
          sentence,
        )
      )
        issues.push(
          'Payer status does not establish personal-versus-project expense scope. Do not use who paid as a rule for recording the full amount or only a share.',
        );
      if (
        plan.readerPromise?.kind === 'ARTIFACT_OPTIONAL' &&
        /\b(?:pattern|allocation|share|amount)\b[^.!?]{0,60}\b(?:is|shows?|proves?)\b[^.!?]{0,45}\b(?:priorit(?:y|ies)|values)\b/i.test(
          sentence,
        ) &&
        !/\b(?:not|never|doesn't|cannot)\b/i.test(sentence)
      )
        issues.push(
          'An allocation or spending pattern does not establish the reader’s priorities or values. Ask about their actual stated priorities rather than infer them from an amount.',
        );
    }
  }
  if (
    [
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
    /\b(?:this|the)\s+(?:opening|paragraph|section)\s+(?:(?:simply|only|just)\s+)?(?:places?|states?|introduces?|covers?|explains?|tells?|describes?|presents?)\b/i.test(
      text,
    )
  )
    issues.push(
      'Write the reader’s task directly. Do not narrate what this opening, paragraph or section is doing.',
    );

  if (
    [
      'plain-slot@27',
      'plain-slot@28',
      'plain-slot@29',
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
    plan.objects.some((o) => o.block.type === 'example' && o.block.check?.kind === 'savings-goal')
  ) {
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      if (/\?\s*$/.test(sentence) || /\b(?:not|never|cannot|can't|doesn't)\b/i.test(sentence))
        continue;
      if (
        /\b(?:treat|use|regard|record|label)\b[^.!?]{0,150}\b(?:ceiling|spending limit|money available|what you can (?:set aside|spend|afford))\b/i.test(
          sentence,
        )
      )
        issues.push(
          'A checked saving-goal contribution is not a spending ceiling or evidence of available money. Preserve the actual computed contribution role; do not reinterpret it as affordability or a cap.',
        );
    }
  }

  if (
    [
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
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
  ) {
    issues.push(...recordingMemoryBenefitIssues(text, plan));
    const unquoted = text.replace(/[“"][^”"]*[”"]/g, '');
    if (
      /\b(?:I|my|we|our)\s+(?:chose|recorded|compared|gathered|spent|paid|saved|reviewed|notes|record|hobby)\b/i.test(
        unquoted,
      )
    )
      issues.push(
        'Standalone reader advice cannot invent first-person lived experience. Address the reader with a conditional personal action, not an author’s claimed purchase or result.',
      );
  }
  if (
    [
      'plain-slot@16',
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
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
  )
    issues.push(...standaloneArticleVoiceIssues(text, plan));
  if (
    [
      'plain-slot@17',
      'plain-slot@18',
      'plain-slot@19',
      'plain-slot@20',
      'plain-slot@21',
      'plain-slot@22',
      'plain-slot@23',
      'plain-slot@24',
      'plain-slot@25',
      'plain-slot@26',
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
  )
    issues.push(...applicationClaimIssues(text, plan));
  const fresh12 = [
    'plain-slot@12',
    'plain-slot@13',
    'plain-slot@14',
    'plain-slot@15',
    'plain-slot@16',
    'plain-slot@17',
    'plain-slot@18',
    'plain-slot@19',
    'plain-slot@20',
    'plain-slot@21',
    'plain-slot@22',
    'plain-slot@23',
    'plain-slot@24',
    'plain-slot@25',
    'plain-slot@26',
    'plain-slot@27',
    'plain-slot@28',
    'plain-slot@29',
    'plain-slot@30',
    'plain-slot@31',
    'plain-slot@32',
    'plain-slot@33',
    'plain-slot@34',
    'plain-slot@35',
  ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '');
  if (
    fresh12 &&
    plan.readerPromise?.kind === 'CALCULATION' &&
    plan.objects.some(
      (o) => o.block.type === 'example' && o.block.check?.kind === 'savings-goal',
    ) &&
    /\b(?:figures|inputs)\b[^.!?]{0,100}\b(?:replacement|purchase|machine|item) (?:cost|price)\b/i.test(
      text,
    ) &&
    !/\b(?:chosen savings goal|chosen goal|portion|part of|amount you (?:want|choose|intend) to save)\b/i.test(
      text,
    )
  )
    issues.push(
      'A purchase price is not automatically the reader’s savings goal. Prepare their chosen amount to save; a price can inform a reader-chosen full or partial goal, not establish it.',
    );
  const form = ['WORKSHEET', 'TRACKER'].includes(plan.readerPromise?.kind ?? '');
  const notes =
    form &&
    plan.objects.some(
      (o) =>
        o.block.type === 'table' &&
        [...o.block.columns, ...o.block.rows.flat()].some((s) => /^notes?$/i.test(s)),
    );
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    if (
      [
        'plain-slot@13',
        'plain-slot@14',
        'plain-slot@15',
        'plain-slot@16',
        'plain-slot@17',
        'plain-slot@18',
        'plain-slot@19',
        'plain-slot@20',
        'plain-slot@21',
        'plain-slot@22',
        'plain-slot@23',
        'plain-slot@24',
        'plain-slot@25',
        'plain-slot@26',
        'plain-slot@27',
        'plain-slot@28',
        'plain-slot@29',
        'plain-slot@30',
        'plain-slot@31',
        'plain-slot@32',
        'plain-slot@33',
        'plain-slot@34',
        'plain-slot@35',
      ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
      plan.objects.some((o) => o.block.type === 'example' && o.block.check)
    ) {
      const feature =
        /\b(?:the|this|displayed|shown) (?:worked )?example\b[^.!?]{0,45}\b(accepts?|takes?|returns?|updates?|computes?)\b[^.!?]{0,55}\b(?:your|you|entered|supplied)\b/i.exec(
          sentence,
        );
      const beforePredicate = feature
        ? feature[0].slice(0, feature[0].lastIndexOf(feature[1]!))
        : '';
      if (feature && !/\b(?:does not|doesn't|cannot|can't|never)\s*$/i.test(beforePredicate))
        issues.push(
          'A displayed static example cannot take personal inputs, even when a separate calculator is also mentioned. Keep the exact static/personal distinction.',
        );
    }
    if ((sentence.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) ?? []).length > 70)
      issues.push(
        'This explanatory sentence exceeds 70 words. Use several clear sentences while preserving every qualification and meaning; do not pad or change the source.',
      );
    const mention =
      /\b(?:(?:the|this|that|your) (?:personal record|spreadsheet|record)['’]s|its|the|this|that|your(?: own)?(?: (?:personal record|spreadsheet|record))?['’]?s?)\s+Notes (?:field|column|cell)\b/i.exec(
        sentence,
      );
    if (
      mention &&
      !notes &&
      !/\bif\b[^.!?]{0,80}\b(?:has|with|includes?|keep)\b[^.!?]{0,35}\b(?:a\s+)?Notes (?:field|column|cell)\b/i.test(
        sentence.slice(0, mention.index + mention[0].length),
      )
    )
      issues.push(
        'No Notes field is supplied. Use a personal note, or explicitly condition the action on the reader’s record having that field; do not assume a field from writing guidance.',
      );
  }
  return [...new Set(issues)];
}

/** A suggested annotation does not establish its effect on memory. Actual
 * questions or reader-controlled retrieval actions remain useful advice. */
export function recordingMemoryBenefitIssues(text: string, plan: ContentPlan): string[] {
  const source = JSON.stringify(plan.objects.map((o) => o.block));
  return text.split(/(?<=[.!?])\s+/).flatMap((sentence) => {
    if (source.includes(sentence)) return [];
    if (
      [
        'plain-slot@20',
        'plain-slot@21',
        'plain-slot@22',
        'plain-slot@23',
        'plain-slot@24',
        'plain-slot@25',
        'plain-slot@26',
        'plain-slot@27',
        'plain-slot@28',
        'plain-slot@29',
        'plain-slot@30',
        'plain-slot@31',
        'plain-slot@32',
        'plain-slot@33',
        'plain-slot@34',
        'plain-slot@35',
      ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') &&
      /^\s*(?:Would|Could|Might)\b/i.test(sentence) &&
      /\?\s*$/.test(sentence)
    )
      return [];
    const claim =
      /\b(?:note|annotation|record|writing|write|recording)\b[^.!?]{0,180}\b(?:so\s+(?:that\s+)?you can|helps? you|lets? you|enables? you|ensures? you)\s+(?:to\s+)?(?:remember|recall)\b/i.exec(
        sentence,
      );
    if (!claim || /\b(?:does not|doesn't|cannot|can't|never)\b/i.test(claim[0])) return [];
    return [
      `A personal annotation does not establish a memory benefit. Describe the actual context or retrieval action instead: “${sentence}”`,
    ];
  });
}

/** Article prose cannot solicit another assistant turn. Check sentences,
 * ignoring literal quotations so a suggested question to a real recipient
 * remains useful. Exact source sentences retain their normal provenance QA. */
export function standaloneArticleVoiceIssues(text: string, plan: ContentPlan): string[] {
  const unquoted = text.replace(/[“"][^”"\n]*[”"]/g, '');
  const source = plan.objects.map((o) => JSON.stringify(o.block)).join(' ');
  const issues: string[] = [];
  for (const sentence of unquoted.split(/(?<=[.!?])\s+/)) {
    if (source.includes(sentence)) continue;
    if (
      /(?:^|[,;:]\s*)(?:tell me|let me know|send me|reply with|share with me|I can help you)\b/i.test(
        sentence.trim(),
      )
    )
      issues.push(
        'Standalone article prose must not ask the reader to reply to an assistant. Ask a self-contained personal question or address an actual recipient.',
      );
    if (
      /\b(?:recording|writing|keeping|adding|using)\b[^.!?;]{0,110}\b(?:keeps?|ensures?|guarantees?)\b[^.!?;]{0,65}\b(?:consistent|accurate|accuracy|correct|error.free)\b/i.test(
        sentence,
      ) &&
      !/\b(?:does not|doesn't|cannot|can't|never)\b/i.test(sentence)
    )
      issues.push(
        'A recording action does not establish consistency or accuracy. Describe the actual note or ask what needs checking without promising a benefit.',
      );
    if (
      /\b(?:guide|table|worksheet|reference)\b[^.!?;]{0,100}\b(?:without (?:rechecking|checking again)|automatically organizes?)\b/i.test(
        sentence,
      ) &&
      !/\b(?:does not|doesn't|cannot|can't|never)\b/i.test(sentence)
    )
      issues.push(
        'A static guide does not organize or verify a personal record. Describe the reader’s own action without inventing an automatic or verification feature.',
      );
  }
  return issues;
}

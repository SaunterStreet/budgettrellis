import type { Block } from './blocks';

/** Fresh-source completeness only; never edits or reinterprets an old seal. */
export function practicalInstructionIssues(block: Block | undefined, kind: string): string[] {
  if (
    !block ||
    block.type !== 'list' ||
    !['CHECKLIST', 'STEP_PROCESS', 'SCHEDULE', 'CHALLENGE'].includes(kind)
  )
    return [];
  return block.items.flatMap((item) => {
    const text = item.replace(/[’‘]/g, "'");
    const incompleteTail = /\b(?:and|or|the|a|an)\s*[.!?]*$/i.test(text);
    // Modal coordination needs a second verb: "can't trace or expected" has
    // lost the condition/negation. "can't trace or explain" is complete.
    const brokenCoordination =
      /\b(?:can|can't|cannot|must|should|will)\b(?!\s+be\b).{0,65}\b(?:and|or)\s+(?:expected|paid|spent|refunded|owed|available)\s*[.!?]*$/i.test(
        text,
      );
    return incompleteTail || brokenCoordination
      ? [
          `PRIMARY_INSTRUCTION: ${JSON.stringify(item)} has an incomplete coordinated action/condition. Preserve a complete verb and its object before sealing.`,
        ]
      : [];
  });
}

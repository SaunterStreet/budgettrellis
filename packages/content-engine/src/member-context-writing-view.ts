import { readContentPlan, type ContentPlan } from './content-plan';
import { compileArticleSkeleton } from './article-skeleton';
/** A prompt projection of one exact supporting row. Full sealed objects stay
 * in assembly and review; this projection cannot be used as a source seal. */
export function memberContextWritingView(rawPlan: ContentPlan, sectionIndex: number) {
  const plan = readContentPlan(rawPlan);
  if (
    ![
      'plain-slot@30',
      'plain-slot@31',
      'plain-slot@32',
      'plain-slot@33',
      'plain-slot@34',
      'plain-slot@35',
    ].includes(plan.briefSnapshot.contentPackage?.narrativeOutput ?? '') ||
    !['COUNTED_LIST', 'CATEGORY_SET'].includes(plan.readerPromise?.kind ?? '')
  )
    return;
  const focus = compileArticleSkeleton(plan).slots.find(
    (s) => s.sectionIndex === sectionIndex,
  )?.sourceFocus;
  const primary = plan.objects.find((o) => o.id === focus?.objectId);
  if (primary?.block.type !== 'list' || !focus || !primary.block.items.includes(focus.entry))
    return;
  const support = plan.objects.find(
    (o) => o.sourceSections[0] === 0 && o.block.type === 'table' && o.block.columns[0] === 'Member',
  );
  if (
    !support ||
    support.block.type !== 'table' ||
    support.block.columns.length !== 2 ||
    support.block.columns[1] !==
      (plan.readerPromise?.kind === 'CATEGORY_SET' ? 'Example costs' : 'Suggested use') ||
    support.block.rows.length !== primary.block.items.length ||
    !support.block.rows.every(
      (row, i) => primary.block.type === 'list' && row[0] === primary.block.items[i],
    )
  )
    return;
  const rows = support.block.rows.filter((row) => row[0] === focus.entry);
  if (rows.length !== 1) return;
  return {
    objectId: support.id,
    name: support.name,
    block: { ...support.block, rows },
    writingScope:
      'Only this exact member’s optional example/use supports this paragraph. Code displays the complete supporting table. An application develops completed context for the same member explained earlier; do not search for a different member or repeat its source instruction.',
  };
}

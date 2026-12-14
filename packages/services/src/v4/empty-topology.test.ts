import { expect, it } from 'vitest';
import { designedPackage } from '../../../content-engine/src/fixtures/designed-package';
import { prepareArtifactSelection } from './artifact-batch';
it('a full reference beyond certified capacity returns a structural zero before an undefined topology can be rendered', async () => {
  const f = designedPackage(
    {
      title: '14 Reference Terms for Household Records',
      pinterestIntent: 'IDEAS',
      notes: 'Reference terms with their complete meanings.',
    },
    {
      type: 'table',
      columns: ['Term', 'Meaning'],
      rows: Array.from({ length: 14 }, (_, i) => [
        'Term ' + String(i + 1),
        'A complete source-defined meaning for this household entry.',
      ]),
    },
  );
  let renders = 0;
  const result = await prepareArtifactSelection(f.article, [], async () => {
    renders++;
    throw Error('no compatible topology should render');
  });
  expect(renders).toBe(0);
  expect(result.accepted).toEqual([]);
  expect(result.selection.rejected.flatMap((r) => r.reasons)).toContain(
    'PRESENTATION_STRUCTURE_LIMIT',
  );
});

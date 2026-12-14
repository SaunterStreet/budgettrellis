import { expect, it } from 'vitest';
import { designCases } from './fixtures/designed-package';
import { compileArticleSkeleton } from './article-skeleton';
import { reviewNarrativeBatch } from './narrative-slots';

const good = 'Work from your own records before deciding what information needs another check.';
it('one schema-invalid slot does not discard validated neighboring narrative', () => {
  const f = designCases.worksheet(),
    s = compileArticleSkeleton(f.plan);
  const r = reviewNarrativeBatch(
    {
      slots: [
        { id: 'opening', paragraphs: [good] },
        { id: 'section-0', paragraphs: [{ type: 'table', rows: [['injected']] }] },
      ],
    },
    s.slots,
    f.plan,
  );
  expect(r.valid).toEqual({ opening: [good] });
  expect(r.failed['section-0']!.boundary).toBe('SCHEMA');
});
it('numeric prose cannot borrow the presence of a checked calculation as permission to invent a result', () => {
  const f = designCases.calculation(),
    s = compileArticleSkeleton(f.plan);
  const r = reviewNarrativeBatch(
    {
      slots: [
        {
          id: 'opening',
          paragraphs: [
            'Set aside $81 each month and keep the remainder in your spending account for the next bill.',
          ],
        },
      ],
    },
    [s.slots[0]!],
    f.plan,
  );
  expect(r.valid).toEqual({});
  expect(r.failed.opening!.boundary).toBe('NARRATIVE');
});
it('canonical duplication and table misinterpretation fail at the specific prose slot', () => {
  const f = designCases.checklist(),
    s = compileArticleSkeleton(f.plan);
  const b = f.plan.objects[0]!.block;
  if (b.type !== 'list') throw Error('Expected checklist');
  const repeated = reviewNarrativeBatch(
    { slots: [{ id: 'opening', paragraphs: [b.items.join(' ')] }] },
    [s.slots[0]!],
    f.plan,
  );
  expect(repeated.failed.opening!.reasons.join(' ')).toContain('canonical member');
  const record = designCases.tracker(),
    rs = compileArticleSkeleton(record.plan);
  const changed = reviewNarrativeBatch(
    {
      slots: [
        {
          id: 'opening',
          paragraphs: [
            'Use one row per purchase, recording each transaction separately before you review the record.',
          ],
        },
      ],
    },
    [rs.slots[0]!],
    record.plan,
  );
  expect(changed.failed.opening!.boundary).toBe('NARRATIVE');
});
it('missing, duplicate, unknown identities and writer-owned keys remain explicit schema failures', () => {
  const f = designCases.reference(),
    s = compileArticleSkeleton(f.plan);
  for (const raw of [
    { slots: [] },
    {
      slots: [
        { id: 'opening', paragraphs: [good] },
        { id: 'opening', paragraphs: [good] },
      ],
    },
    { slots: [{ id: 'section-unknown', paragraphs: [good] }] },
    { slots: [{ id: 'opening', paragraphs: [good], title: 'Changed promise' }] },
  ]) {
    const r = reviewNarrativeBatch(raw, [s.slots[0]!], f.plan);
    expect(r.valid).toEqual({});
    expect(r.failed.opening!.boundary).toBe('SCHEMA');
  }
});

it('bare numeric inputs and withheld-context markers cannot escape into accepted prose', () => {
  const f = designCases.calculation(),
    s = compileArticleSkeleton(f.plan);
  for (const text of [
    'Use the input of 480 across the chosen period to decide what to put aside before the next review.',
    'Bring the [code-owned quantity] from your records before deciding how to apply the displayed result.',
  ]) {
    const r = reviewNarrativeBatch(
      { slots: [{ id: 'opening', paragraphs: [text] }] },
      [s.slots[0]!],
      f.plan,
    );
    expect(r.valid).toEqual({});
    expect(r.failed.opening!.boundary).toBe('NARRATIVE');
  }
});

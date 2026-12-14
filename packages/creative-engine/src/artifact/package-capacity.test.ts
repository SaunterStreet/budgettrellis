import { expect, it } from 'vitest';
import {
  designCases,
  designedPackage,
} from '../../../content-engine/src/fixtures/designed-package';
import { extractVisualArtifacts } from './model';
import { compatibleTopologies } from './presentation-diversity';
import { packageCapacityIssues } from './package-capacity';
it('counts the entire category set and never recommends twelve single-column cards', () => {
  const a = extractVisualArtifacts(designCases.categories().article)[0]!;
  a.payload.items = Array.from({ length: 12 }, (_, i) => ({
    label: `Category ${i + 1}`,
    detail: '',
  }));
  expect(compatibleTopologies(a)).toEqual(['category-grid']);
  expect(packageCapacityIssues(a, 'category-cards')).toHaveLength(1);
  a.payload.items.push({ label: 'Thirteenth category', detail: '' });
  expect(compatibleTopologies(a)).toEqual(['category-grid']);
  a.payload.items[0]!.detail = 'A definition cannot be hidden to fit a compact grid';
  expect(compatibleTopologies(a)).toEqual([]);
  a.payload.items[0]!.detail = '';
  a.payload.items[0]!.label = 'Kitchen replacements';
  expect(compatibleTopologies(a)).toEqual([]);
  expect(a.payload.items[0]!.label).toBe('Kitchen replacements');
  a.payload.items[0]!.label = 'Kitchen supplies';
  while (a.payload.items.length < 18)
    a.payload.items.push({ label: `Category ${a.payload.items.length + 1}`, detail: '' });
  expect(compatibleTopologies(a)).toEqual(['category-grid']);
  a.payload.items.push({ label: 'Nineteenth category', detail: '' });
  expect(compatibleTopologies(a)).toEqual([]);
  expect(a.payload.items).toHaveLength(19);
});
it('full references beyond capacity fail before a render rather than slicing meanings', () => {
  const a = extractVisualArtifacts(designCases.reference().article)[0]!;
  a.payload.reference!.entries = Array.from({ length: 14 }, (_, i) => ({
    term: `Term ${i}`,
    meaning: 'The complete meaning belongs here',
  }));
  expect(compatibleTopologies(a)).toEqual([]);
  expect(a.payload.reference!.entries).toHaveLength(14);
});
it('extracts all eighteen sealed named members before presentation capacity is assessed', () => {
  const fixture = designedPackage(
    { title: '18 Household Cost Categories', pinterestIntent: 'CATEGORY_SET' },
    {
      type: 'list',
      ordered: false,
      items: [
        'Cleaning supplies',
        'Kitchen supplies',
        'Laundry supplies',
        'Garden materials',
        'Home office supplies',
        'Storage containers',
        'Routine repairs',
        'Painting supplies',
        'Window coverings',
        'Bed sheets',
        'Light bulbs',
        'Plumbing supplies',
        'Floor care',
        'Door hardware',
        'Outdoor tools',
        'Bathroom supplies',
        'Waste bags',
        'Furniture repairs',
      ],
    },
  );
  const artifacts = extractVisualArtifacts(fixture.article);
  expect(artifacts).toHaveLength(1);
  expect(artifacts[0]!.payload.items?.map((item) => item.label)).toEqual(
    fixture.plan.objects[0]!.block.type === 'list' ? fixture.plan.objects[0]!.block.items : [],
  );
  expect(compatibleTopologies(artifacts[0]!)).toEqual(['category-grid']);
});
it('writable records count all columns and every required period', () => {
  const a = extractVisualArtifacts(designCases.tracker().article)[0]!;
  a.payload.record!.columns.push('Another field', 'One more field');
  expect(compatibleTopologies(a)).toEqual([]);
});

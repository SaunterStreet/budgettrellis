import { expect, it } from 'vitest';
import { constrainGeneratedLinks, linkCanonicalTitleReferences } from './internal-links';
import type { Block } from './blocks';
const target = {
  title: 'How to Build a $1,000 Emergency Fund Without Feeling Broke',
  slug: 'build-a-starter-fund',
  path: '/article/build-a-starter-fund',
};
const text = (text: string): Block[] => [{ type: 'paragraph', text }];
it('turns the exact configured-provider companion-title reference into a qualitative canonical link before numeric binding', () => {
  const result = linkCanonicalTitleReferences(text(`Read ${target.title} next.`), [target]);
  expect(result).toEqual(
    text(
      'Read [How to Build an Emergency Fund Without Feeling Broke](/article/build-a-starter-fund) next.',
    ),
  );
  expect(constrainGeneratedLinks(result, [target])).toEqual(result);
  expect(linkCanonicalTitleReferences(result, [target])).toEqual(result);
  expect(linkCanonicalTitleReferences(text(`[${target.title}](${target.path})`), [target])).toEqual(
    text('[How to Build an Emergency Fund Without Feeling Broke](/article/build-a-starter-fund)'),
  );
});
it('never relabels invented amounts, a forged destination, ambiguous titles or unapproved references', () => {
  const invented = target.title.replace('$1,000', '$2,000');
  expect(linkCanonicalTitleReferences(text(invented), [target])).toEqual(text(invented));
  const forged = `[${target.title}](https://forged.example)`;
  expect(linkCanonicalTitleReferences(text(forged), [target])).toEqual(text(forged));
  expect(linkCanonicalTitleReferences(text(target.title), [])).toEqual(text(target.title));
  expect(
    linkCanonicalTitleReferences(text(target.title), [
      target,
      { ...target, slug: 'other', path: '/article/other' },
    ]),
  ).toEqual(text(target.title));
});

import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { MockTextProvider } from '../packages/ai/src/mock.ts';
import { registerMockBuilders } from '../packages/content-engine/src/mock-builders.ts';
const provider = new MockTextProvider();
registerMockBuilders(provider);
const entries = [
  ['no-spend', '30-Day No-Spend Challenge', 'savings-challenges'],
  ['paycheck', 'How to Budget When Paid Every Two Weeks', 'paycheck-planning'],
  ['emergency-sizing', 'How Much Emergency Fund Do You Need', 'emergency-funds'],
  ['spending-swaps', '15 Things to Stop Buying to Save Money', 'frugal-living'],
  ['savings-challenge', '$3,000 Savings Challenge', 'savings-challenges'],
] as const;
const dir = 'packages/creative-engine/src/artifact/fixtures/corpus';
await mkdir(dir, { recursive: true });
const source = 'packages/content-engine/src/mock-builders.ts';
const provenance = [];
for (const [slug, title, categoryName] of entries) {
  const prompt = `artifact-source-fixture:${slug}`;
  const response = await provider.generateStructured<{
    title: string;
    blocks: Record<string, unknown>[];
  }>({
    task: 'article.generate',
    promptVersion: 'mock-template-v1',
    prompt,
    variables: { topicTitle: title, categoryName },
  });
  const article = {
    id: `repository-fixture:${slug}`,
    title: response.data.title,
    content: { blocks: response.data.blocks },
  };
  await writeFile(`${dir}/${slug}.json`, JSON.stringify(article, null, 2) + '\n');
  provenance.push({
    file: `${slug}.json`,
    kind: 'REPOSITORY_DETERMINISTIC_CONTENT_FIXTURE',
    source,
    task: 'article.generate',
    prompt,
    variables: { topicTitle: title, categoryName },
    contentSha256: createHash('sha256').update(JSON.stringify(article.content)).digest('hex'),
    liveProviderCalls: 0,
    productionArticle: false,
  });
}
await writeFile(`${dir}/provenance.json`, JSON.stringify(provenance, null, 2) + '\n');
console.log(JSON.stringify(provenance.map((x) => ({ file: x.file, kind: x.kind }))));

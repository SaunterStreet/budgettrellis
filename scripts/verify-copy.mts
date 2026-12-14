import { readFileSync } from 'node:fs';
const { extractVisualArtifacts } =
  await import('../packages/creative-engine/src/artifact/model.ts');
const { renderArtifact } = await import('../packages/creative-engine/src/artifact/presentation.ts');
const { presentationGrammar } = await import('../packages/creative-engine/src/artifact/grammar.ts');
const { decomposeAction, decomposeCategoryItem } =
  await import('../packages/creative-engine/src/artifact/presentation-copy.ts');
for (const [label, file, want] of [
  [
    'paycheck',
    'packages/creative-engine/src/artifact/fixtures/production-paycheck-plan.json',
    'NUMBERED_STEPS',
  ],
  [
    'expenses',
    'packages/creative-engine/src/artifact/fixtures/production-expenses-plan.json',
    'CATEGORY_CARDS',
  ],
] as const) {
  const article = JSON.parse(readFileSync(file, 'utf8'));
  const artifact =
    extractVisualArtifacts(article).find(
      (a) => presentationGrammar(a).id === want && a.payload.items?.length === 4,
    ) ?? extractVisualArtifacts(article).find((a) => presentationGrammar(a).id === want);
  const html = renderArtifact(artifact, article).html;
  console.log(`\n== ${label} (${presentationGrammar(artifact).id}) ==`);
  for (const item of artifact.payload.items) {
    if (want === 'CATEGORY_CARDS') {
      const c = decomposeCategoryItem(item.label, item.detail);
      console.log(`  [${c?.index}] primary="${c?.name}" inHtml=${html.includes(c?.name ?? '~')}`);
    } else {
      const d = decomposeAction(
        `${item.label} ${item.detail}`.replace(/\s+/g, ' ').trim(),
        item.label,
      );
      const p = d?.primary.toUpperCase() ?? '';
      const sec = d?.secondary ?? '';
      console.log(
        `  P:"${p}" in=${html.includes(p)} | S:"${sec.slice(0, 50)}" in=${html.includes(sec.slice(0, 30))}`,
      );
    }
  }
}

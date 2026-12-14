/** Useful mechanisms authored into the existing bounded DesignPlan renderer. */
import { artifactHash, validateArtifact, type VisualArtifact, type ArtifactArticle } from './model';
import { renderDesignPlan } from '../v4/concept/renderer';
import { parseDesignPlan, type DesignNode, type DesignPlan } from '../v4/concept/design-plan';
import { conceptFromSeed, CONCEPT_LIBRARY } from '../v4/concept/fallback';
import { materialityFor } from '../v4/concept/visual-profile';

export function renderExpandedArtifact(
  artifact: VisualArtifact,
  article: ArtifactArticle,
  presentation: 'OBJECT' | 'REFERENCE',
) {
  const issues = validateArtifact(artifact, article);
  if (issues.length) throw Error(issues.join(','));
  const nodes: DesignNode[] = [],
    claims: string[] = [];
  const paths: string[] = [];
  const marks: Record<string, string> = {};
  function text(
    id: string,
    copy: string,
    x: number,
    y: number,
    w: number,
    h: number,
    size: number,
    role: DesignNode['role'] = 'proof',
    claim = true,
  ) {
    const numeric = /\d/.test(copy);
    if (copy.length > 220) throw Error('ARTIFACT_CAPACITY: source copy exceeds 220 characters');
    nodes.push({
      id,
      kind: numeric ? 'NUMBER' : 'TEXT',
      role,
      box: { x: x / 1000, y: y / 1500, w: w / 1000, h: h / 1500 },
      fitMin: size,
      fitMax: size,
      lineHeight: 1.2,
      typographyRole: role === 'headline' ? 'display' : 'body',
      ...(numeric
        ? {
            items: (copy.match(/[\s\S]{1,40}/g) ?? []).map((value) => ({ value })),
            variant: 'artifact-source-copy',
          }
        : { text: copy }),
    });
    if (claim) claims.push(id);
  }
  function panel(
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    color: DesignNode['bgRole'] = 'accentSoft',
  ) {
    nodes.push({
      id,
      kind: 'PANEL',
      role: 'decor',
      box: { x: x / 1000, y: y / 1500, w: w / 1000, h: h / 1500 },
      bgRole: color,
    });
  }
  function line(d: string) {
    paths.push(`<path d="${d}"/>`);
  }
  const title: Record<string, string> = {
    TRACKER: 'Four-week tracker',
    WORKSHEET: 'Plan a future cost',
    ACTION_CHECKLIST: 'Actions to take',
    DECISION: 'An emergency?',
    PROCESS: 'Make money move',
    SCHEDULE: 'Every payday, a job',
  };
  text('brand', 'BUDGETTRELLIS', 80, 80, 840, 35, 26, 'brand', false);
  text('headline', title[artifact.kind]!, 80, 140, 840, 245, 100, 'headline', false);
  let topology = 'CHECKLIST',
    seed = 'save-more-list';
  if (artifact.kind === 'TRACKER') {
    const tracker = artifact.payload.tracker!;
    if (tracker.entries.length !== 4) throw Error('ARTIFACT_CAPACITY: four entries required');
    text('instruction', 'Write the money you actually move.', 80, 395, 840, 75, 38);
    tracker.entries.forEach((e, i) => {
      const x = 80 + (i % 2) * 450,
        y = 505 + Math.floor(i / 2) * 365;
      panel(`sheet${i}`, x, y, 390, 325, i % 2 ? 'bgAlt' : 'accentSoft');
      text(
        `period${i}`,
        `${tracker.periodLabel} ${e.period}`,
        x + 25,
        y + 22,
        340,
        60,
        48,
        'dominant',
      );
      text(
        `focus${i}`,
        e.label.replace(/^Observation\s*[—–]\s*/i, ''),
        x + 25,
        y + 100,
        340,
        140,
        36,
      );
      text(`record${i}`, 'Saved: $ ______', x + 25, y + 255, 340, 55, 36);
    });
    line('M470 655 L515 655 M725 830 L725 865 M530 1025 L485 1025');
  } else if (artifact.kind === 'WORKSHEET') {
    const fields = artifact.payload.worksheet!.fields;
    if (fields.length !== 5) throw Error('ARTIFACT_CAPACITY: five planning fields required');
    text('instruction', 'Fill this in for one known expense.', 80, 395, 840, 70, 38);
    panel('expense', 80, 500, 840, 145, 'bgAlt');
    text('expenseLabel', fields[0]!.label, 110, 520, 780, 48, 40, 'dominant');
    line('M110 615 L890 615');
    [1, 2, 3].forEach((n, i) => {
      const x = i === 2 ? 80 : 80 + i * 450,
        y = i === 2 ? 895 : 680,
        w = i === 2 ? 390 : 390;
      panel(`field${n}`, x, y, w, 175);
      text(`fieldLabel${n}`, fields[n]!.label, x + 25, y + 18, w - 50, 85, 38);
      line(`M${x + 25} ${y + 145} L${x + w - 25} ${y + 145}`);
    });
    panel('answer', 530, 930, 390, 265, 'bgAlt');
    text('answerLabel', fields[4]!.label, 555, 960, 340, 95, 40);
    line('M555 1150 L895 1150 M470 990 L515 990');
    text('formula', 'Cost ÷ months = monthly set-aside', 80, 1220, 840, 65, 36);
  } else if (artifact.kind === 'DECISION') {
    const d = artifact.payload.decision!;
    topology = 'COMPARISON';
    seed = 'two-paths-two-weeks';
    text('instruction', 'All three must be true.', 80, 395, 840, 70, 40);
    d.conditions.forEach((c, i) => {
      const y = 505 + i * 170;
      panel(`condition${i}`, 190, y, 620, 125, i === 1 ? 'bgAlt' : 'accentSoft');
      text(`conditionText${i}`, c + '?', 220, y + 30, 560, 70, 48, i === 0 ? 'dominant' : 'proof');
      if (i < 2) line(`M500 ${y + 125} L500 ${y + 170}`);
    });
    panel('yes', 80, 1050, 390, 200);
    panel('no', 530, 1050, 390, 200, 'bgAlt');
    marks.yes = 'branch-panel';
    marks.no = 'branch-panel';
    text('yesAnswer', d.yes, 105, 1080, 340, 155, 38);
    text('noAnswer', d.no, 555, 1080, 340, 155, 38);
    line('M500 970 L500 1010 L275 1010 L275 1050 M500 1010 L725 1010 L725 1050');
  } else if (artifact.kind === 'SCHEDULE') {
    const entries = artifact.payload.schedule!.entries;
    if (entries.length !== 4) throw Error('ARTIFACT_CAPACITY: full payday allocation required');
    text('instruction', 'A repeatable script, not calendar dates.', 80, 395, 840, 70, 36);
    entries.forEach((e, i) => {
      const x = 80 + (i % 2) * 450,
        y = 500 + Math.floor(i / 2) * 380;
      panel(`pay${i}`, x, y, 390, 340, i > 1 ? 'bgAlt' : 'accentSoft');
      const trigger = e.trigger === 'Third paycheck month' ? 'Extra payday' : e.trigger;
      const action = e.action
        .replace(/ from the first paycheck of each month\./i, '.')
        .replace(/ from the second\./i, '.')
        .replace(/^In three-paycheck months, /i, 'In three-paycheck months: ')
        .replace(/ before lifestyle finds it\./i, '.');
      text(`trigger${i}`, trigger, x + 22, y + 20, 346, 115, 46, i === 0 ? 'dominant' : 'proof');
      text(`action${i}`, action, x + 22, y + 145, 346, 175, 34);
    });
  } else {
    const entries =
      artifact.kind === 'PROCESS'
        ? artifact.payload.process!.steps
        : artifact.payload.checklist!.items;
    if (
      entries.length <
        (artifact.kind === 'ACTION_CHECKLIST' && entries.some((e) => !e.detail.startsWith(e.label))
          ? 2
          : 3) ||
      entries.length > (artifact.kind === 'PROCESS' ? 5 : 4)
    )
      throw Error('ARTIFACT_CAPACITY: three or four complete actions');
    text(
      'instruction',
      artifact.kind === 'PROCESS'
        ? 'Follow the steps; keep the habit.'
        : 'Check off actions, not intentions.',
      80,
      395,
      840,
      70,
      38,
    );
    if (artifact.kind === 'PROCESS') {
      topology = 'PROCESS';
      seed = 'step-sequence';
    }
    const swaps =
      artifact.kind === 'ACTION_CHECKLIST' && entries.some((e) => !e.detail.startsWith(e.label));
    if (swaps) {
      nodes.find((n) => n.id === 'headline')!.text = 'Two swaps to try';
      nodes.find((n) => n.id === 'instruction')!.text = 'Useful changes, one at a time.';
      entries.slice(0, 2).forEach((e, i) => {
        const y = 500 + i * 365;
        text(`check${i}`, '□', 80, y + 20, 80, 80, 48, 'proof', false);
        text(`item${i}`, e.label, 205, y, 680, 80, 42, 'dominant');
        text(`swap${i}`, e.detail, 205, y + 100, 680, 225, 44);
      });
    } else
      entries.forEach((e, i) => {
        const y = 500 + i * (entries.length === 5 ? 150 : 180);
        text(
          `tick${i}`,
          artifact.kind === 'PROCESS' ? String(i + 1) : '□',
          80,
          y + 15,
          90,
          90,
          48,
          'proof',
          false,
        );
        text(
          `action${i}`,
          e.label,
          205,
          y + 10,
          680,
          entries.length === 5 ? 140 : 135,
          entries.length === 5 ? 38 : 44,
          i === 0 ? 'dominant' : 'proof',
        );
        if (artifact.kind === 'PROCESS') {
          marks[`tick${i}`] = 'step-badge';
          if (i < entries.length - 1) line(`M120 ${y + 115} L120 ${y + 175}`);
        } else line(`M205 ${y + 155} L885 ${y + 155}`);
      });
  }
  text('cta', artifact.continuation.label, 80, 1310, 840, 75, 30, 'cta', false);
  text('url', 'budgettrellis.com', 80, 1390, 840, 35, 26, 'brand', false);
  const plan = parseDesignPlan({
    version: 'design-plan@1',
    conceptId: `artifact-${artifact.id}`,
    territory: 'EDITORIAL_PRINT',
    composition: 'ASYMMETRIC_SPLIT',
    typography: 'EDITORIAL_SERIF',
    texture: 'FLAT',
    brandTreatment: 'TOP_SMALL',
    ctaTreatment: 'TEXT_LINE',
    canvas: { width: 1000, height: 1500, margin: 70 },
    nodes,
  } satisfies DesignPlan);
  for (const original of nodes) {
    const parsed = plan.nodes.find((node) => node.id === original.id)!;
    const content = (node: DesignNode) =>
      node.text ?? node.items?.map((item) => item.value ?? '').join('');
    if (content(original) !== content(parsed)) throw Error('ARTIFACT_SOURCE_COPY_CHANGED');
  }
  const concept = {
    ...conceptFromSeed(
      CONCEPT_LIBRARY.find((s) => s.id === seed) ?? CONCEPT_LIBRARY[0]!,
      'artifact',
    ),
    communicationMode: 'REFERENCE_SAVE' as const,
    primaryHookKind: 'STATEMENT' as const,
    topology: topology as 'CHECKLIST' | 'COMPARISON' | 'PROCESS',
    texture: 'FLAT' as const,
  };
  const result = renderDesignPlan(plan, null, 'sage', []);
  let html = result.html;
  for (const id of claims)
    html = html.replace(
      `data-region="${id}"`,
      `data-artifact-claim="${artifact.id}:${artifactHash(nodes.find((n) => n.id === id)!.text ?? nodes.find((n) => n.id === id)!.items).slice(0, 16)}" data-region="${id}"`,
    );
  for (const [id, cls] of Object.entries(marks)) {
    const n = plan.nodes.find((n) => n.id === id)!;
    if (n.kind === 'PANEL') {
      const start = `aria-hidden="true" style="position:absolute;left:${Math.round(n.box.x * 1000)}px;top:${Math.round(n.box.y * 1500)}px`;
      html = html.replace(start, `class="${cls}" ${start}`);
    } else html = html.replace(`data-region="${id}"`, `class="${cls}" data-region="${id}"`);
  }
  html = html.replace(
    '</body>',
    `<svg aria-hidden="true" viewBox="0 0 1000 1500" style="position:absolute;inset:0;width:1000px;height:1500px;pointer-events:none"><g fill="none" stroke="#285744" stroke-width="4">${paths.join('')}</g></svg></body>`,
  );
  return {
    ...result,
    html,
    quality: {
      ...result.quality,
      materialityFidelity: materialityFor(concept).fidelityCheck(html),
    },
    concept,
    artifact,
    presentation,
    claims,
  };
}

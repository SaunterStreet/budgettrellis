/** Information design for newly authored packages. Exact sealed copy only;
 * existing catalog topology IDs and all legacy pixel contracts are retained. */
import type { DesignNode } from '../v4/concept/design-plan';
import type { VisualArtifact } from './model';
import type { ArtifactTopologyId } from './presentation-diversity';
import { semanticHeadlineLines } from './grammar';
import { DECISION_UNKNOWN_INPUT_GUIDANCE } from '../../../content-engine/src/narrative-guidance';
import { wrapText } from '../fitting';
const copyHeight = (copy: string, width: number, size: number, lineHeight = 1.24) =>
  wrapText(copy, { family: 'Arial', weight: 400 }, size, width / 1.06).length *
  size *
  lineHeight *
  1.08;
const allocate = (minima: number[], available: number) => {
  const sum = minima.reduce((n, h) => n + h, 0);
  // Insufficient capacity remains visible to browser QA; no copy or readable
  // floor is changed to fit. Otherwise give each row its measured minimum.
  return minima.map((h) =>
    sum > available ? (h * available) / sum : h + (available - sum) / minima.length,
  );
};
export interface PackageDraw {
  text(
    id: string,
    copy: string,
    x: number,
    y: number,
    w: number,
    h: number,
    size: number,
    role?: DesignNode['role'],
    claim?: boolean,
    opts?: Partial<DesignNode> & { forceText?: boolean },
  ): void;
  paper(
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    bgRole?: DesignNode['bgRole'],
  ): void;
}
export function drawPackageUtility(
  a: VisualArtifact,
  title: string,
  topology: ArtifactTopologyId,
  draw: PackageDraw,
  options: {
    coherentChecklistMarkers?: boolean;
    sourceBodySpacing?: boolean;
    practicalLayout?: boolean;
  } = {},
): boolean {
  const modern = ['package-design@3', 'package-design@4'].includes(
    a.payload.sourceDesignVersion ?? '',
  );
  const p = a.payload,
    { text, paper } = draw;
  if (
    !p.reference &&
    !p.record &&
    !p.branches &&
    !p.checkedCalculation &&
    !(
      p.worksheet &&
      (options.practicalLayout ||
        topology === 'worksheet-split' ||
        (p.sourceDesign === 'PACKAGE' && topology === 'worksheet-fill-in-card'))
    ) &&
    !(p.sourceDesign === 'PACKAGE' && p.utilityRole === 'CATEGORY_SET' && p.items) &&
    !p.actionOrder &&
    !(a.kind === 'COMPARISON' && p.alternativeNames && p.rows)
  )
    return false;
  const heading = semanticHeadlineLines(title, 22);
  text('headline', heading, 80, 130, 840, 286, 84, 'headline', false, {
    fitMin: 82,
    forceText: true,
  });
  const rule = (id: string, x: number, y: number, w: number) => paper(id, x, y, w, 8, 'accent');
  const balancedComparison =
    p.sourceDesignVersion === 'package-design@4' && a.kind === 'COMPARISON';
  const top =
      options.practicalLayout && (p.worksheet || p.items)
        ? 440
        : balancedComparison
          ? 510
          : modern && p.reference && p.reference.entries.length >= 7
            ? 470
            : 550,
    bottom = 1292;
  const decisionTop =
    options.sourceBodySpacing && p.branches ? (title.length > 44 ? 510 : 440) : top;
  if (p.sourceDesign === 'PACKAGE' && p.utilityRole === 'CATEGORY_SET' && p.items) {
    if (topology === 'category-numbered-rail') {
      const start = options.practicalLayout ? top : 500,
        gap = 10,
        h = (bottom - start - (p.items.length - 1) * gap) / p.items.length;
      p.items.forEach((item, i) => {
        const y = start + i * (h + gap);
        paper(`categoryBadge${i}`, 80, y + (h - 64) / 2, 72, 64, 'accentSoft');
        text(
          `categoryNumber${i}`,
          String(i + 1),
          88,
          y + (h - 64) / 2,
          56,
          64,
          40,
          'decor',
          false,
          { fitMin: 40, forceText: true, align: 'center', fgRole: 'accent' },
        );
        text(
          `category${i}`,
          `${item.label} ${item.detail}`.trim(),
          180,
          y + 4,
          740,
          h - 8,
          40,
          i === 0 ? 'dominant' : 'proof',
          true,
          { fitMin: 40, forceText: true, lineHeight: 1.24 },
        );
      });
      return true;
    }
    if (topology === 'ideas-list') {
      const h = (bottom - top) / p.items.length;
      p.items.forEach((item, i) => {
        const y = top + i * h;
        text(
          `category${i}`,
          `${item.label} ${item.detail}`.trim(),
          104,
          y + 4,
          792,
          h - 12,
          44,
          i === 0 ? 'dominant' : 'proof',
          true,
          { fitMin: 44, forceText: true },
        );
        if (i < p.items!.length - 1) rule(`divider${i}`, 104, y + h - 4, 792);
      });
      return true;
    }
    const grid = topology === 'category-grid',
      cols = grid ? (p.items.length > 12 ? 3 : 2) : 1,
      rows = Math.ceil(p.items.length / cols),
      gap = grid ? 4 : options.practicalLayout ? 0 : modern ? 2 : 6,
      padding = cols === 3 ? 8 : 20,
      w = (840 - (cols - 1) * gap) / cols,
      h = (bottom - top - (rows - 1) * gap) / rows;
    p.items.forEach((item, i) => {
      const x = 80 + (i % cols) * (w + gap),
        y = top + Math.floor(i / cols) * (h + gap);
      paper(`card${i}`, x, y, w, h, i % 2 === 0 ? 'accentSoft' : 'bgAlt');
      text(
        `category${i}`,
        `${item.label} ${item.detail}`.trim(),
        x + padding,
        y + 4,
        w - padding * 2,
        h - 8,
        44,
        i === 0 ? 'dominant' : 'proof',
        true,
        { fitMin: 44, forceText: true, lineHeight: 1.15 },
      );
    });
  } else if (p.reference) {
    const entries = p.reference.entries;
    if (topology === 'reference-stacked') {
      const start = 470,
        gap = 12,
        h = (bottom - start - (entries.length - 1) * gap) / entries.length;
      entries.forEach((e, i) => {
        const y = start + i * (h + gap);
        paper(`definitionCard${i}`, 80, y, 840, h, i % 2 ? 'bgAlt' : 'accentSoft');
        text(`item${i}`, e.term, 104, y + 6, 792, 44, 40, i === 0 ? 'dominant' : 'proof', true, {
          fitMin: 40,
          forceText: true,
          fgRole: 'accent',
        });
        text(`detail${i}`, e.meaning, 104, y + 56, 792, h - 62, 40, 'proof', true, {
          fitMin: 40,
          forceText: true,
          lineHeight: 1.15,
        });
      });
      return true;
    }
    if (topology === 'ideas-list') {
      const h = (bottom - top) / entries.length;
      entries.forEach((e, i) => {
        const y = top + i * h;
        text(
          `definition${i}`,
          `${e.term}: ${e.meaning}`,
          104,
          y + 10,
          792,
          h - 28,
          40,
          i === 0 ? 'dominant' : 'proof',
          true,
          { fitMin: 40, forceText: true, lineHeight: 1.2 },
        );
        if (i < entries.length - 1) rule(`divider${i}`, 104, y + h - 4, 792);
      });
      return true;
    }
    const grid = topology === 'category-grid';
    const cols = grid ? 2 : 1,
      rows = Math.ceil(entries.length / cols),
      gap = grid || entries.length <= 4 ? 20 : 2;
    const cardW = (840 - (cols - 1) * gap) / cols,
      cardH = (bottom - top - (rows - 1) * gap) / rows;
    entries.forEach((e, i) => {
      const x = 80 + (i % cols) * (cardW + gap),
        y = top + Math.floor(i / cols) * (cardH + gap);
      paper(`card${i}`, x, y, cardW, cardH, i % 2 === 0 ? 'accentSoft' : 'bgAlt');
      if (!grid) {
        // A dictionary row owns both term and meaning. Stacking a label
        // above its definition allocated zero height at seven entries.
        // Parallel cells keep the complete definition and a positive box;
        // actual browser fit/density QA still decides whether it is readable.
        const textH = options.sourceBodySpacing
            ? cardH - 16
            : Math.min(cardH - (modern ? 2 : 4), 134),
          textY = y + (cardH - textH) / 2;
        text(`item${i}`, e.term, x + 16, textY, modern ? 280 : 250, textH, 40, 'proof', true, {
          fitMin: 40,
          fgRole: 'accent',
          forceText: true,
          lineHeight: modern ? 1.24 : 1.1,
          ...(modern ? { typographyRole: 'reader' as const } : {}),
        });
        text(
          `detail${i}`,
          e.meaning,
          x + (modern ? 310 : 290),
          textY,
          cardW - (modern ? 326 : 306),
          textH,
          40,
          'proof',
          true,
          {
            fitMin: 40,
            forceText: true,
            lineHeight: modern ? 1.24 : 1.1,
            ...(modern ? { typographyRole: 'reader' as const } : {}),
          },
        );
        return;
      }
      const labelH = e.term.length > 20 ? 88 : 48;
      text(`item${i}`, e.term, x + 20, y + 16, cardW - 40, labelH, 40, 'proof', true, {
        fitMin: 40,
        fgRole: 'accent',
        forceText: true,
      });
      text(
        `detail${i}`,
        e.meaning,
        x + 20,
        y + labelH + 28,
        cardW - 40,
        cardH - labelH - 42,
        36,
        'proof',
        true,
        { fitMin: 36, forceText: true },
      );
    });
  } else if (p.record) {
    const { columns, rows } = p.record;
    if (topology === 'tracker-checkoff') {
      // Transpose the same blank record: periods are columns, input fields
      // are rows. No checked/complete state is claimed by an empty ledger.
      const labelW = options.practicalLayout && columns.length >= 4 ? 340 : 236,
        cellW = (840 - labelW) / rows.length;
      text('periodColumn', columns[0]!, 80, top, labelW - 16, 100, 36, 'proof', true, {
        fitMin: 36,
        forceText: true,
      });
      rows.forEach((r, i) =>
        text(
          `period${i}`,
          r[0]!,
          80 + labelW + i * cellW,
          top,
          cellW - 8,
          100,
          36,
          i === 0 ? 'dominant' : 'proof',
          true,
          {
            fitMin: 36,
            forceText: true,
            fgRole: 'accent',
          },
        ),
      );
      const h = (bottom - top - 120) / (columns.length - 1);
      columns.slice(1).forEach((label, i) => {
        const y = top + 120 + i * h;
        paper(`inputBand${i}`, 80, y, 840, h - 18, i % 2 ? 'bgAlt' : 'accentSoft');
        text(`column${i + 1}`, label, 100, y + 18, labelW - 36, h - 54, 40, 'proof', true, {
          fitMin: 40,
          forceText: true,
        });
        rows.forEach((_, j) =>
          rule(`blank${i}_${j}`, 80 + labelW + j * cellW + 8, y + h - 52, cellW - 20),
        );
      });
    } else if (topology === 'tracker-calendar') {
      const cols = 2,
        nRows = Math.ceil(rows.length / cols),
        gap = 22,
        w = 409,
        h = (bottom - top - (nRows - 1) * gap) / nRows;
      rows.forEach((r, i) => {
        const x = 80 + (i % 2) * (w + gap),
          y = top + Math.floor(i / 2) * (h + gap);
        paper(`card${i}`, x, y, w, h, i === 0 ? 'accentSoft' : 'bgAlt');
        text(
          `period${i}`,
          r[0]!,
          x + 20,
          y + 16,
          w - 40,
          52,
          40,
          i === 0 ? 'dominant' : 'proof',
          true,
          {
            fitMin: 40,
            fgRole: 'accent',
            forceText: true,
          },
        );
        const fieldH = (h - 88) / (columns.length - 1);
        columns.slice(1).forEach((label, j) => {
          text(
            `field${i}_${j}`,
            label,
            x + 20,
            y + 78 + j * fieldH,
            w - 40,
            options.practicalLayout ? fieldH - 22 : 44,
            36,
            'proof',
            true,
            { fitMin: 36, forceText: true },
          );
          rule(`blank${i}_${j}`, x + 20, y + 78 + j * fieldH + fieldH - 14, w - 40);
        });
      });
    } else {
      const periodW = 180;
      const widths = [
        periodW,
        ...Array(columns.length - 1).fill(
          (840 - periodW - 20 * (columns.length - 1)) / (columns.length - 1),
        ),
      ] as number[];
      const xAt = (j: number) => 80 + widths.slice(0, j).reduce((s, w) => s + w + 20, 0);
      const headerH = options.practicalLayout
        ? Math.max(62, ...columns.map((c, j) => copyHeight(c, widths[j]!, 36)))
        : 62;
      columns.forEach((label, j) =>
        text(`column${j}`, label, xAt(j), top, widths[j]!, headerH, 36, 'proof', true, {
          fitMin: 36,
          fgRole: 'accent',
          forceText: true,
        }),
      );
      const headerSpace = headerH + 28;
      const rowH = (bottom - top - headerSpace) / rows.length;
      rows.forEach((r, i) => {
        const y = top + headerSpace + i * rowH;
        paper(`rowpad${i}`, 80, y, 840, rowH - 8, i % 2 === 0 ? 'accentSoft' : 'bgAlt');
        text(
          `period${i}`,
          r[0]!,
          96,
          y + 18,
          periodW - 22,
          rowH - 34,
          40,
          i === 0 ? 'dominant' : 'proof',
          true,
          {
            fitMin: 40,
            forceText: true,
          },
        );
        columns
          .slice(1)
          .forEach((_, j) =>
            rule(`blank${i}_${j}`, xAt(j + 1) + 8, y + rowH - 25, widths[j + 1]! - 16),
          );
      });
    }
  } else if (options.practicalLayout && p.worksheet && topology === 'worksheet-form') {
    // Full-width labels and a separate writable rule. Every canonical field
    // survives extraction, and two-line labels retain the established44px
    // floor rather than being hidden by a 30-character adapter limit.
    const fields = p.worksheet.fields,
      heights = allocate(
        fields.map((f) => copyHeight(f.label, 792, 44, 1.15) + 28),
        bottom - top,
      );
    let y = top;
    fields.forEach((field, i) => {
      const rowH = heights[i]!;
      if (i === 0) paper(`fieldBand${i}`, 80, y, 840, rowH, 'accentSoft');
      text(
        `fieldLabel${i}`,
        field.label,
        104,
        y + 4,
        792,
        rowH - 24,
        44,
        i === 0 ? 'dominant' : 'proof',
        true,
        { fitMin: 44, forceText: true, typographyRole: 'reader', lineHeight: 1.15 },
      );
      rule(`entry${i}`, 104, y + rowH - 20, 792);
      y += rowH;
    });
  } else if (p.worksheet && topology === 'worksheet-split') {
    // One label and one writable entry per field. The sealed table is a
    // record to use, not a preview of another identical template beneath it.
    const fields = p.worksheet.fields,
      gap = 22,
      h = (bottom - top - (fields.length - 1) * gap) / fields.length;
    fields.forEach((field, i) => {
      const y = top + i * (h + gap);
      paper(`fieldBand${i}`, 80, y, 840, h, 'bgAlt');
      text(
        `fieldLabel${i}`,
        field.label,
        104,
        y + 12,
        330,
        h - 24,
        44,
        i === 0 ? 'dominant' : 'proof',
        true,
        { fitMin: 44, forceText: true },
      );
      rule(`entry${i}`, 472, y + h - 26, 420);
    });
  } else if (p.worksheet && p.sourceDesign === 'PACKAGE' && topology === 'worksheet-fill-in-card') {
    // A personal form needs room for an actual entry under each intact label.
    // Keep the enclosing card, but use its width instead of a short decorative rule.
    paper('formPanel', 80, top, 840, bottom - top, 'accentSoft');
    const fields = p.worksheet.fields,
      heights = allocate(
        fields.map((f) => copyHeight(f.label, 776, 44) + 36),
        bottom - top - 48,
      );
    let y = top + 24;
    fields.forEach((field, i) => {
      const rowH = heights[i]!;
      text(
        `fieldLabel${i}`,
        field.label,
        112,
        y,
        776,
        options.practicalLayout ? rowH - 36 : 60,
        44,
        i === 0 ? 'dominant' : 'proof',
        true,
        { fitMin: 44, forceText: true },
      );
      rule(`entry${i}`, 112, y + rowH - 28, 776);
      y += rowH;
    });
  } else if (p.branches) {
    const evaluationTop = topology === 'decision-branch-flow' ? 510 : decisionTop;
    // Every branch is its own visible rule: no naked ?, YES TO ALL, implicit
    // otherwise, combined outcomes, or hidden condition metadata.
    if (p.decisionInstructions)
      text(
        'evaluation',
        `${p.decisionInstructions}\n${DECISION_UNKNOWN_INPUT_GUIDANCE}`,
        80,
        evaluationTop,
        840,
        100,
        40,
        'proof',
        true,
        {
          fitMin: 40,
          forceText: true,
          lineHeight: 1.15,
        },
      );
    const branchTop = evaluationTop + (p.decisionInstructions ? 116 : 0),
      compact = p.branches.length >= 4,
      gap = options.sourceBodySpacing ? 12 : compact ? 4 : 16,
      h = (bottom - branchTop - (p.branches.length - 1) * gap) / p.branches.length;
    if (topology === 'decision-branch-flow') {
      const heights = allocate(
        p.branches.map(
          (b) =>
            copyHeight(b.condition, 792, 40) + Math.max(60, copyHeight(b.outcome, 792, 40)) + 12,
        ),
        bottom - branchTop - (p.branches.length - 1) * 8,
      );
      let y = branchTop;
      p.branches.forEach((b, i) => {
        const blockH = heights[i]!,
          outcomeH = Math.max(60, copyHeight(b.outcome, 792, 40)),
          conditionH = blockH - outcomeH - 12;
        paper(`branch${i}`, 80, y, 840, conditionH, 'bgAlt');
        text(`condition${i}`, b.condition, 104, y, 792, conditionH, 40, 'proof', true, {
          fitMin: 40,
          forceText: true,
          lineHeight: 1.24,
        });
        paper(`branchResult${i}`, 80, y + conditionH + 6, 840, outcomeH, 'accentSoft');
        text(`branchArrow${i}`, '↓', 80, y + conditionH + 8, 54, 64, 40, 'decor', false, {
          fitMin: 40,
          forceText: true,
          fgRole: 'accent',
        });
        text(
          `outcome${i}`,
          b.outcome,
          144,
          y + conditionH + 6,
          752,
          outcomeH,
          40,
          i === 0 ? 'dominant' : 'proof',
          true,
          { fitMin: 40, forceText: true, fgRole: 'accent', align: 'center' },
        );
        y += blockH + 8;
      });
      return true;
    }
    if (topology === 'decision-condition-cards' || topology === 'decision-tree') {
      const cards = topology === 'decision-condition-cards',
        cols = cards ? 2 : 1;
      const nRows = Math.ceil(p.branches.length / cols),
        cardW = cards ? 410 : 840;
      const cardH = (bottom - branchTop - (nRows - 1) * 18) / nRows;
      p.branches.forEach((b, i) => {
        const x = 80 + (i % cols) * 430,
          y = branchTop + Math.floor(i / cols) * (cardH + 18);
        if (cards) {
          paper(`branch${i}`, x, y, cardW, cardH, i % 2 ? 'bgAlt' : 'accentSoft');
          text(
            `outcome${i}`,
            b.outcome,
            x + 20,
            y + 14,
            cardW - 40,
            94,
            40,
            i === 0 ? 'dominant' : 'proof',
            true,
            {
              fitMin: 40,
              forceText: true,
              fgRole: 'accent',
            },
          );
          text(
            `condition${i}`,
            b.condition,
            x + 20,
            y + 122,
            cardW - 40,
            cardH - 136,
            40,
            'proof',
            true,
            { fitMin: 40, forceText: true },
          );
        } else {
          paper(`conditionPanel${i}`, x, y, 490, cardH, 'bgAlt');
          paper(`outcomePanel${i}`, x + 554, y, 286, cardH, 'accentSoft');
          text(
            `condition${i}`,
            b.condition,
            x + 20,
            y + 16,
            450,
            cardH - 32,
            40,
            i === 0 ? 'dominant' : 'proof',
            true,
            {
              fitMin: 40,
              forceText: true,
            },
          );
          text(`arrow${i}`, '→', x + 490, y + (cardH - 64) / 2, 64, 64, 40, 'decor', false, {
            forceText: true,
            align: 'center',
          });
          text(
            `outcome${i}`,
            b.outcome,
            x + 574,
            y + 16,
            246,
            cardH - 32,
            40,
            i === 0 ? 'dominant' : 'proof',
            true,
            {
              fitMin: 40,
              forceText: true,
              fgRole: 'accent',
            },
          );
        }
      });
      return true;
    }
    const weights = p.branches.map((b) => Math.max(1, Math.ceil(b.condition.length / 44))),
      weightSum = weights.reduce((a, b) => a + b, 0);
    const rowHeights = options.sourceBodySpacing
      ? weights.map(
          (w) =>
            64 +
            ((bottom - branchTop - (p.branches!.length - 1) * gap - p.branches!.length * 64) * w) /
              weightSum,
        )
      : p.branches.map(() => h);
    let rowTop = branchTop;
    p.branches.forEach((b, i) => {
      const y = options.sourceBodySpacing ? rowTop : branchTop + i * (h + gap);
      const rowHeight = rowHeights[i]!;
      rowTop += rowHeight + gap;
      paper(`branch${i}`, 80, y, 840, rowHeight, i === 0 ? 'accentSoft' : 'bgAlt');
      text(
        `outcome${i}`,
        b.outcome,
        104,
        y + (options.sourceBodySpacing ? 4 : compact ? 4 : 8),
        792,
        options.sourceBodySpacing ? 58 : compact ? 44 : 46,
        40,
        i === 0 ? 'dominant' : 'proof',
        true,
        {
          fitMin: 40,
          fgRole: 'accent',
          forceText: true,
          ...(options.sourceBodySpacing ? { lineHeight: 1.1 } : compact ? { lineHeight: 1.1 } : {}),
        },
      );
      text(
        `condition${i}`,
        b.condition,
        104,
        y + (options.sourceBodySpacing ? 64 : compact ? 48 : 54),
        792,
        rowHeight - (options.sourceBodySpacing ? 64 : compact ? 52 : 60),
        40,
        'proof',
        true,
        {
          fitMin: compact ? 40 : 36,
          forceText: true,
          lineHeight: 1.15,
        },
      );
    });
  } else if (p.actionOrder === 'ORDERED' && p.items) {
    if (topology === 'steps-flow') {
      const h = (bottom - top - (p.items.length - 1) * 28) / p.items.length;
      p.items.forEach((item, i) => {
        const y = top + i * (h + 28);
        paper(`stepPanel${i}`, 148, y, 772, h, i % 2 ? 'bgAlt' : 'accentSoft');
        text(`badge${i}`, String(i + 1), 80, y + (h - 64) / 2, 60, 64, 48, 'decor', false, {
          forceText: true,
          fgRole: 'accent',
        });
        text(
          `step${i}`,
          `${item.label} ${item.detail}`.trim(),
          172,
          y + 12,
          724,
          h - 24,
          44,
          i === 0 ? 'dominant' : 'proof',
          true,
          { fitMin: 44, forceText: true },
        );
        if (i < p.items!.length - 1)
          text(`arrow${i}`, '↓', 510, y + h, 64, 28, 28, 'decor', false, {
            forceText: true,
            align: 'center',
            fgRole: 'accent',
          });
      });
      return true;
    }
    const rail = topology === 'steps-numbered-rail',
      compact = p.items.length >= 5,
      gap = compact ? 4 : 24,
      h = (bottom - top - (p.items.length - 1) * gap) / p.items.length;
    p.items.forEach((item, i) => {
      const y = top + i * (h + gap);
      if (rail) {
        paper(`badgepad${i}`, 80, y + 12, 76, 76, 'accentSoft');
        text(`badge${i}`, String(i + 1), 88, y + 16, 60, 60, 48, 'decor', false, {
          forceText: true,
          fgRole: 'accent',
        });
      } else {
        paper(`card${i}`, 80, y, 840, h, i % 2 === 0 ? 'accentSoft' : 'bgAlt');
        text(`badge${i}`, String(i + 1), 96, y + 14, 60, 64, 48, 'decor', false, {
          forceText: true,
          fgRole: 'accent',
        });
      }
      text(
        `step${i}`,
        `${item.label} ${item.detail}`.trim(),
        180,
        y + (compact ? 4 : 12),
        rail ? 740 : 720,
        h - (compact ? 8 : 24),
        44,
        i === 0 ? 'dominant' : 'proof',
        true,
        { fitMin: 44, forceText: true },
      );
    });
  } else if (p.actionOrder === 'UNORDERED' && p.items) {
    if (topology === 'rows-checklist-poster') {
      const gap = options.practicalLayout ? 2 : 14;
      const h = (bottom - top - (p.items.length - 1) * gap) / p.items.length;
      p.items.forEach((item, i) => {
        const y = top + i * (h + gap);
        paper(`action${i}`, 80, y, 840, h, i % 2 ? 'bgAlt' : 'accentSoft');
        text(
          `item${i}`,
          `${item.label} ${item.detail}`.trim(),
          108,
          y + (options.practicalLayout ? 4 : 12),
          784,
          h - (options.practicalLayout ? 8 : 24),
          40,
          i === 0 ? 'dominant' : 'proof',
          true,
          { fitMin: 40, forceText: true },
        );
      });
      return true;
    }
    const grid = topology === 'rows-checklist-grid',
      cols = grid ? 2 : 1,
      gap = options.practicalLayout && !grid ? 2 : 20,
      rows = Math.ceil(p.items.length / cols),
      w = (840 - (cols - 1) * gap) / cols,
      h = (bottom - top - (rows - 1) * gap) / rows;
    p.items.forEach((item, i) => {
      const x = 80 + (i % cols) * (w + gap),
        y = top + Math.floor(i / cols) * (h + gap);
      if (options.coherentChecklistMarkers && grid)
        paper(`checkCard${i}`, x, y, w, h, i % 2 === 0 ? 'accentSoft' : 'bgAlt');
      text(
        `check${i}`,
        '□',
        x,
        options.coherentChecklistMarkers ? y + (h - 70) / 2 : y + 16,
        68,
        70,
        48,
        'decor',
        false,
        {
          forceText: true,
          fgRole: 'accent',
        },
      );
      text(
        `item${i}`,
        item.label,
        x + 80,
        y + (options.practicalLayout ? 4 : 8),
        w - 80,
        h - (options.practicalLayout ? 8 : 16),
        40,
        i === 0 ? 'dominant' : 'proof',
        true,
        { fitMin: 40, forceText: true },
      );
    });
  } else if (a.kind === 'COMPARISON' && p.alternativeNames && p.rows) {
    if (topology === 'comparison-record-cards') {
      const start = 510,
        gap = 16,
        cardH = (bottom - start - gap) / 2;
      p.alternativeNames.forEach((name, j) => {
        const y = start + j * (cardH + gap),
          rowH = (cardH - 64) / p.rows!.length;
        paper(`optionPanel${j}`, 80, y, 840, cardH, j ? 'bgAlt' : 'accentSoft');
        text(`option${j}`, name, 104, y + 8, 792, 52, 40, j === 0 ? 'dominant' : 'proof', true, {
          fitMin: 40,
          forceText: true,
          fgRole: 'accent',
        });
        p.rows!.forEach((row, i) =>
          text(
            `value${i}_${j}`,
            `${row[0]}: ${row[j + 1]}`,
            104,
            y + 64 + i * rowH,
            792,
            rowH,
            40,
            'proof',
            true,
            { fitMin: 40, forceText: true, lineHeight: 1.3 },
          ),
        );
      });
      return true;
    }
    if (topology === 'comparison-dimension-ledger') {
      const start = 510,
        rowH = (bottom - start) / p.rows.length;
      p.rows.forEach((row, i) => {
        const y = start + i * rowH,
          pairH = (rowH - 52) / 2;
        paper(`dimensionBand${i}`, 80, y, 840, rowH - 8, i % 2 ? 'bgAlt' : 'accentSoft');
        text(
          `dimension${i}`,
          row[0]!,
          104,
          y + 4,
          792,
          48,
          40,
          i === 0 ? 'dominant' : 'proof',
          true,
          { fitMin: 40, forceText: true, fgRole: 'accent' },
        );
        row.slice(1).forEach((copy, j) => {
          text(
            `option${i}_${j}`,
            p.alternativeNames![j]!,
            104,
            y + 52 + j * pairH,
            320,
            pairH,
            40,
            'proof',
            true,
            { fitMin: 40, forceText: true, fgRole: 'accent', lineHeight: 1.3 },
          );
          text(`value${i}_${j}`, copy, 456, y + 52 + j * pairH, 440, pairH, 40, 'proof', true, {
            fitMin: 40,
            forceText: true,
            lineHeight: 1.3,
          });
        });
      });
      return true;
    }
    if (topology === 'comparison-split') {
      const w = 410,
        labelH = 116,
        h = (bottom - top - labelH - 28) / p.rows.length;
      p.alternativeNames.forEach((name, j) => {
        const x = 80 + j * 430;
        paper(`optionPanel${j}`, x, top, w, bottom - top, j ? 'bgAlt' : 'accentSoft');
        text(
          `option${j}`,
          name,
          x + 20,
          top + 16,
          w - 40,
          labelH,
          40,
          j === 0 ? 'dominant' : 'proof',
          true,
          {
            fitMin: 40,
            forceText: true,
            fgRole: 'accent',
          },
        );
        p.rows!.forEach((row, i) => {
          const y = top + labelH + 28 + i * h;
          text(`dimension${j}_${i}`, row[0]!, x + 20, y, w - 40, 52, 36, 'proof', true, {
            fitMin: 36,
            forceText: true,
            fgRole: 'accent',
          });
          text(`value${i}_${j}`, row[j + 1]!, x + 20, y + 60, w - 40, h - 72, 40, 'proof', true, {
            fitMin: 40,
            forceText: true,
          });
        });
      });
      return true;
    }
    if (topology === 'comparison-table') {
      const dimensionW = options.practicalLayout ? 156 : 244,
        valueW = (840 - dimensionW - 40) / 2,
        valueX = 80 + dimensionW + 20,
        headerH = options.practicalLayout
          ? Math.max(62, ...p.alternativeNames.map((name) => copyHeight(name, valueW, 40)))
          : 108,
        start = top + headerH + 18,
        heights = allocate(
          p.rows.map(
            (row) =>
              Math.max(
                copyHeight(row[0]!, dimensionW - 20, 36),
                ...row.slice(1).map((copy) => copyHeight(copy, valueW - 16, 40)),
              ) + 36,
          ),
          bottom - start,
        );
      p.alternativeNames.forEach((name, j) =>
        text(
          `option${j}`,
          name,
          valueX + j * (valueW + 20),
          top,
          valueW,
          headerH,
          40,
          j === 0 ? 'dominant' : 'proof',
          true,
          {
            fitMin: 40,
            forceText: true,
            fgRole: 'accent',
          },
        ),
      );
      let y = start;
      p.rows.forEach((row, i) => {
        const h = heights[i]!;
        paper(`dimensionBand${i}`, 80, y, 840, h - 10, i % 2 ? 'bgAlt' : 'accentSoft');
        text(`dimension${i}`, row[0]!, 96, y + 18, dimensionW - 20, h - 36, 36, 'proof', true, {
          fitMin: 36,
          forceText: true,
        });
        row
          .slice(1)
          .forEach((copy, j) =>
            text(
              `value${i}_${j}`,
              copy,
              valueX + j * (valueW + 20),
              y + 18,
              valueW - 16,
              h - 36,
              40,
              'proof',
              true,
              { fitMin: 40, forceText: true },
            ),
          );
        y += h;
      });
      return true;
    }
    const names = p.alternativeNames,
      gap = 20,
      w = 410;
    names.forEach((name, i) =>
      text(`option${i}`, name, 80 + i * (w + gap), top, w, 112, 40, 'proof', true, {
        fitMin: 40,
        forceText: true,
        fgRole: 'accent',
      }),
    );
    const rowTop = top + 128,
      h = (bottom - rowTop) / p.rows.length;
    p.rows.forEach((row, i) => {
      const y = rowTop + i * h;
      text(`dimension${i}`, row[0]!, 80, y, 840, balancedComparison ? 56 : 46, 40, 'proof', true, {
        fitMin: 40,
        forceText: true,
        lineHeight: modern ? 1.24 : 1.1,
        ...(modern ? { typographyRole: 'reader' as const } : {}),
      });
      row.slice(1).forEach((copy, j) => {
        const x = 80 + j * (w + gap);
        paper(
          `cell${i}_${j}`,
          x,
          y + (balancedComparison ? 58 : 48),
          w,
          h - (balancedComparison ? 62 : 52),
          j === 0 ? 'accentSoft' : 'bgAlt',
        );
        text(
          `value${i}_${j}`,
          copy,
          x + 18,
          y + (balancedComparison ? 60 : 50),
          w - 36,
          h - (balancedComparison ? 64 : 54),
          40,
          i === 0 && j === 0 ? 'dominant' : 'proof',
          true,
          {
            fitMin: 40,
            forceText: true,
            lineHeight: balancedComparison ? 1.24 : 1.1,
            ...(balancedComparison ? { typographyRole: 'reader' as const } : {}),
          },
        );
      });
    });
  } else if (p.checkedCalculation) {
    const c = p.checkedCalculation;
    const money = (n: number) => '$' + n.toLocaleString('en-US', { maximumFractionDigits: 2 });
    const values =
      c.kind === 'savings-goal'
        ? [
            ['Goal', money(c.inputs.goalDollars!)],
            ['Months', String(c.inputs.months)],
            ['Per month', money(c.expect.monthlyDollars!)],
          ]
        : [
            [p.calculationLabels?.value ?? 'Value', String(c.inputs.value)],
            [p.calculationLabels?.total ?? 'Total', String(c.inputs.total)],
            [p.calculationLabels?.percent ?? 'Percentage', String(c.expect.percent) + '%'],
          ];
    text('assumptions', 'Illustrative example', 80, top, 840, 58, 36, 'proof', false, {
      fitMin: 36,
      forceText: true,
    });
    if (topology === 'calculation-result-first') {
      const formula =
        c.kind === 'savings-goal'
          ? 'Goal ÷ Months = Per month'
          : `${p.calculationLabels?.value ?? 'Value'} ÷ ${p.calculationLabels?.total ?? 'Total'} × 100`;
      paper('resultPanel', 80, top + 82, 840, 280, 'accentSoft');
      text('resultLabel', values[2]![0]!, 104, top + 100, 792, 90, 40, 'proof', false, {
        fitMin: 40,
        forceText: true,
      });
      text('resultValue', values[2]![1]!, 104, top + 206, 792, 138, 118, 'dominant', true, {
        fitMin: 118,
      });
      text('operator', formula, 80, top + 386, 840, 94, 40, 'proof', true, {
        fitMin: 40,
        forceText: true,
      });
      values.slice(0, 2).forEach(([label, value], i) => {
        const x = 80 + i * 430;
        paper(`input${i}`, x, top + 510, 410, 218, 'bgAlt');
        text(`operandLabel${i}`, label!, x + 20, top + 524, 370, 100, 40, 'proof', false, {
          fitMin: 40,
          forceText: true,
        });
        text(`operandValue${i}`, value!, x + 20, top + 628, 370, 86, 64, 'dominant', true, {
          fitMin: 64,
        });
      });
    } else if (topology === 'calculation-equation') {
      values.slice(0, 2).forEach(([label, value], i) => {
        const x = 80 + i * 430;
        paper(`operand${i}`, x, top + 90, 410, modern ? 272 : 230, 'bgAlt');
        text(
          `operandLabel${i}`,
          label!,
          x + 20,
          top + 110,
          370,
          modern ? 100 : 60,
          40,
          'proof',
          false,
          {
            fitMin: 40,
            forceText: true,
          },
        );
        text(
          `operandValue${i}`,
          value!,
          x + 20,
          top + (modern ? 224 : 184),
          370,
          126,
          76,
          'dominant',
          true,
          {
            fitMin: 76,
          },
        );
      });
      text(
        'operator',
        c.kind === 'savings-goal'
          ? 'Goal ÷ Months = Per month'
          : `${p.calculationLabels?.value ?? 'Value'} ÷ ${p.calculationLabels?.total ?? 'Total'} × 100`,
        80,
        top + (modern ? 378 : 340),
        840,
        90,
        40,
        'proof',
        true,
        { fitMin: 40, forceText: true },
      );
      paper('resultPanel', 80, top + (modern ? 480 : 455), 840, modern ? 260 : 315, 'accentSoft');
      text(
        'resultLabel',
        values[2]![0]!,
        104,
        top + (modern ? 498 : 478),
        792,
        modern ? 50 : 66,
        40,
        'proof',
        false,
        {
          fitMin: 40,
          forceText: true,
        },
      );
      text(
        'resultValue',
        values[2]![1]!,
        104,
        top + (modern ? 558 : 570),
        792,
        172,
        138,
        'dominant',
        true,
        {
          fitMin: 138,
        },
      );
    } else {
      text(
        'operator',
        c.kind === 'savings-goal'
          ? 'Goal ÷ Months = Per month'
          : `${p.calculationLabels?.value ?? 'Value'} ÷ ${p.calculationLabels?.total ?? 'Total'} × 100`,
        80,
        top + 60,
        840,
        90,
        40,
        'proof',
        true,
        { fitMin: 40, forceText: true },
      );
      values.forEach(([label, value], i) => {
        const y = top + 160 + i * 184;
        paper(`calc${i}`, 80, y, 840, 164, i === 2 ? 'accentSoft' : 'bgAlt');
        text(`calcLabel${i}`, label!, 104, y + 20, 390, modern ? 124 : 56, 40, 'proof', false, {
          fitMin: 40,
          forceText: true,
        });
        text(`calcValue${i}`, value!, 520, y + 12, 376, 142, i === 2 ? 110 : 76, 'dominant', true, {
          fitMin: i === 2 ? 110 : 76,
          typographyRole: 'display',
        });
      });
    }
  }
  return true;
}

/** Describe the actual retained utility; generic examples/choices are not
 * implied by a blank form, reference or static calculation. */
export function packageReaderCta(a: VisualArtifact, readerKind?: string): string {
  if (readerKind === 'COUNTED_LIST') return 'Read the list guide';
  if (readerKind === 'SCHEDULE') return 'Read the schedule guide';
  if (readerKind === 'CHALLENGE') return 'Read the challenge guide';
  const p = a.payload;
  if (p.reference) return 'Read the full reference guide';
  if (p.worksheet) return 'Read the worksheet guide';
  if (p.record) return 'Read the recording guide';
  if (p.checkedCalculation) return 'Read the worked example';
  if (p.branches) return 'Read the decision guide';
  if (p.alternativeNames) return 'Read the comparison guide';
  if (p.actionOrder)
    return p.actionOrder === 'ORDERED' ? 'Read the full routine guide' : 'Read the checklist guide';
  if (p.utilityRole === 'CATEGORY_SET') return 'Read the category guide';
  return 'Read the full guide';
}

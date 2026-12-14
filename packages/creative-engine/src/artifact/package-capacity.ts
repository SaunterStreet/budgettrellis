import type { VisualArtifact } from './model';
import type { ArtifactTopologyId } from './presentation-diversity';
/** Full-payload structural ceilings for source packages. These are ceilings,
 * not release certificates: exact browser fit, density and human review remain
 * necessary. Nothing is sliced, abbreviated, or removed to meet capacity. */
export function packageCapacityIssues(a: VisualArtifact, topology: ArtifactTopologyId): string[] {
  if (a.payload.sourceDesign !== 'PACKAGE') return [];
  const p = a.payload,
    issues: string[] = [];
  const ceiling = (n: number, min: number, max: number, role: string) => {
    if (n < min || n > max) issues.push(`${role}: requires ${min}–${max}, source has ${n}`);
  };
  if (p.reference) {
    ceiling(p.reference.entries.length, 2, topology === 'category-grid' ? 6 : 8, 'defined entries');
    if (topology === 'reference-stacked') {
      ceiling(p.reference.entries.length, 2, 5, 'full-width defined cards');
      if (
        p.reference.entries.length >= 5 &&
        p.reference.entries.some((e) => e.term.length > 36 || e.meaning.length > 90)
      )
        issues.push(
          'Five full-width definition cards require complete terms of at most 36 and meanings of at most 90 characters.',
        );
    }
    if (
      topology === 'ideas-list' &&
      p.reference.entries.some((e) => `${e.term}: ${e.meaning}`.length > 108)
    )
      issues.push(
        'Full statement rows require complete term and meaning of at most 108 characters.',
      );
  } else if (p.utilityRole === 'CATEGORY_SET' && p.items) {
    if (topology === 'category-numbered-rail') {
      ceiling(p.items.length, 3, 8, 'complete numbered category rows');
      if (p.items.some((item) => `${item.label} ${item.detail}`.trim().length > 110))
        issues.push('Numbered category rows require complete names of at most 110 characters.');
    }
    const expanded =
      p.articleWriting === 'WHOLE_ARTICLE' ||
      ['package-design@3', 'package-design@4'].includes(p.sourceDesignVersion ?? '');
    ceiling(p.items.length, 3, topology === 'category-grid' ? 18 : expanded ? 12 : 7, 'categories');
    if (
      expanded &&
      topology !== 'category-grid' &&
      p.items.length > 8 &&
      p.items.some((item) => `${item.label} ${item.detail}`.trim().length > 44)
    )
      issues.push(
        'Dense full-width category rows require complete names of at most 44 characters; browser fit still owns release.',
      );
    if (
      topology === 'category-grid' &&
      p.items.length > 12 &&
      p.items.some((item) => {
        const copy = `${item.label} ${item.detail}`.trim();
        return copy.length > 24 || copy.split(/\s+/).some((word) => word.length > 10);
      })
    )
      issues.push(
        'Three-column categories require complete names of at most 24 characters and words of at most 10 characters',
      );
  } else if (p.record) {
    ceiling(
      p.record.rows.length,
      2,
      ['tracker-calendar', 'tracker-checkoff'].includes(topology) ? 6 : 8,
      'record periods',
    );
    ceiling(
      p.record.columns.length,
      2,
      ['tracker-calendar', 'tracker-checkoff'].includes(topology) &&
        p.articleWriting !== 'WHOLE_ARTICLE'
        ? 3
        : 4,
      'record columns including period',
    );
  } else if (p.branches) {
    ceiling(p.branches.length, 2, 4, 'complete decision branches');
    if (topology === 'decision-branch-flow') {
      ceiling(p.branches.length, 2, 3, 'full-width branch flows');
      if (
        p.branches.some(
          (b) =>
            b.condition.length > (p.articleWriting === 'WHOLE_ARTICLE' ? 140 : 100) ||
            b.outcome.length > (p.articleWriting === 'WHOLE_ARTICLE' ? 100 : 44),
        )
      )
        issues.push(
          'Full-width branch flows require complete conditions of at most 140 and outcomes within their readable source-owned capacity.',
        );
    }
    if (
      topology === 'decision-condition-cards' &&
      p.branches.some((b) => b.condition.length > 110 || b.outcome.length > 38)
    )
      issues.push(
        'Complete branch cards require conditions of at most 110 and outcomes of at most 38 characters.',
      );
    if (
      topology === 'decision-tree' &&
      p.branches.some((b) => b.condition.length > 140 || b.outcome.length > 44)
    )
      issues.push(
        'Complete branch map requires conditions of at most 140 and outcomes of at most 44 characters.',
      );
  } else if (p.worksheet) {
    ceiling(
      p.worksheet.fields.length,
      3,
      topology === 'worksheet-fill-in-card' && p.articleWriting !== 'WHOLE_ARTICLE' ? 5 : 6,
      'writable fields',
    );
  } else if (p.alternativeNames && p.rows) {
    if (['comparison-record-cards', 'comparison-dimension-ledger'].includes(topology)) {
      ceiling(
        p.rows.length,
        2,
        p.articleWriting === 'WHOLE_ARTICLE' ? 4 : 3,
        'full-copy comparison dimensions',
      );
      if (
        p.rows.some((row) =>
          row
            .slice(1)
            .some(
              (copy) =>
                `${row[0]}: ${copy}`.length > (p.articleWriting === 'WHOLE_ARTICLE' ? 110 : 76),
            ),
        )
      )
        issues.push(
          'Full-width comparison records require complete dimension/value statements of at most 76 characters.',
        );
    }
    ceiling(p.alternativeNames.length, 2, 2, 'comparison alternatives');
    ceiling(p.rows.length, 2, 4, 'comparison dimensions');
    if (p.sourceDesignVersion === 'package-design@4' && p.articleWriting !== 'WHOLE_ARTICLE') {
      if (
        p.alternativeNames.some(
          (name) => name.length > 44 || name.split(/\s+/).some((word) => word.length > 20),
        )
      )
        issues.push(
          'Comparison option headings require complete names of at most 44 characters and words of at most 20 characters for two readable lines.',
        );
      if (p.rows.some((row) => (row[0] ?? '').length > 36))
        issues.push(
          'Comparison dimensions require complete labels of at most 36 characters for one readable line.',
        );
      const maxCell = p.rows.length === 4 ? 32 : 50;
      if (
        p.rows.some((row) =>
          row
            .slice(1)
            .some(
              (copy) => copy.length > maxCell || copy.split(/\s+/).some((word) => word.length > 18),
            ),
        )
      )
        issues.push(
          `Comparison values require complete cells of at most ${maxCell} characters and words of at most 18 characters; longer source needs another honest presentation.`,
        );
    }
  } else if (p.items && p.actionOrder) {
    ceiling(p.items.length, 2, p.actionOrder === 'ORDERED' ? 6 : 8, 'complete actions');
  }
  return issues;
}

import { describe, expect, it } from 'vitest';
describe('CSV export safety (overnight audit)', () => {
  it('formula-leading cell values are neutralized; normal values untouched', async () => {
    const { packCsv } = await import('./publishing');
    const csv = packCsv([
      {
        pinId: 'p1',
        sequence: 1,
        scheduledDate: '2026-09-24',
        scheduledTime: '12:00',
        boardName: 'Saving Money',
        imageFilename: 'a.png',
        title: '=HYPERLINK("http://evil")',
        description: '+SUM(A1:A9)',
        destinationUrl: 'https://ok.example',
        articleTitle: 'Normal',
        conceptAngle: '-bad',
        storageKey: '',
        articleId: null,
        creativeId: 'c',
        conceptId: null,
        experimentId: null,
      },
    ]);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("'+SUM");
    expect(csv).toContain("'-bad");
    expect(csv).toContain('Normal');
    expect(csv).not.toMatch(/[^'=]\+SUM/);
  });
});

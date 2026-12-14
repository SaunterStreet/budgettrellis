import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { CreativeJobFeedback } from './CreativeJobFeedback';
import { creativeJobDisplay } from './creative-job-display';
import incident from '../../../../../packages/creative-engine/src/artifact/fixtures/production-jsonb-incident.json';

// Vitest's JSX transform defaults to classic; Next uses its automatic transform.
vi.stubGlobal('React', React);
afterAll(() => vi.unstubAllGlobals());
describe('persisted artifact result server rendering', () => {
  it('renders the exact production job without rerunning generation', () => {
    const html = renderToStaticMarkup(
      React.createElement(CreativeJobFeedback, {
        payload: incident.job.payload,
        error: incident.job.error,
      }),
    );
    expect(html).toContain('1 recommended for human review.');
    expect(html).toContain('Candidates considered: 3');
    expect(html).toContain('Recommended: 1');
    expect(creativeJobDisplay(incident.job.payload, incident.job.status).stage).toBe(
      'Selected for human review',
    );
  });
  it.each([
    null,
    {},
    { artifactSelection: { rejected: [null], selected: {} } },
    { artifactSelection: [] },
  ])('renders incomplete/unsupported metadata %j safely', (payload) => {
    expect(() =>
      renderToStaticMarkup(React.createElement(CreativeJobFeedback, { payload })),
    ).not.toThrow();
  });
  it('renders a failure independently from incomplete result metadata', () => {
    const html = renderToStaticMarkup(
      React.createElement(CreativeJobFeedback, {
        payload: { artifactSelection: { selected: 1 } },
        error: 'SOURCE_CHANGED',
      }),
    );
    expect(html).toContain('This job failed');
    expect(html).not.toContain('recommended for human review');
  });
});

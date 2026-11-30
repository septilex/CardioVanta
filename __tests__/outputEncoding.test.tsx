/**
 * Output encoding: strings that come back from the API are rendered as text, never as markup. React escapes text
 * content by default and the codebase never uses dangerouslySetInnerHTML (asserted in
 * backend/tests/test_injection_defenses.py::test_frontend_never_injects_raw_html).
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { EvaluationsTable } from '../src/components/research/EvaluationsTable';
import type { ResearchEvaluations } from '../src/lib/api';

const HOSTILE = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=2</script>';

const data: ResearchEvaluations = {
  evaluations: [{
    version: '1.1.1', serialization: 'portable_json', cohort: 'x', cohort_name: HOSTILE, cohort_role: 'development',
    n_patients: 242, method: `nested CV ${HOSTILE}`, evaluated_on: '2026-11-01', source: 'reports/x.md',
    metric: 'roc_auc', value: 0.91,
  }],
  version_coverage: [],
  unevaluated_cohorts: [{ code: 'h', name: HOSTILE, country: 'Hungary', n_patients: 294, role: 'external' }],
};

it('renders hostile API strings as literal text, creating no elements and running no script', () => {
  const { container } = render(<EvaluationsTable data={data} />);
  expect(container.querySelector('img')).toBeNull();
  expect(container.querySelector('script')).toBeNull();
  expect(screen.getAllByText((text) => text.includes('<img src=x onerror=')).length).toBeGreaterThan(0);
  expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
});

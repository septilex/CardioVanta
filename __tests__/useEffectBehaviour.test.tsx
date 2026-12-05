/**
 * React side effects (useEffect) in three real CardioVanta components:
 *
 * - AnimatedNumber (src/components/motion/AnimatedNumber.tsx): starts a count-up animation, restarts it when
 *   `value` changes, and stops it in cleanup. Dependencies: [value, format, delay, reduce].
 * - Landing header (src/app/page.tsx): subscribes to window "scroll" to style the header, unsubscribes in cleanup.
 *   Dependencies: [] (one subscription for the component's lifetime).
 * - DatabaseEvaluations (src/components/research/DatabaseEvaluations.tsx): fetches research data and aborts the
 *   request in cleanup, so a discarded effect never updates state. Dependencies: [].
 *
 * Each is also checked under React.StrictMode, which in development mounts, cleans up and re-mounts every effect.
 */
import React, { StrictMode } from 'react';
import { act, render, screen } from '@testing-library/react';
import { animate } from 'framer-motion';
import { AnimatedNumber } from '../src/components/motion/AnimatedNumber';
import LandingPage from '../src/app/page';
import { DatabaseEvaluations } from '../src/components/research/DatabaseEvaluations';
import AIExplanation from '../src/app/assessment/AIExplanation';
import { ImportLive, POLL_MS, SOCKET_ATTEMPTS, resetLiveTransport } from '../src/components/research/ImportLive';
import { fetchResearchEvaluations, type ResearchEvaluations } from '../src/lib/api';
import { aiEnabled } from '../src/lib/aiExplanation';
import type { PredictResponse } from '../src/types';

jest.mock('framer-motion', () => {
  const actual = jest.requireActual('framer-motion');
  return { ...actual, animate: jest.fn(actual.animate), useReducedMotion: () => false };
});
jest.mock('../src/lib/api', () => {
  const actual = jest.requireActual('../src/lib/api');
  return { ...actual, fetchResearchEvaluations: jest.fn() };
});
jest.mock('../src/lib/aiExplanation', () => {
  const actual = jest.requireActual('../src/lib/aiExplanation');
  return { ...actual, aiEnabled: jest.fn() };
});
jest.mock('../src/lib/workspace', () => ({
  workspaceBase: '',
  getAccess: () => 'memory-token',
  refreshAccount: jest.fn().mockResolvedValue({ id: 'researcher' }),
  workspaceRequest: jest.fn(),
}));

const mockAnimate = animate as jest.MockedFunction<typeof animate>;
const mockFetch = fetchResearchEvaluations as jest.MockedFunction<typeof fetchResearchEvaluations>;

/** Replace framer-motion's animate with a recorder: each call returns controls whose stop() is tracked. */
function recordAnimations() {
  const runs: { to: number; stop: jest.Mock }[] = [];
  mockAnimate.mockImplementation(((from: number, to: number) => {
    const stop = jest.fn();
    runs.push({ to, stop });
    return { stop } as unknown as ReturnType<typeof animate>;
  }) as unknown as typeof animate);
  return runs;
}

const format = (n: number) => n.toFixed(1);

describe('AnimatedNumber: effect with dependencies and cleanup', () => {
  afterEach(() => mockAnimate.mockReset());

  it('starts one animation after mount', () => {
    const runs = recordAnimations();
    render(<AnimatedNumber value={42} format={format} />);
    expect(runs.map((r) => r.to)).toEqual([42]);
  });

  it('does not restart when it re-renders with the same dependencies', () => {
    const runs = recordAnimations();
    const { rerender } = render(<AnimatedNumber value={42} format={format} />);
    rerender(<AnimatedNumber value={42} format={format} className="changed" />);   // className is not a dependency
    expect(runs).toHaveLength(1);
    expect(runs[0].stop).not.toHaveBeenCalled();
  });

  it('stops the old animation and starts a new one when a dependency changes', () => {
    const runs = recordAnimations();
    const { rerender } = render(<AnimatedNumber value={42} format={format} />);
    rerender(<AnimatedNumber value={7} format={format} />);
    expect(runs.map((r) => r.to)).toEqual([42, 7]);
    expect(runs[0].stop).toHaveBeenCalledTimes(1);        // cleanup of the previous effect
    expect(runs[1].stop).not.toHaveBeenCalled();
  });

  it('stops the running animation on unmount', () => {
    const runs = recordAnimations();
    const { unmount } = render(<AnimatedNumber value={42} format={format} />);
    unmount();
    expect(runs[0].stop).toHaveBeenCalledTimes(1);
  });

  it('leaves exactly one animation running under Strict Mode', () => {
    const runs = recordAnimations();
    render(<StrictMode><AnimatedNumber value={42} format={format} /></StrictMode>);
    const running = runs.filter((r) => r.stop.mock.calls.length === 0);
    expect(running).toHaveLength(1);
  });
});

describe('Landing header: one scroll subscription for the lifetime of the page', () => {
  let added: jest.SpyInstance;
  let removed: jest.SpyInstance;
  const scrollCalls = (spy: jest.SpyInstance) => spy.mock.calls.filter(([type]) => type === 'scroll');

  beforeEach(() => {
    mockAnimate.mockReset();
    added = jest.spyOn(window, 'addEventListener');
    removed = jest.spyOn(window, 'removeEventListener');
  });
  afterEach(() => {
    added.mockRestore();
    removed.mockRestore();
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('styles the header after scrolling past 60px', () => {
    const { container } = render(<LandingPage />);
    const header = container.querySelector('header.lp-header') as HTMLElement;
    expect(header).not.toHaveClass('lp-header--scrolled');
    act(() => {
      Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
      window.dispatchEvent(new Event('scroll'));
    });
    expect(header).toHaveClass('lp-header--scrolled');
  });

  it('removes the same listener it added when the page unmounts', () => {
    const { unmount } = render(<LandingPage />);
    const headerListener = scrollCalls(added).find(([, , options]) => options && (options as AddEventListenerOptions).passive)?.[1];
    expect(headerListener).toBeDefined();
    unmount();
    expect(scrollCalls(removed).map(([, listener]) => listener)).toContain(headerListener);
  });

  it('keeps no extra scroll listener after Strict Mode re-runs the effect', () => {
    const { unmount } = render(<StrictMode><LandingPage /></StrictMode>);
    const live = () => {
      const adds = scrollCalls(added).map(([, l]) => l);
      const removes = new Set(scrollCalls(removed).map(([, l]) => l));
      return adds.filter((l) => !removes.has(l));
    };
    const liveWhileMounted = live().length;
    unmount();
    expect(live()).toHaveLength(0);                       // every listener added was removed
    expect(liveWhileMounted).toBeGreaterThan(0);
  });
});

describe('DatabaseEvaluations: fetch with abort-on-cleanup and no stale updates', () => {
  const data = (label: string): ResearchEvaluations => ({
    evaluations: [{ version: label, serialization: 'joblib', cohort: 'c', cohort_name: `Cohort ${label}`, cohort_role: 'development',
      n_patients: 242, method: 'm', evaluated_on: '2026-11-01', source: 's', metric: 'roc_auc', value: 0.9 }],
    version_coverage: [],
    unevaluated_cohorts: [],
  });

  beforeEach(() => mockFetch.mockReset());

  it('requests once per mount and aborts the request on unmount', () => {
    const signals: AbortSignal[] = [];
    mockFetch.mockImplementation((s) => { signals.push(s as AbortSignal); return new Promise(() => {}); });
    const { rerender, unmount } = render(<DatabaseEvaluations />);
    rerender(<DatabaseEvaluations />);                     // a re-render does not re-run a [] effect
    expect(mockFetch).toHaveBeenCalledTimes(1);
    unmount();
    expect(signals[0].aborted).toBe(true);
  });

  it('under Strict Mode, ignores the discarded first request even if it answers last', async () => {
    const pending: { signal: AbortSignal; resolve: (d: ResearchEvaluations) => void }[] = [];
    mockFetch.mockImplementation((signal) => new Promise((resolve) => pending.push({ signal: signal as AbortSignal, resolve })));
    render(<StrictMode><DatabaseEvaluations /></StrictMode>);

    expect(pending).toHaveLength(2);                       // mount, cleanup, re-mount
    expect(pending[0].signal.aborted).toBe(true);          // the first effect was cleaned up
    expect(pending[1].signal.aborted).toBe(false);

    await act(async () => pending[1].resolve(data('current')));
    await act(async () => pending[0].resolve(data('stale')));   // a late answer from the discarded effect

    expect(screen.getByText(/Cohort current/)).toBeInTheDocument();
    expect(screen.queryByText(/Cohort stale/)).not.toBeInTheDocument();
  });
});

describe('AIExplanation: useEffect dependency change, abort cleanup, and StrictMode', () => {
  const mockAiEnabled = aiEnabled as jest.MockedFunction<typeof aiEnabled>;
  const makeResult = (token: string): PredictResponse => ({
    prediction: {
      probability: 0.42,
      outcome: 'significant_obstructive_cad_present',
      probability_definition: 'Calibrated estimate',
      threshold_applied: null,
      class: null,
      threshold_status: 'no_validated_production_threshold_configured',
    },
    development_range_warning: { outside_development_range: false, features: [], note: null },
    explanation: {
      intercept: 0,
      contributions: { age: 0.1, sex: 0, cp: 0, trestbps: 0, chol: 0, fbs: 0, restecg: 0, thalach: 0, exang: 0, oldpeak: 0, slope: 0, ca: 0, thal: 0 },
      decision_function_log_odds: 0.1,
      note: 'log-odds',
    },
    shap_equivalent_explanation: {
      expected_value: 0,
      contributions: { age: 0.1, sex: 0, cp: 0, trestbps: 0, chol: 0, fbs: 0, restecg: 0, thalach: 0, exang: 0, oldpeak: 0, slope: 0, ca: 0, thal: 0 },
      decision_function_log_odds: 0.1,
      note: 'shap',
    },
    metadata: { package_version: '1.1.1', model_type: 'Logistic Regression', calibration_method: 'sigmoid', outcome_mapping: 'explicit_package_metadata' },
    explanation_token: token,
  });

  beforeEach(() => mockAiEnabled.mockReset());

  it('aborts prior aiEnabled request when result dependency changes and on unmount', () => {
    const signals: AbortSignal[] = [];
    mockAiEnabled.mockImplementation((signal) => {
      if (signal) signals.push(signal);
      return new Promise(() => {});
    });

    const { rerender, unmount } = render(<AIExplanation result={makeResult('tok-1')} />);
    expect(signals).toHaveLength(1);
    expect(signals[0].aborted).toBe(false);

    rerender(<AIExplanation result={makeResult('tok-2')} />);
    expect(signals).toHaveLength(2);
    expect(signals[0].aborted).toBe(true);
    expect(signals[1].aborted).toBe(false);

    unmount();
    expect(signals[1].aborted).toBe(true);
  });
});

describe('ImportLive: useEffect cleans up socket and timers on dependency change, unmount, and StrictMode', () => {
  class TrackingSocket {
    static instances: TrackingSocket[] = [];
    close = jest.fn();
    send = jest.fn();
    onclose?: (event: { code: number }) => void;
    constructor(public url: string) { TrackingSocket.instances.push(this); }
  }

  beforeEach(() => {
    TrackingSocket.instances = [];
    resetLiveTransport();
    Object.defineProperty(global, 'WebSocket', { configurable: true, value: TrackingSocket });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('closes the previous socket when batch.id changes and leaves one active socket in StrictMode', async () => {
    const { rerender, unmount } = render(
      <StrictMode><ImportLive batch={{ id: 'b-1', status: 'ready', row_count: 0 }} onState={jest.fn()} /></StrictMode>,
    );
    await act(async () => { await Promise.resolve(); });
    expect(TrackingSocket.instances).toHaveLength(1);

    rerender(<StrictMode><ImportLive batch={{ id: 'b-2', status: 'ready', row_count: 0 }} onState={jest.fn()} /></StrictMode>);
    await act(async () => { await Promise.resolve(); });
    expect(TrackingSocket.instances[0].close).toHaveBeenCalled();
    expect(TrackingSocket.instances).toHaveLength(2);

    unmount();
    expect(TrackingSocket.instances[1].close).toHaveBeenCalled();
  });

  it('clears polling timers when batch dependency changes or component unmounts', async () => {
    jest.useFakeTimers();
    const { workspaceRequest } = jest.requireMock('../src/lib/workspace') as { workspaceRequest: jest.Mock };
    workspaceRequest.mockReset().mockResolvedValue({ id: 'b-poll-1', status: 'importing', row_count: 0 });

    const { rerender, unmount } = render(
      <ImportLive batch={{ id: 'b-poll-1', status: 'ready', row_count: 0 }} onState={jest.fn()} />,
    );
    await act(async () => { await Promise.resolve(); });
    expect(TrackingSocket.instances).toHaveLength(1);
    act(() => TrackingSocket.instances[0].onclose?.({ code: 1008 }));
    await act(async () => { jest.advanceTimersByTime(0); await Promise.resolve(); });
    expect(workspaceRequest).toHaveBeenCalledWith('/research/imports/b-poll-1', { signal: expect.any(AbortSignal) });

    workspaceRequest.mockResolvedValue({ id: 'b-poll-2', status: 'importing', row_count: 0 });
    rerender(<ImportLive batch={{ id: 'b-poll-2', status: 'ready', row_count: 0 }} onState={jest.fn()} />);
    await act(async () => { jest.advanceTimersByTime(POLL_MS); await Promise.resolve(); });
    expect(workspaceRequest).toHaveBeenLastCalledWith('/research/imports/b-poll-2', { signal: expect.any(AbortSignal) });

    const countBeforeUnmount = workspaceRequest.mock.calls.length;
    unmount();
    await act(async () => { jest.advanceTimersByTime(POLL_MS * SOCKET_ATTEMPTS); });
    expect(workspaceRequest.mock.calls.length).toBe(countBeforeUnmount);
  });
});

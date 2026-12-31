/**
 * React side effects (useEffect) in two real CardioVanta components:
 *
 * - Landing header (src/app/page.tsx): subscribes to window "scroll" to style the header, unsubscribes in cleanup.
 *   Dependencies: [] (one subscription for the component's lifetime).
 * - ImportLive (src/components/research/ImportLive.tsx): opens a socket and timers, and closes them in cleanup.
 *
 * Each is also checked under React.StrictMode, which in development mounts, cleans up and re-mounts every effect.
 */
import React, { StrictMode } from 'react';
import { act, render } from '@testing-library/react';
import LandingPage from '../src/app/page';
import { ImportLive, POLL_MS, SOCKET_ATTEMPTS, resetLiveTransport } from '../src/components/research/ImportLive';

jest.mock('../src/lib/workspace', () => ({
  workspaceBase: '',
  getAccess: () => 'memory-token',
  refreshAccount: jest.fn().mockResolvedValue({ id: 'researcher' }),
  workspaceRequest: jest.fn(),
}));

describe('Landing header: one scroll subscription for the lifetime of the page', () => {
  let added: jest.SpyInstance;
  let removed: jest.SpyInstance;
  const scrollCalls = (spy: jest.SpyInstance) => spy.mock.calls.filter(([type]) => type === 'scroll');

  beforeEach(() => {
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

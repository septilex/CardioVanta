/**
 * Promises vs callbacks (src/lib/async.ts): `delay` turns setTimeout's callback into a promise, and
 * `withTimeout` races a task against that promise. Fake timers make the timing exact.
 */
import { TimeoutError, delay, withTimeout } from '../src/lib/async';
import { ApiError, fetchResearchEvaluations, predict } from '../src/lib/api';
import { refreshAccount, setAccess, workspaceRequest } from '../src/lib/workspace';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe('callback vs promise', () => {
  it('a callback runs later but gives the caller nothing to wait on', () => {
    const order: string[] = [];
    const returned = setTimeout(() => order.push('callback ran'), 100);
    order.push('caller continues');
    jest.advanceTimersByTime(100);
    expect(order).toEqual(['caller continues', 'callback ran']);
    expect(returned).not.toBeInstanceOf(Promise);
  });

  it('delay wraps the same timer in a promise the caller can await', async () => {
    const order: string[] = [];
    const waiting = delay(100).then(() => order.push('resolved'));
    order.push('caller continues');
    expect(order).toEqual(['caller continues']);
    await jest.advanceTimersByTimeAsync(100);
    await waiting;
    expect(order).toEqual(['caller continues', 'resolved']);
  });
});

describe('delay', () => {
  it('rejects with the abort reason and clears its timer when aborted', async () => {
    const controller = new AbortController();
    const waiting = delay(1_000, controller.signal);
    controller.abort(new Error('reset'));
    await expect(waiting).rejects.toThrow('reset');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('rejects at once when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(delay(10, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(jest.getTimerCount()).toBe(0);
  });
});

describe('withTimeout', () => {
  it('returns the task result and leaves no timer running', async () => {
    const task = delay(50).then(() => 'result');
    const result = withTimeout(task, 1_000);
    await jest.advanceTimersByTimeAsync(50);
    await expect(result).resolves.toBe('result');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('passes the task error through unchanged', async () => {
    const failing = Promise.reject(new Error('503 from API'));
    await expect(withTimeout(failing, 1_000)).rejects.toThrow('503 from API');
    expect(jest.getTimerCount()).toBe(0);
  });

  it('rejects with TimeoutError at the deadline and aborts the request', async () => {
    const controller = new AbortController();
    const never = new Promise<string>(() => {});
    const result = withTimeout(never, 75_000, controller);
    const check = expect(result).rejects.toBeInstanceOf(TimeoutError);
    await jest.advanceTimersByTimeAsync(75_000);
    await check;
    expect(controller.signal.aborted).toBe(true);
    expect(controller.signal.reason).toBeInstanceOf(TimeoutError);
  });

  it('does not time out a task that finishes just before the deadline', async () => {
    const result = withTimeout(delay(74_999).then(() => 'in time'), 75_000);
    await jest.advanceTimersByTimeAsync(74_999);
    await expect(result).resolves.toBe('in time');
  });
});

describe('async/await production API and workflow flows', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    setAccess('');
  });

  it('workspaceRequest awaits fetch and parses JSON on 200 and returns null on 204', async () => {
    const fetchMock = jest.fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ status: 'ready' }) })
      .mockResolvedValueOnce({ ok: true, status: 204, json: async () => null });
    global.fetch = fetchMock as unknown as typeof fetch;

    const first = await workspaceRequest<{ status: string }>('/research/imports/1');
    const second = await workspaceRequest<null>('/auth/logout', { method: 'POST' });

    expect(first).toEqual({ status: 'ready' });
    expect(second).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('workspaceRequest rejects with parsed detail and Retry-After on 429', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: { get: (k: string) => (k === 'Retry-After' ? '30' : null) },
      json: async () => ({ detail: 'Too many requests.' }),
    }) as unknown as typeof fetch;

    await expect(workspaceRequest('/auth/login', { method: 'POST' })).rejects.toThrow(
      'Too many requests. Retry in 30 seconds.',
    );
  });

  it('sequential async operations await refreshAccount before dependent batch creation and upload', async () => {
    const order: string[] = [];
    global.fetch = jest.fn(async (url: string) => {
      order.push(url);
      if (url.endsWith('/auth/refresh')) {
        return { ok: true, status: 200, json: async () => ({ access_token: 'tok-1', user: { id: 'u1', email: 'r@example.test', roles: ['researcher'] } }) };
      }
      if (url.endsWith('/research/imports')) {
        return { ok: true, status: 201, json: async () => ({ id: 'batch-99', status: 'ready', row_count: 0 }) };
      }
      return { ok: true, status: 200, json: async () => ({ id: 'batch-99', status: 'completed', row_count: 2 }) };
    }) as unknown as typeof fetch;

    const account = await refreshAccount();
    expect(account?.email).toBe('r@example.test');
    const batch = await workspaceRequest<{ id: string }>('/research/imports', { method: 'POST' });
    const uploaded = await workspaceRequest<{ status: string }>(`/research/imports/${batch.id}/file`, { method: 'POST' });

    expect(uploaded.status).toBe('completed');
    expect(order).toEqual([
      '/api/v1/auth/refresh',
      '/api/v1/research/imports',
      '/api/v1/research/imports/batch-99/file',
    ]);
  });

  it('predict and fetchResearchEvaluations await responses and propagate ApiError on rejection', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({ detail: 'Service unavailable', code: 'temporarily_unavailable' }),
    }) as unknown as typeof fetch;

    await expect(
      predict({
        age: 55, sex: 1, cp: 2, trestbps: 130, chol: 240, fbs: 0, restecg: 1,
        thalach: 150, exang: 0, oldpeak: 1.0, slope: 2, ca: 0, thal: 2,
      }),
    ).rejects.toMatchObject({ name: 'ApiError', status: 503, code: 'temporarily_unavailable' });

    await expect(fetchResearchEvaluations()).rejects.toBeInstanceOf(ApiError);
  });
});

describe('refreshAccount async shared request lifecycle', () => {
  const originalFetch = global.fetch;
  afterEach(() => { global.fetch = originalFetch; setAccess(''); });

  it('deduplicates concurrent refreshes and releases the pending request after failure and success', async () => {
    let reject!: (reason: Error) => void;
    const fetchMock = jest.fn().mockImplementationOnce(() => new Promise((_, fail) => { reject = fail; }))
      .mockResolvedValue({ ok: true, status: 200, json: async () => ({ access_token: 'new-token', user: { id: 'u1' } }) });
    global.fetch = fetchMock as unknown as typeof fetch;
    const first = refreshAccount();
    const second = refreshAccount();
    expect(first).toBe(second);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    reject(new Error('offline'));
    await expect(first).resolves.toBeNull();
    await expect(second).resolves.toBeNull();
    await expect(refreshAccount()).resolves.toEqual({ id: 'u1' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await expect(refreshAccount()).resolves.toEqual({ id: 'u1' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

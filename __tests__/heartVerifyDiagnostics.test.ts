/**
 * Failure diagnostics of the browser verification (scripts/heart_explorer_diagnostics.cjs, used by
 * scripts/verify_heart_explorer.cjs): an aborted run keeps every error it collected, reports the viewer's state, frame
 * loop and camera, survives failures while reporting, says what the evidence points at, and prints no secrets.
 */
import fs from 'fs';
import path from 'path';
import { PerspectiveCamera, Vector3 } from 'three';
import * as diagnostics from '../scripts/heart_explorer_diagnostics.cjs';

const {
  createRecorder,
  reportAbort,
  buildAbortReport,
  formatReport,
  classify,
  snapshotPage,
  cameraFromView,
  installFrameProbe,
  readPageState,
  redact,
  describeError,
} = diagnostics;

type Log = { lines: string[]; log: (line: string) => void; text: () => string };
const collect = (): Log => {
  const lines: string[] = [];
  return { lines, log: (line: string) => lines.push(String(line)), text: () => lines.join('\n') };
};
const clock = (start = 1000) => {
  let t = start;
  return { now: () => t, advance: (ms: number) => (t += ms) };
};
const restTimeout = (what = 'Escape', before = 78) => {
  const error = new Error(
    `the view did not come to rest after ${what} (rest sequence before: ${before}; now: {"camera":"rest","restSeq":"78"})`
  ) as Error & { diagnostic?: object };
  error.diagnostic = { kind: 'rest-timeout', step: what, restSeqBefore: before, timeoutMs: 20000, waitedMs: 20012 };
  return error;
};
/** A page state as readPageState returns it; override any part. */
const pageState = (overrides: Record<string, unknown> = {}) => ({
  path: '/explorer',
  visibility: 'visible',
  hasFocus: true,
  focus: { tag: 'canvas', viewerCanvas: true },
  viewerState: 'ready',
  stage: { camera: 'rest', restSeq: 78, selectedId: null, hitMesh: null },
  label: { hidden: true, anchorState: null, settled: true },
  frames: { requested: 500, delivered: 500, pending: 0, oldestPendingMs: null, sinceViewerFrameMs: 25000, sinceRestMs: 25000, callbackErrors: [] },
  view: null,
  ...overrides,
});
const fakePage = (state: unknown) => ({ isClosed: () => false, evaluate: jest.fn(async () => state) });

describe('an aborted verification run keeps what it collected', () => {
  it('reports every console error collected before the abort', async () => {
    const c = clock();
    const rec = createRecorder({ now: c.now });
    rec.track(fakePage(pageState()), 'desktop');
    rec.console('desktop', 'Failed to load resource: the server responded with a status of 500');
    c.advance(1500);
    rec.console('phone', 'THREE.WebGLRenderer: Context Lost.');
    const out = collect();
    const report = await reportAbort(restTimeout(), rec, { log: out.log });
    expect(report.consoleErrors).toHaveLength(2);
    expect(out.text()).toContain('Console errors (2):');
    expect(out.text()).toContain('desktop: Failed to load resource: the server responded with a status of 500');
    expect(out.text()).toContain('[1.5 s] phone: THREE.WebGLRenderer: Context Lost.');
  });

  it('reports every page error collected before the abort, with its stack', async () => {
    const rec = createRecorder();
    rec.track(fakePage(pageState()), 'desktop');
    const thrown = new TypeError("Cannot read properties of undefined (reading 'target')");
    rec.pageError('desktop', thrown);
    const out = collect();
    const report = await reportAbort(restTimeout(), rec, { log: out.log });
    expect(report.pageErrors).toHaveLength(1);
    expect(report.pageErrors[0]).toMatchObject({ label: 'desktop', name: 'TypeError' });
    expect(out.text()).toContain('Page errors (1):');
    expect(out.text()).toContain("desktop: TypeError: Cannot read properties of undefined (reading 'target')");
    expect(report.classification.category).toBe('application');
  });

  it('keeps the original verification failure visible, first, with how long it waited', async () => {
    const rec = createRecorder();
    rec.track(fakePage(pageState()), 'desktop');
    const out = collect();
    const error = restTimeout('Escape', 78);
    await reportAbort(error, rec, { log: out.log });
    const text = out.text();
    expect(text).toContain(`Reason: Error: ${error.message}`);
    expect(text.indexOf('Reason:')).toBeLessThan(text.indexOf('Classification:'));
    expect(text).toContain('waited 20.0 s (limit 20.0 s) for the view to come to rest after "Escape"; rest sequence before the action: 78');
    expect(text).toContain('Original error stack:');
    expect(text).toMatch(/heartVerifyDiagnostics\.test\.ts/); // the stack of the original error is kept
  });

  it('reports the last completed step, the step in progress and their timing', async () => {
    const c = clock();
    const rec = createRecorder({ now: c.now });
    rec.section('desktop: structures, pass 2 of 3');
    const first = rec.begin('select left atrium');
    c.advance(440);
    rec.complete(first);
    rec.begin('Escape');
    c.advance(20000);
    rec.track(fakePage(pageState()), 'desktop');
    const report = await buildAbortReport(restTimeout(), rec);
    expect(report.lastCompleted).toMatchObject({ name: 'select left atrium', durationMs: 440 });
    expect(report.step).toMatchObject({ name: 'Escape', runningMs: 20000, section: 'desktop: structures, pass 2 of 3' });
    const text = formatReport(report);
    expect(text).toContain('last completed: "select left atrium"');
    expect(text).toContain('took 440 ms');
    expect(text).toContain('in progress: "Escape" (started at 0.4 s, running 20.0 s)');
    expect(text).toContain('section: desktop: structures, pass 2 of 3');
  });

  it('records browser events and scripts injected by the browser host, separately from the site', async () => {
    const rec = createRecorder();
    rec.track(fakePage(pageState()), 'desktop');
    rec.foreignFrom(async () => ['In-Page%20Side%20Assistant%20(Gemini%20Edition).user.js', 'http://local.adguard.org/?ts=1&url=http%3A%2F%2F127.0.0.1']);
    rec.browserEvent('desktop', 'page crashed');
    const out = collect();
    const report = await reportAbort(new Error('page.evaluate: Target page, context or browser has been closed'), rec, { log: out.log });
    expect(report.foreignScripts).toEqual(['In-Page Side Assistant (Gemini Edition).user.js', 'http://local.adguard.org/?[query removed]']);
    expect(out.text()).toContain('Scripts injected by the browser host, not from the site (2):');
    expect(out.text()).toContain('Browser events (1):');
    expect(report.classification.category).toBe('environment');
  });
});

describe('reporting survives failures while reporting', () => {
  it('reports the run when the page state cannot be read', async () => {
    const rec = createRecorder();
    rec.console('desktop', 'an error before the abort');
    rec.track({ isClosed: () => false, evaluate: jest.fn(async () => { throw new Error('Execution context was destroyed'); }) }, 'desktop');
    const out = collect();
    const report = await reportAbort(restTimeout(), rec, { log: out.log });
    expect(report.page).toEqual({ unavailable: 'Execution context was destroyed' });
    expect(out.text()).toContain('state unavailable: Execution context was destroyed');
    expect(out.text()).toContain('an error before the abort');
  });

  it('does not wait for a page that never answers', async () => {
    const rec = createRecorder();
    rec.track({ isClosed: () => false, evaluate: () => new Promise(() => {}) }, 'desktop');
    const started = Date.now();
    const report = await buildAbortReport(restTimeout(), rec, { timeoutMs: 50 });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(report.page.unavailable).toMatch(/did not answer within 50 ms/);
  });

  it('reports a closed page and a missing page', async () => {
    expect(await snapshotPage({ isClosed: () => true, evaluate: jest.fn() })).toEqual({ unavailable: 'the page was already closed' });
    expect(await snapshotPage(undefined)).toEqual({ unavailable: 'no page was open' });
  });

  it('falls back to the original error and the raw collected errors if building the report fails', async () => {
    const rec = createRecorder();
    rec.console('desktop', 'console error before the abort');
    rec.pageError('desktop', new Error('page error before the abort'));
    const out = collect();
    let calls = 0;
    const log = (line: string) => {
      calls += 1;
      if (calls === 1) throw new Error('stderr closed'); // printing the full report fails
      out.log(line);
    };
    const error = restTimeout();
    await expect(reportAbort(error, rec, { log })).resolves.toBeDefined();
    const text = out.text();
    expect(text).toContain(`VERIFICATION ABORTED: Error: ${error.message}`);
    expect(text).toContain('(the diagnostic report itself failed: stderr closed)');
    expect(text).toContain('console error before the abort');
    expect(text).toContain('page error before the abort');
  });

  it('reports when the injected-script list or the JSON file cannot be produced', async () => {
    const rec = createRecorder();
    rec.track(fakePage(pageState()), 'desktop');
    rec.foreignFrom(() => { throw new Error('CDP session closed'); });
    const out = collect();
    const report = await reportAbort(restTimeout(), rec, {
      log: out.log,
      jsonPath: 'diag.json',
      writeJson: () => { throw new Error('EACCES'); },
    });
    expect(report.foreignScriptsUnavailable).toBe('CDP session closed');
    expect(out.text()).toContain('(list unavailable: CDP session closed)');
    expect(out.text()).toContain('Diagnostics could not be written to diag.json: EACCES');
  });

  it('writes the report as JSON when asked', async () => {
    const rec = createRecorder();
    rec.track(fakePage(pageState()), 'desktop');
    const written: Record<string, string> = {};
    await reportAbort(restTimeout(), rec, { log: () => {}, jsonPath: 'out.json', writeJson: (file: string, text: string) => (written[file] = text) });
    expect(JSON.parse(written['out.json'])).toMatchObject({ reason: { detail: { kind: 'rest-timeout' } }, page: { viewerState: 'ready' } });
  });

  it('handles thrown values that are not errors', async () => {
    const out = collect();
    await reportAbort('plain string thrown', createRecorder(), { log: out.log });
    expect(out.text()).toContain('Reason: string: plain string thrown');
    await reportAbort(undefined, createRecorder(), { log: out.log });
    expect(out.text()).toContain('unknown error (nothing was thrown)');
    expect(describeError({ code: 7 })).toMatchObject({ message: '{"code":7}' });
  });
});

describe('camera and frame-loop state', () => {
  it('reports the camera position and viewing direction from the last view matrix', async () => {
    const camera = new PerspectiveCamera(35, 1.5, 0.01, 10);
    camera.position.set(0.1, 0.2, 0.45);
    camera.lookAt(new Vector3(0, 0, 0));
    camera.updateMatrixWorld();
    const matrix = Array.from(camera.matrixWorldInverse.elements);
    const rec = createRecorder();
    rec.track(fakePage(pageState({ view: { matrix, ageMs: 1234 } })), 'desktop');
    const report = await buildAbortReport(restTimeout(), rec);
    const expected = new Vector3(-0.1, -0.2, -0.45).normalize();
    expect(report.page.camera.position[0]).toBeCloseTo(0.1, 4);
    expect(report.page.camera.position[1]).toBeCloseTo(0.2, 4);
    expect(report.page.camera.position[2]).toBeCloseTo(0.45, 4);
    expect(report.page.camera.looking[0]).toBeCloseTo(expected.x, 3);
    expect(report.page.camera.looking[2]).toBeCloseTo(expected.z, 3);
    expect(report.page.camera.changedMsAgo).toBe(1234);
    const text = formatReport(report);
    expect(text).toContain('camera: position (0.1000, 0.2000, 0.4500)');
    expect(text).toContain('view last changed 1234 ms ago; orbit target not exposed by the viewer');
    expect(text).toContain('data-camera rest; rest sequence 78; selected none; label hidden');
    expect(text).toContain('frame loop: 500 frames requested, 500 delivered, 0 pending');
  });

  it('rejects view matrices it cannot use', () => {
    expect(cameraFromView(undefined)).toBeNull();
    expect(cameraFromView([1, 2, 3])).toBeNull();
    expect(cameraFromView(new Array(16).fill(Number.NaN))).toBeNull();
  });

  describe('the in-page probe', () => {
    const win = window as unknown as Window & { __hxProbe?: unknown; requestAnimationFrame: typeof requestAnimationFrame };
    let original: typeof requestAnimationFrame;
    let queued: Map<number, FrameRequestCallback>;
    beforeEach(() => {
      original = window.requestAnimationFrame;
      queued = new Map();
      let next = 1;
      // A controllable frame source: frames run only when the test delivers them.
      window.requestAnimationFrame = ((cb: FrameRequestCallback) => {
        queued.set(next, cb);
        return next++;
      }) as typeof requestAnimationFrame;
      delete win.__hxProbe;
      document.body.innerHTML = '';
    });
    afterEach(() => {
      window.requestAnimationFrame = original;
      delete win.__hxProbe;
      document.body.innerHTML = '';
    });
    const deliver = (id: number) => {
      const cb = queued.get(id)!;
      queued.delete(id);
      cb(performance.now());
    };

    it('counts requested, delivered and pending frames and keeps callback exceptions without hiding them', () => {
      installFrameProbe();
      const a = window.requestAnimationFrame(() => {});
      window.requestAnimationFrame(() => {});
      const c = window.requestAnimationFrame(() => {
        throw new Error('frame exploded');
      });
      deliver(a);
      expect(() => deliver(c)).toThrow('frame exploded'); // still thrown to the page as before
      const state = readPageState();
      expect(state.frames).toMatchObject({ requested: 3, delivered: 2, pending: 1 });
      expect(state.frames.callbackErrors).toEqual([expect.objectContaining({ message: 'frame exploded' })]);
      expect(state.stage).toBeNull();
      expect(state.view).toBeNull();
    });

    it('reads the viewer state from a fixed list of fields, never the label text', async () => {
      installFrameProbe();
      document.body.innerHTML = `
        <div class="hx-viewport" data-viewer-state="ready">
          <div class="hx-stage" data-camera="rest" data-rest-seq="12" data-selected-id="left-ventricle" data-hit-mesh="VH_M_left_ventricle">
            <canvas class="hx-canvas" tabindex="0"></canvas>
            <div class="hx-label" data-anchor-state="visible" data-anchor-settled="true">Left ventricle. Patient age 63, SBP 150</div>
          </div>
        </div>`;
      (document.querySelector('.hx-canvas') as HTMLElement).focus();
      const state = readPageState();
      expect(state.stage).toEqual({ camera: 'rest', restSeq: 12, selectedId: 'left-ventricle', hitMesh: 'VH_M_left_ventricle' });
      expect(state.label).toEqual({ hidden: false, anchorState: 'visible', settled: true });
      expect(state.focus).toEqual({ tag: 'canvas', viewerCanvas: true });
      expect(JSON.stringify(state)).not.toMatch(/Patient|age 63|SBP/);
    });

    it('notes when the viewer last rendered and last came to rest', async () => {
      installFrameProbe();
      document.body.innerHTML = '<div class="hx-stage"></div>';
      const stage = document.querySelector('.hx-stage') as HTMLElement;
      expect(readPageState().frames.sinceViewerFrameMs).toBeNull();
      stage.dataset.camera = 'rest';
      stage.dataset.restSeq = '1';
      await new Promise((resolve) => setTimeout(resolve, 0)); // mutation records are delivered as a microtask
      const frames = readPageState().frames;
      expect(frames.sinceViewerFrameMs).toEqual(expect.any(Number));
      expect(frames.sinceRestMs).toEqual(expect.any(Number));
    });
  });
});

describe('missing diagnostic fields are handled safely', () => {
  it('classifies, formats and builds reports from empty or partial input', async () => {
    expect(classify(undefined)).toEqual({ category: 'undetermined', findings: [] });
    expect(classify({})).toEqual({ category: 'undetermined', findings: [] });
    expect(() => formatReport(undefined)).not.toThrow();
    expect(() => formatReport({ page: {}, classification: undefined })).not.toThrow();
    const report = await buildAbortReport(new Error('x'), undefined);
    expect(report.page).toEqual({ unavailable: 'no page was open' });
    expect(report.classification.category).toBe('undetermined');
  });

  it('reports a page without the viewer or without the probe', async () => {
    const rec = createRecorder();
    rec.track(fakePage({ path: '/assessment', visibility: 'visible', focus: null, viewerState: null, stage: null, label: null, frames: null, view: null }), 'desktop');
    const text = formatReport(await buildAbortReport(restTimeout(), rec));
    expect(text).toContain('viewer absent; data-camera n/a; rest sequence n/a; selected n/a; label n/a');
    expect(text).toContain('frame loop: not instrumented on this page');
    expect(text).toContain('camera: no view matrix recorded on this page');
    expect(text).toContain('keyboard focus none');
  });

  it('reports a page that returns nothing', async () => {
    expect(await snapshotPage(fakePage(null))).toEqual({ unavailable: 'the page returned no state' });
  });
});

describe('what the evidence points at', () => {
  const report = (overrides: Record<string, unknown>) => ({
    reason: describeError(restTimeout()),
    step: { name: 'Escape', runningMs: 20000 },
    page: pageState(),
    consoleErrors: [],
    pageErrors: [],
    browserEvents: [],
    foreignScripts: [],
    ...overrides,
  });

  it('input that never reached the viewer is a harness (or outside-interaction) failure', () => {
    const result = classify(report({ page: pageState({ focus: { tag: 'body', viewerCanvas: false } }) }));
    expect(result.category).toBe('harness');
    expect(result.findings[0].evidence).toMatch(/did not render at all after the action \(keyboard focus: a <body> element\)/);
  });

  it('frames other scripts keep pending do not hide input that never reached the viewer', () => {
    const frames = { ...pageState().frames, pending: 2, oldestPendingMs: 890 }; // healthy, if late
    expect(classify(report({ page: pageState({ frames }) })).category).toBe('harness');
  });

  it('a frame the browser never delivers is environmental', () => {
    const frames = { ...pageState().frames, pending: 1, oldestPendingMs: 19000, sinceViewerFrameMs: 19010 };
    expect(classify(report({ page: pageState({ frames }) })).category).toBe('environment');
  });

  it('a viewer that rendered and then stopped without rest, with nothing pending, is an application failure', () => {
    const frames = { ...pageState().frames, sinceViewerFrameMs: 19500 };
    const result = classify(report({ page: pageState({ frames }) }));
    expect(result.category).toBe('application');
    expect(result.findings[0].evidence).toMatch(/stopped without reporting rest/);
  });

  it('a view still moving when the wait ends is an application failure', () => {
    const frames = { ...pageState().frames, sinceViewerFrameMs: 10 };
    const stage = { camera: 'moving', restSeq: 78, selectedId: null, hitMesh: null };
    expect(classify(report({ page: pageState({ frames, stage }) })).category).toBe('application');
  });

  it('an exception in a frame callback is an application failure even if frames were also starved', () => {
    const frames = { ...pageState().frames, pending: 1, oldestPendingMs: 5000, callbackErrors: [{ at: 1, message: 'boom' }] };
    expect(classify(report({ page: pageState({ frames }) })).category).toBe('application');
  });

  it('a script error in the verifier is a harness failure', () => {
    const error = new TypeError("Cannot read properties of null (reading 'x')");
    error.stack = `TypeError: Cannot read properties of null (reading 'x')\n    at checkStructures (C:\\repo\\scripts\\verify_heart_explorer.cjs:300:20)`;
    expect(classify(report({ reason: describeError(error), consoleErrors: [{ text: 'x' }] })).category).toBe('harness');
  });

  it('a browser that went away is environmental', () => {
    expect(classify(report({ reason: describeError(new Error('page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:3370/explorer')) })).category).toBe('environment');
  });

  it('injected scripts alone are context, not a cause', () => {
    const result = classify(report({ reason: describeError(new Error('locator.click: Timeout 30000ms exceeded.')), page: { unavailable: 'x' }, foreignScripts: ['x.user.js'] }));
    expect(result.category).toBe('undetermined');
    expect(result.findings).toEqual([{ category: 'environment', evidence: expect.stringMatching(/injected into the page by the browser host \(context/) }]);
  });
});

describe('diagnostic output exposes no secrets or sensitive values', () => {
  const secrets = [
    'sk-ant-api03-AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
    'Bearer abcdef0123456789abcdef',
    'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U',
    'password=hunter2-very-secret',
    'API_KEY: "live-key-0123456789"',
    'postgresql://cardio:S3cretPass@db.internal:5432/app',
    'patient.name@example.com',
    'ghp_0123456789abcdefghijABCDEFGHIJ012345',
    'AKIAIOSFODNN7EXAMPLE',
  ];

  it('redacts secrets, credentials, e-mail addresses and URL query strings', () => {
    const text = redact(`${secrets.join(' | ')} | GET http://127.0.0.1:3370/api/v1/predict?age=63&chol=289&token=abc`);
    for (const fragment of ['AbCdEfGhIjKl', 'abcdef0123456789abcdef', 'dozjgNryP4J3', 'hunter2', 'live-key-0123456789', 'S3cretPass', 'patient.name@example.com', 'ghp_0123', 'AKIAIOSFODNN7EXAMPLE', 'age=63', 'chol=289', 'token=abc']) {
      expect(text).not.toContain(fragment);
    }
    expect(text).toContain('http://127.0.0.1:3370/api/v1/predict?[query removed]');
  });

  it('keeps secrets out of the whole report: errors, page errors, browser events, the reason and the JSON', async () => {
    const rec = createRecorder();
    rec.track(fakePage(pageState()), 'desktop');
    rec.console('desktop', `request failed ${secrets[0]} ${secrets[5]}`);
    const pageError = new Error(`token=${'z'.repeat(20)} leaked ${secrets[6]}`);
    rec.pageError('desktop', pageError);
    rec.browserEvent('browser', 'disconnected', `Authorization: ${secrets[1]}`);
    const out = collect();
    const written: string[] = [];
    await reportAbort(new Error(`timed out at http://127.0.0.1:3370/explorer?session_id=abc123&password=x`), rec, {
      log: out.log,
      jsonPath: 'x.json',
      writeJson: (_file: string, text: string) => written.push(text),
    });
    const everything = out.text() + written.join('');
    for (const fragment of ['AbCdEfGhIjKl', 'S3cretPass', 'zzzzzzzzzzzz', 'patient.name@example.com', 'abcdef0123456789abcdef', 'abc123']) {
      expect(everything).not.toContain(fragment);
    }
    expect(everything).toContain('[redacted');
  });

  it('removes terminal colour codes and keeps code locations rather than repeated call-log lines', () => {
    const error = new Error('page.goto: net::ERR_CONNECTION_REFUSED\nCall log:\n\u001b[2m  - navigating\u001b[22m');
    error.stack = `Error: ${error.message}\n    at open (C:\\repo\\scripts\\verify_heart_explorer.cjs:164:14)`;
    const described = describeError(error);
    expect(described.message).not.toMatch(/\u001b/);
    expect(described.stack).toEqual(['at open (C:\\repo\\scripts\\verify_heart_explorer.cjs:164:14)']);
  });

  it('does not list the browser\'s own error page as an injected script', () => {
    const rec = createRecorder();
    rec.foreign(['chrome-error://chromewebdata/', 'In-Page%20Side%20Assistant.user.js']);
    expect(rec.state.foreignScripts).toEqual(['In-Page Side Assistant.user.js']);
  });

  it('shortens very long messages', () => {
    expect(redact('x'.repeat(2000)).length).toBeLessThan(600);
  });
});

describe('the verifier uses the diagnostics', () => {
  const verifier = fs.readFileSync(path.join(__dirname, '..', 'scripts', 'verify_heart_explorer.cjs'), 'utf8');

  it('reports an abort with everything collected instead of only the error', () => {
    expect(verifier).toMatch(/\}\)\(\)\.catch\(async \(err\) => \{[\s\S]*diagnostics\.reportAbort\(err, diag,[\s\S]*process\.exit\(1\);/);
  });

  it('records console and page errors as they happen, alongside the existing failure list', () => {
    expect(verifier).toMatch(/errors\.push\(`\$\{label\}: \$\{msg\.text\(\)\}`\);\s*diag\.console\(label, msg\.text\(\)\);/);
    expect(verifier).toMatch(/errors\.push\(`\$\{label\}: \$\{err\.message\}`\);\s*diag\.pageError\(label, err\);/);
    expect(verifier).toContain("for (const e of errors) failures.push(`console: ${e}`);"); // a passing-length run still fails on them
  });

  it('records steps, the rest-timeout detail and probes every browser context', () => {
    expect(verifier).toMatch(/const step = diag\.begin\(what\);[\s\S]*?await untilRest\(page, before, what\);\s*diag\.complete\(step\);/);
    expect(verifier).toMatch(/error\.diagnostic = \{ kind: 'rest-timeout', step: what, restSeqBefore: before, timeoutMs: REST_TIMEOUT/);
    expect(verifier).toContain('await context.addInitScript(diagnostics.installFrameProbe);');
    expect(verifier.match(/browser\.newContext\(/g)).toHaveLength(1); // only inside the probing helper
  });

  it('keeps the rest wait, its timeout and its failure message unchanged', () => {
    expect(verifier).toContain('const REST_TIMEOUT = 20000;');
    expect(verifier).toContain('throw error;');
    expect(verifier).toContain('the view did not come to rest after ${what} (rest sequence before: ${before}; now: ${state})');
  });
});

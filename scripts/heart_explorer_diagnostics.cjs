// Failure diagnostics for scripts/verify_heart_explorer.cjs.
//
// When a verification run aborts (an action times out, the browser goes away, the verifier itself throws), the report
// keeps everything collected up to that point: console and page errors, browser events, the last completed step and
// the one in progress, the viewer's state (data-camera, rest sequence, selection, label), the frame loop (frames
// requested and delivered, the oldest frame still pending, frame-callback exceptions) and the camera pose as last
// uploaded to the GPU. It then says whether the evidence points at the application, the test harness or the
// environment the browser runs in, or that it cannot tell.
//
// Nothing here changes how the site behaves. The in-page probe only observes: it counts requestAnimationFrame calls
// (rethrowing any exception a callback throws), keeps the last view matrix three.js uploads, and timestamps the
// viewer's data-camera / data-rest-seq writes. Output is redacted: secrets, tokens, e-mail addresses and URL query
// strings are removed, and page state is read field by field from a fixed list, never as free page text.
'use strict';

const MAX_TEXT = 500;
const MAX_ENTRIES = 100;
const SNAPSHOT_TIMEOUT_MS = 5000;
/**
 * A frame the browser has not delivered after this long is not merely late; it is not coming. Frames pending for
 * almost a second were seen in healthy headless runs, so the bar is well above that and well below the rest timeout.
 */
const STARVED_FRAME_MS = 5000;

// ─── Redaction ───

const SECRET_KEYS =
  'api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|id[_-]?token|auth[_-]?token|token|secret|client[_-]?secret|' +
  'password|passwd|pwd|authorization|cookie|session[_-]?id|sessionid|private[_-]?key|database[_-]?url|dsn';
// Terminal colour codes (Playwright adds them to its messages).
const ANSI = /\u001b\[[0-9;]*[A-Za-z]/g;
/** Browser-internal documents (Chrome's own error page and UI) are not scripts injected by the host. */
const BROWSER_INTERNAL = /^(?:chrome-error|chrome|devtools|about):/i;
const REDACTIONS = [
  // URL query strings and fragments can carry anything (tokens, form values); keep only origin and path.
  [/\b(https?:\/\/[^\s?#"'<>]+)[?#][^\s"'<>]*/gi, '$1?[query removed]'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{6,}/gi, 'Bearer [redacted]'],
  [/\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}/g, '[redacted token]'],
  [/\b(?:sk|pk|rk)-(?:[A-Za-z]+-)?[A-Za-z0-9_-]{16,}/g, '[redacted key]'],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, '[redacted token]'],
  [/\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g, '[redacted key]'],
  [/\b[a-z][a-z0-9+.-]*:\/\/[^\s:/@]+:[^\s@/]+@/gi, '[redacted credentials]@'],
  [new RegExp(`\\b(${SECRET_KEYS})\\b(\\s*["']?\\s*[:=]\\s*["']?)[^\\s"'&,;}]+`, 'gi'), '$1$2[redacted]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[redacted e-mail]'],
];

/**
 * Text safe to print: secrets removed, shortened to `max` characters. Never throws.
 * @param {unknown} value
 * @param {number} [max]
 * @returns {string}
 */
function redact(value, max = MAX_TEXT) {
  let text;
  try {
    text = typeof value === 'string' ? value : value instanceof Error ? value.message : String(value);
  } catch {
    text = '[unprintable value]';
  }
  text = text.replace(ANSI, '');
  for (const [pattern, replacement] of REDACTIONS) text = text.replace(pattern, replacement);
  return text.length > max ? `${text.slice(0, max)}… [${text.length - max} more characters]` : text;
}

/**
 * The message and the first stack lines of an error, redacted. Handles non-Error throws.
 * @param {any} error
 * @returns {{ name: string, message: string, stack: string[], detail?: any }}
 */
function describeError(error) {
  if (error === undefined || error === null) return { name: 'Error', message: 'unknown error (nothing was thrown)', stack: [] };
  if (!(error instanceof Error) && typeof error !== 'object') return { name: typeof error, message: redact(error), stack: [] };
  let stack = [];
  try {
    const lines = String(error.stack || '')
      .split('\n')
      .slice(1)
      .map((line) => redact(line.trim(), 300))
      .filter(Boolean);
    // Multi-line messages (Playwright's call logs) repeat in the stack; keep the code locations when there are any.
    const frames = lines.filter((line) => line.startsWith('at '));
    stack = (frames.length ? frames : lines).slice(0, 8);
  } catch {
    stack = [];
  }
  return {
    name: redact(error.name || 'Error', 80),
    message: redact(error.message === undefined ? safeJson(error) : error.message, 2000),
    stack,
    detail: describeDetail(error.diagnostic),
  };
}

/** The verifier's structured failure detail, copied field by field (known fields only). */
function describeDetail(detail) {
  if (!detail || typeof detail !== 'object') return undefined;
  const number = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  return {
    kind: redact(detail.kind, 40),
    step: redact(detail.step, 160),
    restSeqBefore: number(detail.restSeqBefore),
    timeoutMs: number(detail.timeoutMs),
    waitedMs: number(detail.waitedMs),
  };
}

function safeJson(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return '[unserialisable value]';
  }
}

// ─── Recording during the run ───

/**
 * Collects what the run sees, in the order it happens: console and page errors, browser events, foreign scripts and
 * the verification steps. `now` is injectable for tests.
 * @param {{ now?: () => number }} [options]
 */
function createRecorder({ now = Date.now } = {}) {
  const startedAt = now();
  /** @type {any} */
  const state = {
    consoleErrors: [],
    pageErrors: [],
    browserEvents: [],
    foreignScripts: [],
    section: null,
    current: null,
    lastCompleted: null,
    completedSteps: 0,
    page: null,
    pageLabel: null,
    foreignSource: null,
  };
  const at = () => now() - startedAt;
  const push = (list, entry) => {
    list.push(entry);
    if (list.length > MAX_ENTRIES) list.splice(0, list.length - MAX_ENTRIES);
  };
  return {
    state,
    startedAt,
    elapsed: at,
    /** @param {string} label @param {string} text */
    console(label, text) {
      push(state.consoleErrors, { at: at(), label: redact(label, 40), text: redact(text) });
    },
    /** @param {string} label @param {any} error */
    pageError(label, error) {
      const { name, message, stack } = describeError(error);
      push(state.pageErrors, { at: at(), label: redact(label, 40), name, message, stack: stack.slice(0, 4) });
    },
    /** @param {string} label @param {string} kind @param {string} [detail] */
    browserEvent(label, kind, detail = '') {
      push(state.browserEvents, { at: at(), label: redact(label, 40), kind: redact(kind, 60), detail: redact(detail) });
    },
    /** @param {string[]} urls */
    foreign(urls) {
      state.foreignScripts = foreignList(urls);
    },
    /** A function returning the foreign scripts seen so far, for runs that abort before they are listed. */
    /** @param {() => (string[] | Promise<string[]>)} source */
    foreignFrom(source) {
      state.foreignSource = source;
    },
    /** The page the run is currently driving; its state is read when the run aborts. */
    /** @param {any} page @param {string} label */
    track(page, label) {
      state.page = page;
      state.pageLabel = label;
    },
    /** @param {string} name */
    section(name) {
      state.section = redact(name, 120);
    },
    /** @param {string} name */
    begin(name) {
      state.current = { name: redact(name, 160), section: state.section, startedAt: at() };
      return state.current;
    },
    /** @param {any} [step] */
    complete(step) {
      const finished = step || state.current;
      if (!finished) return;
      state.lastCompleted = { ...finished, finishedAt: at(), durationMs: at() - finished.startedAt };
      state.completedSteps += 1;
      if (state.current === finished) state.current = null;
    },
  };
}

/** Injected-script URLs, decoded, redacted and without browser-internal documents. */
function foreignList(urls) {
  return [...new Set((urls || []).filter((u) => !BROWSER_INTERNAL.test(String(u))).map((u) => redact(safeDecode(u), 300)))];
}

function safeDecode(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return String(text);
  }
}

// ─── In-page probe (installed with context.addInitScript; must be self-contained) ───

function installFrameProbe() {
  if (window.__hxProbe) return;
  const probe = {
    requested: 0,
    delivered: 0,
    pending: new Map(),
    callbackErrors: [],
    lastViewerFrameAt: null,
    lastRestAt: null,
    view: null,
    viewAt: null,
  };
  window.__hxProbe = probe;
  const raf = window.requestAnimationFrame.bind(window);
  const caf = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = function (callback) {
    probe.requested += 1;
    const requestedAt = performance.now();
    const id = raf(function (time) {
      probe.pending.delete(id);
      probe.delivered += 1;
      try {
        return callback(time);
      } catch (error) {
        probe.callbackErrors.push({
          at: Math.round(performance.now()),
          message: String((error && error.message) || error).slice(0, 300),
        });
        if (probe.callbackErrors.length > 20) probe.callbackErrors.shift();
        throw error;
      }
    });
    probe.pending.set(id, requestedAt);
    return id;
  };
  window.cancelAnimationFrame = function (id) {
    probe.pending.delete(id);
    return caf(id);
  };
  // The viewer writes data-camera on every frame it renders and data-rest-seq when the view comes to rest.
  const observe = () => {
    new MutationObserver(function (records) {
      const now = performance.now();
      for (const record of records) {
        if (record.attributeName === 'data-camera') probe.lastViewerFrameAt = now;
        else if (record.attributeName === 'data-rest-seq') probe.lastRestAt = now;
      }
    }).observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['data-camera', 'data-rest-seq'] });
  };
  if (document.documentElement) observe();
  else document.addEventListener('DOMContentLoaded', observe, { once: true });
  // The camera as the GPU last saw it: three.js uploads the view matrix as the `viewMatrix` uniform.
  if (typeof WebGL2RenderingContext !== 'undefined') {
    const proto = WebGL2RenderingContext.prototype;
    const names = new WeakMap();
    const getUniformLocation = proto.getUniformLocation;
    proto.getUniformLocation = function (program, name) {
      const location = getUniformLocation.call(this, program, name);
      if (location && name === 'viewMatrix') names.set(location, true);
      return location;
    };
    const uniformMatrix4fv = proto.uniformMatrix4fv;
    proto.uniformMatrix4fv = function (location, transpose, data) {
      if (location && names.has(location) && data && data.length >= 16) {
        const view = probe.view;
        let changed = !view;
        for (let i = 0; !changed && i < 16; i++) changed = view[i] !== data[i];
        if (changed) {
          probe.view = Array.prototype.slice.call(data, 0, 16);
          probe.viewAt = performance.now();
        }
      }
      return uniformMatrix4fv.apply(this, arguments);
    };
  }
}

/**
 * Reads the viewer's state in the page: a fixed list of fields, no free text. Runs in the browser.
 * @returns {any}
 */
function readPageState() {
  const now = performance.now();
  const stage = document.querySelector('.hx-stage');
  const label = document.querySelector('.hx-label');
  const viewport = document.querySelector('.hx-viewport');
  const probe = window.__hxProbe;
  const active = document.activeElement;
  const age = (t) => (typeof t === 'number' ? Math.round(now - t) : null);
  let oldestPending = null;
  if (probe) for (const t of probe.pending.values()) oldestPending = oldestPending === null ? t : Math.min(oldestPending, t);
  return {
    path: location.pathname,
    visibility: document.visibilityState,
    hasFocus: document.hasFocus(),
    focus: active ? { tag: active.tagName.toLowerCase(), viewerCanvas: active.classList.contains('hx-canvas') } : null,
    viewerState: viewport ? viewport.dataset.viewerState || null : null,
    stage: stage
      ? {
          camera: stage.dataset.camera || null,
          restSeq: stage.dataset.restSeq === undefined ? null : Number(stage.dataset.restSeq),
          selectedId: stage.dataset.selectedId || null,
          hitMesh: stage.dataset.hitMesh || null,
        }
      : null,
    label: label
      ? { hidden: label.hidden, anchorState: label.dataset.anchorState || null, settled: label.dataset.anchorSettled === 'true' }
      : null,
    frames: probe
      ? {
          requested: probe.requested,
          delivered: probe.delivered,
          pending: probe.pending.size,
          oldestPendingMs: age(oldestPending),
          sinceViewerFrameMs: age(probe.lastViewerFrameAt),
          sinceRestMs: age(probe.lastRestAt),
          callbackErrors: probe.callbackErrors.slice(-5),
        }
      : null,
    view: probe && probe.view ? { matrix: probe.view, ageMs: age(probe.viewAt) } : null,
  };
}

// ─── Reading the state when the run aborts ───

function withTimeout(promise, ms, what) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} did not answer within ${ms} ms`)), ms);
      if (timer.unref) timer.unref();
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * Camera position and viewing direction from a column-major view matrix; null if it is not a usable matrix.
 * @param {any} matrix
 * @returns {{ position: number[], looking: number[] } | null}
 */
function cameraFromView(matrix) {
  if (!Array.isArray(matrix) || matrix.length < 16 || matrix.some((v) => typeof v !== 'number' || !Number.isFinite(v))) return null;
  const m = matrix;
  // view = [R | t]: the camera sits at -Rᵀt and looks along -Z of its own frame, i.e. -(third row of R).
  const position = [0, 1, 2].map((i) => -(m[i * 4] * m[12] + m[i * 4 + 1] * m[13] + m[i * 4 + 2] * m[14]));
  const looking = [0, 1, 2].map((i) => -m[i * 4 + 2]);
  const round = (v) => Math.round(v * 1e4) / 1e4 || 0;
  return { position: position.map(round), looking: looking.map(round) };
}

/**
 * The tracked page's state, or why it could not be read. Never throws and never waits longer than `timeoutMs`.
 * @param {any} page
 * @param {{ timeoutMs?: number }} [options]
 * @returns {Promise<any>}
 */
async function snapshotPage(page, { timeoutMs = SNAPSHOT_TIMEOUT_MS } = {}) {
  if (!page) return { unavailable: 'no page was open' };
  try {
    if (typeof page.isClosed === 'function' && page.isClosed()) return { unavailable: 'the page was already closed' };
    const state = await withTimeout(page.evaluate(readPageState), timeoutMs, 'the page');
    if (!state || typeof state !== 'object') return { unavailable: 'the page returned no state' };
    const camera = state.view ? cameraFromView(state.view.matrix) : null;
    return {
      ...state,
      camera: camera ? { ...camera, changedMsAgo: state.view.ageMs } : null,
      view: undefined,
    };
  } catch (error) {
    return { unavailable: redact(error) };
  }
}

// ─── Classification ───

const ENVIRONMENT_ERRORS =
  /Target (?:page, context or browser )?(?:has been )?closed|browser has (?:been closed|disconnected)|Browser closed|net::ERR_|ECONNREFUSED|ECONNRESET|crash/i;

/**
 * What the evidence points at. Returns { category, findings }: category is "application", "harness", "environment" or
 * "undetermined", and each finding names its own category and evidence. The most direct evidence about why the run
 * aborted decides (rank 0 is strongest); scripts injected by the browser host are listed as context only, since they
 * are present in passing runs too. Missing fields are ignored.
 * @param {any} report
 * @returns {{ category: string, findings: { category: string, evidence: string }[] }}
 */
function classify(report) {
  const findings = [];
  const add = (rank, category, evidence) => findings.push({ rank, category, evidence });
  const r = report || {};
  const page = r.page || {};
  const frames = page.frames || null;
  const step = r.step || {};
  const reason = r.reason || {};
  const detail = reason.detail || {};
  const pageErrors = r.pageErrors || [];
  const consoleErrors = r.consoleErrors || [];
  const browserEvents = r.browserEvents || [];
  const foreign = r.foreignScripts || [];
  const callbackErrors = (frames && frames.callbackErrors) || [];
  // Other scripts (the browser host's, the test driver's) keep frames pending all the time; only a stuck one matters.
  const starved = !!frames && frames.pending > 0 && typeof frames.oldestPendingMs === 'number' && frames.oldestPendingMs >= STARVED_FRAME_MS;

  if (isVerifierFault(reason)) add(0, 'harness', 'the verifier itself threw (a script error, not a page or browser error)');
  if (ENVIRONMENT_ERRORS.test(reason.message || '')) add(1, 'environment', 'the site could not be reached, or the browser closed or crashed');
  for (const event of browserEvents) add(1, 'environment', `browser ${event.kind}${event.detail ? `: ${event.detail}` : ''}`);
  if (pageErrors.length) add(2, 'application', `${pageErrors.length} uncaught exception(s) in the page`);
  if (callbackErrors.length) add(2, 'application', `${callbackErrors.length} exception(s) thrown inside animation-frame callbacks`);
  if (starved) {
    add(2, 'environment', `a frame requested ${frames.oldestPendingMs} ms ago was never delivered by the browser`);
  }
  if (detail.kind === 'rest-timeout' && frames) {
    const running = typeof step.runningMs === 'number' ? step.runningMs : null;
    const rendered = typeof frames.sinceViewerFrameMs === 'number' && (running === null || frames.sinceViewerFrameMs <= running);
    const camera = page.stage ? page.stage.camera : null;
    if (!rendered && !starved) {
      const focus = page.focus ? (page.focus.viewerCanvas ? 'the 3D view' : `a <${page.focus.tag}> element`) : 'unknown';
      add(
        3,
        'harness',
        `the viewer did not render at all after the action (keyboard focus: ${focus}): the input probably never reached it, ` +
          'or something outside the test moved focus (for example a click in a visible browser window)'
      );
    } else if (rendered && !starved && camera === 'rest' && !callbackErrors.length) {
      add(3, 'application', 'the viewer rendered after the action, then stopped without reporting rest, with no frame stuck and no error');
    } else if (rendered && camera === 'moving' && frames.sinceViewerFrameMs < STARVED_FRAME_MS) {
      add(3, 'application', 'the viewer was still rendering a moving view when the wait ended');
    }
  }
  if (consoleErrors.length) add(4, 'application', `${consoleErrors.length} console error(s) or failed request(s) from the site`);
  if (foreign.length) add(99, 'environment', `${foreign.length} script(s) injected into the page by the browser host (context, not on its own a cause)`);

  const decisive = findings.filter((f) => f.rank < 99);
  const best = decisive.length ? Math.min(...decisive.map((f) => f.rank)) : null;
  const order = ['application', 'environment', 'harness'];
  const category = best === null ? 'undetermined' : order.find((c) => decisive.some((f) => f.rank === best && f.category === c));
  return { category, findings: findings.sort((x, y) => x.rank - y.rank).map(({ category: c, evidence }) => ({ category: c, evidence })) };
}

function isVerifierFault(reason) {
  const name = reason && reason.name;
  if (!/^(TypeError|ReferenceError|SyntaxError|RangeError)$/.test(name || '')) return false;
  const top = (reason.stack || [])[0] || '';
  return /verify_heart_explorer|heart_explorer_diagnostics/.test(top);
}

// ─── Building and printing the report ───

/**
 * Everything known when the run aborted. Never throws; any part that cannot be read says why.
 * @param {any} error
 * @param {any} recorder
 * @param {{ snapshot?: (page: any, options: { timeoutMs: number }) => Promise<any>, timeoutMs?: number }} [options]
 * @returns {Promise<any>}
 */
async function buildAbortReport(error, recorder, { snapshot = snapshotPage, timeoutMs = SNAPSHOT_TIMEOUT_MS } = {}) {
  const state = (recorder && recorder.state) || {};
  const elapsed = recorder && typeof recorder.elapsed === 'function' ? recorder.elapsed() : null;
  /** @type {any} */
  const report = {
    reason: describeError(error),
    runMs: elapsed,
    section: state.section || null,
    step: state.current
      ? { name: state.current.name, section: state.current.section, startedAtMs: state.current.startedAt, runningMs: elapsed === null ? null : elapsed - state.current.startedAt }
      : null,
    lastCompleted: state.lastCompleted || null,
    completedSteps: state.completedSteps || 0,
    pageLabel: state.pageLabel || null,
    consoleErrors: (state.consoleErrors || []).slice(),
    pageErrors: (state.pageErrors || []).slice(),
    browserEvents: (state.browserEvents || []).slice(),
    foreignScripts: (state.foreignScripts || []).slice(),
    page: null,
  };
  if (!report.foreignScripts.length && typeof state.foreignSource === 'function') {
    try {
      const urls = await withTimeout(Promise.resolve(state.foreignSource()), timeoutMs, 'the script watcher');
      report.foreignScripts = foreignList(urls);
    } catch (e) {
      report.foreignScriptsUnavailable = redact(e);
    }
  }
  try {
    report.page = await snapshot(state.page, { timeoutMs });
  } catch (e) {
    report.page = { unavailable: redact(e) };
  }
  try {
    report.classification = classify(report);
  } catch (e) {
    report.classification = { category: 'undetermined', findings: [{ category: 'harness', evidence: `classification failed: ${redact(e)}` }] };
  }
  return report;
}

const CATEGORY_TITLES = {
  application: 'application failure',
  harness: 'test-harness failure',
  environment: 'environmental interference',
  undetermined: 'undetermined (no direct evidence for any cause)',
};

const ms = (value) => (typeof value === 'number' ? `${(value / 1000).toFixed(1)} s` : 'unknown');
const vec = (v) => (Array.isArray(v) ? `(${v.map((x) => x.toFixed(4)).join(', ')})` : 'unknown');

/**
 * The report as readable text. Never throws.
 * @param {any} report
 * @returns {string}
 */
function formatReport(report) {
  const r = report || {};
  const lines = ['', '════ VERIFICATION ABORTED ════'];
  const reason = r.reason || {};
  lines.push(`Reason: ${reason.name || 'Error'}: ${reason.message || 'unknown'}`);
  const detail = reason.detail;
  if (detail && detail.kind === 'rest-timeout') {
    lines.push(
      `  waited ${ms(detail.waitedMs)} (limit ${ms(detail.timeoutMs)}) for the view to come to rest after "${redact(detail.step, 160)}"; rest sequence before the action: ${detail.restSeqBefore}`
    );
  }
  const classification = r.classification || { category: 'undetermined', findings: [] };
  lines.push(`Classification: ${CATEGORY_TITLES[classification.category] || classification.category}`);
  for (const f of classification.findings || []) lines.push(`  - [${f.category}] ${f.evidence}`);

  lines.push('Steps:');
  lines.push(`  section: ${r.section || 'unknown'}; run time ${ms(r.runMs)}; ${r.completedSteps || 0} steps completed`);
  const last = r.lastCompleted;
  lines.push(last ? `  last completed: "${last.name}" (finished at ${ms(last.finishedAt)}, took ${last.durationMs} ms)` : '  last completed: none');
  const step = r.step;
  lines.push(step ? `  in progress: "${step.name}" (started at ${ms(step.startedAtMs)}, running ${ms(step.runningMs)})` : '  in progress: none');

  const page = r.page || {};
  lines.push(`Page${r.pageLabel ? ` (${r.pageLabel})` : ''}:`);
  if (page.unavailable) lines.push(`  state unavailable: ${page.unavailable}`);
  else {
    const stage = page.stage;
    const label = page.label;
    lines.push(
      `  viewer ${page.viewerState || 'absent'}; data-camera ${stage ? stage.camera : 'n/a'}; rest sequence ${stage ? stage.restSeq : 'n/a'}; ` +
        `selected ${stage ? stage.selectedId || 'none' : 'n/a'}; label ${label ? (label.hidden ? 'hidden' : `${label.anchorState || '?'}${label.settled ? ', settled' : ', not settled'}`) : 'n/a'}`
    );
    lines.push(
      `  page ${page.path || '?'}; visibility ${page.visibility || '?'}; window focused ${page.hasFocus === undefined ? '?' : page.hasFocus}; ` +
        `keyboard focus ${page.focus ? (page.focus.viewerCanvas ? '3D view' : `<${page.focus.tag}>`) : 'none'}`
    );
    const f = page.frames;
    if (f) {
      lines.push(
        `  frame loop: ${f.requested} frames requested, ${f.delivered} delivered, ${f.pending} pending` +
          `${f.oldestPendingMs !== null ? ` (oldest ${f.oldestPendingMs} ms)` : ''}; last viewer frame ${f.sinceViewerFrameMs === null ? 'never' : `${f.sinceViewerFrameMs} ms ago`}; ` +
          `last rest ${f.sinceRestMs === null ? 'never' : `${f.sinceRestMs} ms ago`}`
      );
      const errs = f.callbackErrors || [];
      lines.push(`  frame-callback exceptions: ${errs.length ? errs.map((e) => redact(e.message, 200)).join(' | ') : 'none'}`);
    } else lines.push('  frame loop: not instrumented on this page');
    const camera = page.camera;
    lines.push(
      camera
        ? `  camera: position ${vec(camera.position)}, looking ${vec(camera.looking)} (scene units); view last changed ${camera.changedMsAgo} ms ago; orbit target not exposed by the viewer`
        : '  camera: no view matrix recorded on this page'
    );
  }

  const list = (title, entries, render) => {
    lines.push(`${title} (${entries.length}):`);
    for (const e of entries) lines.push(`  ${render(e)}`);
  };
  list('Console errors', r.consoleErrors || [], (e) => `[${ms(e.at)}] ${e.label}: ${e.text}`);
  list('Page errors', r.pageErrors || [], (e) => `[${ms(e.at)}] ${e.label}: ${e.name}: ${e.message}${e.stack && e.stack[0] ? ` (${e.stack[0]})` : ''}`);
  list('Browser events', r.browserEvents || [], (e) => `[${ms(e.at)}] ${e.label}: ${e.kind}${e.detail ? ` ${e.detail}` : ''}`);
  list('Scripts injected by the browser host, not from the site', r.foreignScripts || [], (u) => u);
  if (r.foreignScriptsUnavailable) lines.push(`  (list unavailable: ${r.foreignScriptsUnavailable})`);
  lines.push('Original error stack:');
  for (const line of reason.stack || []) lines.push(`  ${line}`);
  lines.push('══════════════════════════════');
  return lines.join('\n');
}

/**
 * Prints the abort report (and writes it as JSON when `jsonPath` is given). If building or printing the report fails,
 * falls back to the original error and the raw collected errors, so nothing collected is lost. Never throws.
 * @param {any} error
 * @param {any} recorder
 * @param {{ log?: (line: string) => void, writeJson?: ((file: string, text: string) => unknown) | null, jsonPath?: string | null,
 *   snapshot?: (page: any, options: { timeoutMs: number }) => Promise<any>, timeoutMs?: number }} [options]
 * @returns {Promise<any>}
 */
async function reportAbort(error, recorder, { log = console.error, writeJson = null, jsonPath = null, ...options } = {}) {
  /** @type {any} */
  let report = null;
  try {
    report = await buildAbortReport(error, recorder, options);
    log(formatReport(report));
    if (jsonPath && writeJson) {
      try {
        writeJson(jsonPath, JSON.stringify(report, null, 1));
        log(`Diagnostics written to ${jsonPath}`);
      } catch (e) {
        log(`Diagnostics could not be written to ${jsonPath}: ${redact(e)}`);
      }
    }
    return report;
  } catch (secondary) {
    try {
      const state = (recorder && recorder.state) || {};
      const original = describeError(error);
      log(`\nVERIFICATION ABORTED: ${original.name}: ${original.message}`);
      for (const line of original.stack) log(`  ${line}`);
      log(`(the diagnostic report itself failed: ${redact(secondary)})`);
      log(`Console errors: ${safeJson(state.consoleErrors || [])}`);
      log(`Page errors: ${safeJson(state.pageErrors || [])}`);
      log(`Browser events: ${safeJson(state.browserEvents || [])}`);
      log(`Last completed step: ${safeJson(state.lastCompleted || null)}; in progress: ${safeJson(state.current || null)}`);
    } catch {
      // Nothing more can be printed safely.
    }
    return report;
  }
}

module.exports = {
  STARVED_FRAME_MS,
  redact,
  describeError,
  createRecorder,
  installFrameProbe,
  readPageState,
  cameraFromView,
  snapshotPage,
  classify,
  buildAbortReport,
  formatReport,
  reportAbort,
};

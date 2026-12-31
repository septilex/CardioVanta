// Short checks in a real browser, on a production build. No test library: it speaks the DevTools protocol directly.
//
//   API_PROXY_TARGET=http://127.0.0.1:8000 npm run build     (the API must run at that address)
//   npx next start -p 3300
//   node scripts/browser-journeys.mjs http://127.0.0.1:3300 [name of one journey]
//
// BROWSER is the path of Brave, Chrome or Chromium; without it the usual places are tried. A journey also fails when the
// page logs an error, breaks the content policy, asks this site for something that is not there, or is wider than the screen.
// IGNORE is a pattern for messages that are not the site's own, such as those of an ad blocker that adds scripts to every page.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [base = "http://127.0.0.1:3300", only] = process.argv.slice(2);
const PHONE = { width: 390, height: 844, deviceScaleFactor: 1, mobile: true };
const DESK = { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false };
const program = [
  process.env.BROWSER,
  `${process.env.LOCALAPPDATA}/BraveSoftware/Brave-Browser/Application/brave.exe`,
  "/usr/bin/brave-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find((p) => p && existsSync(p));
if (!program) throw new Error("No browser found. Set BROWSER to the path of Brave, Chrome or Chromium.");

const profile = mkdtempSync(join(tmpdir(), "cv-journeys-"));
const browser = spawn(program, [
  "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check",
  "--enable-unsafe-swiftshader", "--disable-dev-shm-usage", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
  ...(process.env.CI ? ["--no-sandbox"] : []), "about:blank",
]);
const address = await new Promise((resolve, reject) => {
  let said = "";
  browser.stderr.on("data", (d) => { said += d; const m = /listening on (ws:\S+)/.exec(said); if (m) resolve(m[1]); });
  browser.on("exit", () => reject(new Error(`The browser did not start: ${said.slice(-400)}`)));
  setTimeout(() => reject(new Error("The browser did not start in 30 seconds.")), 30000).unref();
});

const socket = new WebSocket(address);
await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
let count = 0;
const waiting = new Map();
const listeners = new Map();
socket.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const { resolve, reject } = waiting.get(m.id); waiting.delete(m.id); if (m.error) reject(new Error(m.error.message)); else resolve(m.result); }
  else listeners.get(m.sessionId)?.(m.method, m.params);
};
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => { waiting.set(++count, { resolve, reject }); socket.send(JSON.stringify({ id: count, method, params, sessionId })); });

/** A fresh page. `problems` collects everything that must not happen on it. */
async function open(path, screen) {
  const { browserContextId } = await send("Target.createBrowserContext");
  const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const problems = [];
  const add = (text) => { if (!process.env.IGNORE || !new RegExp(process.env.IGNORE, "i").test(text)) problems.push(text); };
  listeners.set(sessionId, (method, p) => {
    if (method === "Runtime.exceptionThrown") add(`error: ${(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).slice(0, 300)}`);
    if (method === "Runtime.consoleAPICalled" && p.type === "error") add(`console: ${p.args.map((a) => a.value ?? a.description).join(" ").slice(0, 300)}`);
    if (method === "Log.entryAdded" && p.entry.level === "error" && p.entry.source !== "network") add(`${p.entry.source}: ${p.entry.text.slice(0, 300)}`);
    if (method === "Network.responseReceived" && p.response.status >= 400 && p.response.url.startsWith(base)) add(`${p.response.status}: ${p.response.url}`);
  });
  const call = (method, params) => send(method, params, sessionId);
  await Promise.all([call("Page.enable"), call("Runtime.enable"), call("Log.enable"), call("Network.enable")]);
  await call("Emulation.setDeviceMetricsOverride", screen);
  await call("Page.navigate", { url: base + path });
  const read = async (code) => {
    const r = await call("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(`${r.exceptionDetails.exception?.description ?? "failed"} in ${code.slice(0, 100)}`);
    return r.result.value;
  };
  const until = async (what, code, seconds = 20) => {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 150))) {
      const got = await read(code).catch(() => null);
      if (got) return got;
    }
    throw new Error(`Waited ${seconds} s for: ${what}. Seen: ${problems.join(" | ") || "no errors"}`);
  };
  // A button does nothing until React has taken over the page, so wait for that.
  const alive = `((e) => Object.keys(e).some((k) => k.startsWith("__reactProps")))`;
  return {
    problems, read, until,
    /** Presses the first visible button or link whose words match. */
    press: (words, inside = "body") => until(`a button "${words}"`, `(() => { const b = [...document.querySelectorAll(${JSON.stringify(`${inside} button, ${inside} a`)})].find((e) => e.checkVisibility() && !e.disabled && ${alive}(e) && new RegExp(${JSON.stringify(words)}, "i").test(e.getAttribute("aria-label") || e.textContent)); if (b) b.click(); return !!b; })()`),
    async type(selector, text) {
      await until(selector, `(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e || e.disabled || !${alive}(e)) return false; e.focus(); return document.activeElement === e; })()`);
      await call("Input.insertText", { text });
      for (const type of ["keyDown", "keyUp"]) await call("Input.dispatchKeyEvent", { type, key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: type === "keyDown" ? "\r" : undefined });
    },
    close: () => send("Target.disposeBrowserContext", { browserContextId }),
  };
}
const must = (ok, what) => { if (!ok) throw new Error(what); };

const JOURNEYS = {
  /** The example patient gives a percentage from the real prediction service. */
  async assessment(p = "/assessment") {
    const page = await open(p, PHONE);
    await page.press("sample|example|demo", ".st-discover");
    const shown = await page.until("a result", `document.querySelector(".st-res-number")?.textContent`);
    must(+shown > 0 && +shown < 100, `The result is not a percentage: ${shown}`);
    must(await page.read(`document.querySelectorAll('.st-results [role="tab"]').length >= 2`), "The reasons are missing.");
    return [page, `${shown}%`];
  },
  /** The 3D heart loads, and a part found by name is explained. */
  async explorer() {
    const page = await open("/explorer", DESK);
    await page.until("the 3D heart", `document.querySelector('[data-viewer-state="ready"]') && 1`, 60);
    await page.press("Find|Search", ".fx-bar").catch(() => page.press("part", ".fx-bar"));
    await page.type('[data-testid="fx-search"]', "moderator band");
    await page.until("the part", `document.querySelector(".fx").dataset.selectedId === "moderator-band"`);
    const text = await page.read(`document.querySelector(".fx-says").innerText`);
    must(/bridge of muscle/i.test(text), `No explanation: ${text}`);
    return [page, "moderator band explained"];
  },
  /** Someone who describes an emergency is told to call for help, before anything else. */
  async maya() {
    const page = await open("/chat", PHONE);
    await page.type(".tk input", "my chest feels crushed and my left arm went numb");
    const text = await page.until("the emergency message", `document.querySelector('.tk-poster[data-urgent="true"]')?.innerText`);
    must(/emergency number|ambulance/i.test(text), `No call for help: ${text}`);
    return [page, "told to call for help"];
  },
  /** A prepared case: the first estimate, then the ECG that is read inside the browser. */
  async case() {
    const page = await open("/case", DESK);
    await page.press(".", ".cs-panel li");
    const shown = await page.until("the first estimate", `document.querySelector(".cs-answer strong")?.textContent`);
    must(/^\d+%$/.test(shown), `Not a percentage: ${shown}`);
    await page.press("See an ECG", ".cs-panel");
    await page.press(".", ".cs-panel[data-step=ecg] li");
    const text = await page.until("the ECG reading", `/beats a minute|per minute|bpm/i.test(document.querySelector(".cs-panel").innerText) && document.querySelector(".cs-panel").innerText`);
    must(!/could not/i.test(text), `The ECG was not read: ${text}`);
    return [page, `${shown}, ECG read`];
  },
  /** The camera starts, so the browser rules allow it. (The test camera has no face, so there is no pulse.) */
  async pulse() {
    const page = await open("/pulse", PHONE);
    await page.press("start|begin|camera", "main");
    await page.until("the camera picture", `(document.querySelector("video")?.videoWidth ?? 0) > 0`);
    return [page, "camera allowed"];
  },
  /** Every public page opens on a phone, has one heading and fits the screen. */
  async pages() {
    const seen = [];
    for (const path of ["/", "/assessment", "/case", "/explorer", "/chat", "/pulse", "/knowledge", "/research", "/about"]) {
      const page = await open(path, PHONE);
      await page.until(`a heading on ${path}`, `document.querySelectorAll("h1").length === 1`);
      const wide = await page.read(`document.documentElement.scrollWidth - innerWidth`);
      must(wide <= 1, `${path} is ${wide} px wider than a phone.`);
      must(!page.problems.length, `${path}: ${page.problems.join(" | ")}`);
      await page.close();
      seen.push(path);
    }
    return [null, `${seen.length} pages`];
  },
};

let failed = 0;
for (const [name, journey] of Object.entries(JOURNEYS)) {
  if (only && only !== name) continue;
  const start = Date.now();
  try {
    const [page, found] = await journey();
    must(!page?.problems.length, page?.problems.join(" | "));
    await page?.close();
    console.log(`ok    ${name}: ${found} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
  } catch (e) {
    failed++;
    console.error(`FAIL  ${name}: ${e.message}`);
  }
}
socket.close();
browser.removeAllListeners("exit");
await new Promise((done) => { browser.on("exit", done); browser.kill(); });
try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* the system clears its temporary folder itself */ }
process.exit(failed ? 1 : 0);

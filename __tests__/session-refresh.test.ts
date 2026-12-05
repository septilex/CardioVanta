/**
 * CV-07: workspace session recovery. Exercises the real src/lib/workspace.ts (fresh module per test) with a
 * scripted fetch, an in-memory BroadcastChannel and a Web Locks stand-in.
 */
import { ReadableStream as NodeReadableStream } from "node:stream/web";

type Workspace = typeof import("../src/lib/workspace");

type Reply = { status: number; body?: unknown };
type Call = { path: string; method: string; auth: string | null; body: unknown };

let calls: Call[];
let script: (call: Call) => Reply | Promise<Reply>;
let ws: Workspace;

// --- browser stand-ins ---------------------------------------------------------------------------------------
class FakeChannel {
  static instances: FakeChannel[] = [];
  private listeners: ((event: { data: unknown }) => void)[] = [];
  constructor(public name: string) { FakeChannel.instances.push(this); }
  addEventListener(_type: string, listener: (event: { data: unknown }) => void) { this.listeners.push(listener); }
  postMessage(data: unknown) {
    // Like BroadcastChannel: delivered to the OTHER instances with the same name, never to the sender.
    for (const other of FakeChannel.instances) if (other !== this && other.name === this.name) other.listeners.forEach(l => l({ data }));
  }
}

let lockQueue: Promise<unknown> = Promise.resolve();
const lockRequests: string[] = [];
const locks = {
  request(name: string, task: () => Promise<unknown>) {
    lockRequests.push(name);
    const run = lockQueue.then(task);
    lockQueue = run.catch(() => undefined);
    return run;
  },
};

function respond({ status, body }: Reply): Response {
  return {
    status, ok: status >= 200 && status < 300,
    headers: new Headers(status === 429 ? { "Retry-After": "7" } : {}),
    json: async () => body,
  } as unknown as Response;
}

beforeEach(() => {
  jest.resetModules();
  calls = [];
  lockRequests.length = 0;
  FakeChannel.instances = [];
  Object.defineProperty(globalThis, "BroadcastChannel", { configurable: true, value: FakeChannel });
  Object.defineProperty(navigator, "locks", { configurable: true, value: locks });
  global.fetch = jest.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const call: Call = {
      path: String(url).replace(/^.*\/api\/v1/, ""), method: init?.method ?? "GET",
      auth: new Headers(init?.headers).get("Authorization"), body: init?.body,
    };
    calls.push(call);
    return respond(await script(call));
  }) as unknown as typeof fetch;
  ws = jest.requireActual<Workspace>("../src/lib/workspace");
});

const of = (path: string) => calls.filter(c => c.path === path);
const REFRESHED = { status: 200, body: { access_token: "T2", user: { id: "u", email: "r@example.test", roles: ["researcher"] } } };

// --- refresh and retry ---------------------------------------------------------------------------------------

test("an expired access token is refreshed and the request is retried once with the same body", async () => {
  ws.setAccess("T1");
  script = ({ path, auth }) => path === "/auth/refresh" ? REFRESHED
    : auth === "Bearer T2" ? { status: 201, body: { id: "b1" } } : { status: 401, body: { detail: "Invalid or expired session." } };
  const body = JSON.stringify({ amount: 500 });
  await expect(ws.workspaceRequest("/research/imports", { method: "POST", body })).resolves.toEqual({ id: "b1" });
  expect(of("/research/imports").map(c => [c.auth, c.body])).toEqual([["Bearer T1", body], ["Bearer T2", body]]);
  expect(of("/auth/refresh")).toHaveLength(1);
  expect(lockRequests).toEqual(["cardiovanta-session-refresh"]); // the refresh ran under the cross-tab lock
  expect(ws.getAccess()).toBe("T2");
});

test("FormData bodies are replayed on the retry", async () => {
  ws.setAccess("T1");
  script = ({ path, auth }) => path === "/auth/refresh" ? REFRESHED : auth === "Bearer T2" ? { status: 200, body: {} } : { status: 401 };
  const form = new FormData(); form.append("file", new Blob(["a,b\n"]), "m.csv");
  await ws.workspaceRequest("/research/imports/b/file", { method: "POST", body: form });
  expect(of("/research/imports/b/file").map(c => c.body)).toEqual([form, form]);
});

test("a second 401 after the retry ends the session: one refresh, at most two attempts, no loop", async () => {
  ws.setAccess("T1");
  const events: string[] = [];
  ws.onSessionChange(e => events.push(e));
  script = ({ path }) => path === "/auth/refresh" ? REFRESHED : { status: 401 };
  await expect(ws.workspaceRequest("/admin/users")).rejects.toThrow(ws.SESSION_EXPIRED);
  expect(of("/admin/users")).toHaveLength(2);
  expect(of("/auth/refresh")).toHaveLength(1);
  expect(events).toEqual(["expired"]);
  expect(ws.getAccess()).toBe("");
});

test("simultaneous 401s share a single refresh and all retry with the new token", async () => {
  ws.setAccess("T1");
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  script = async ({ path, auth }) => {
    if (path === "/auth/refresh") { await gate; return REFRESHED; }
    return auth === "Bearer T2" ? { status: 200, body: { ok: path } } : { status: 401 };
  };
  const pending = ["/auth/me", "/admin/users", "/research/feedback?section=why"].map(p => ws.workspaceRequest(p));
  await new Promise(r => setTimeout(r, 0));
  release();
  await expect(Promise.all(pending)).resolves.toHaveLength(3);
  expect(of("/auth/refresh")).toHaveLength(1);
  expect(calls.filter(c => c.path !== "/auth/refresh").map(c => c.auth).sort())
    .toEqual(["Bearer T1", "Bearer T1", "Bearer T1", "Bearer T2", "Bearer T2", "Bearer T2"]);
});

test("a request whose token was replaced while in flight retries without another refresh", async () => {
  ws.setAccess("T1");
  script = async ({ auth }) => {
    if (auth === "Bearer T1") { ws.setAccess("T3"); return { status: 401 }; } // another request refreshed meanwhile
    return { status: 200, body: { done: true } };
  };
  await expect(ws.workspaceRequest("/auth/me")).resolves.toEqual({ done: true });
  expect(of("/auth/refresh")).toHaveLength(0);
  expect(of("/auth/me").map(c => c.auth)).toEqual(["Bearer T1", "Bearer T3"]);
});

test.each(["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"])(
  "%s is never refreshed or retried (no recursive refresh)", async (path) => {
    ws.setAccess("T1");
    script = () => ({ status: 401, body: { detail: "Email or password is incorrect." } });
    await expect(ws.workspaceRequest(path, { method: "POST", body: "{}" })).rejects.toThrow();
    expect(calls.map(c => c.path)).toEqual([path]);
  });

test("a non-replayable stream body is not retried", async () => {
  ws.setAccess("T1");
  if (typeof ReadableStream === "undefined") Object.defineProperty(globalThis, "ReadableStream", { configurable: true, value: NodeReadableStream });
  script = () => ({ status: 401, body: { detail: "Invalid or expired session." } });
  await expect(ws.workspaceRequest("/research/imports", { method: "POST", body: new ReadableStream() })).rejects.toThrow("Invalid or expired session.");
  expect(calls).toHaveLength(1);
});

// --- expired, revoked and failed refresh ---------------------------------------------------------------------

test("a revoked or expired refresh cookie ends the session in this tab and every other tab", async () => {
  ws.setAccess("T1");
  const otherTab = new FakeChannel("cardiovanta-session");
  const received: unknown[] = [];
  otherTab.addEventListener("message", e => received.push(e.data));
  const events: string[] = [];
  ws.onSessionChange(e => events.push(e));
  script = ({ path }) => path === "/auth/refresh" ? { status: 401, body: { detail: "Session reuse detected. Sign in again." } } : { status: 401 };
  await expect(ws.workspaceRequest("/auth/me")).rejects.toThrow(ws.SESSION_EXPIRED);
  expect(events).toEqual(["expired"]);
  expect(received).toEqual(["expired"]); // only an event name crosses tabs, never a token
  expect(of("/auth/me")).toHaveLength(1); // nothing to retry with
});

test("someone never signed in gets the server's reason, not 'session expired'", async () => {
  script = ({ path }) => path === "/auth/refresh" ? { status: 401 } : { status: 401, body: { detail: "Sign in to continue." } };
  await expect(ws.workspaceRequest("/auth/me")).rejects.toThrow("Sign in to continue.");
});

test("a network failure during refresh does not sign other tabs out", async () => {
  ws.setAccess("T1");
  const otherTab = new FakeChannel("cardiovanta-session");
  const received: unknown[] = [];
  otherTab.addEventListener("message", e => received.push(e.data));
  const events: string[] = [];
  ws.onSessionChange(e => events.push(e));
  script = ({ path }) => { if (path === "/auth/refresh") throw new TypeError("Failed to fetch"); return { status: 401 }; };
  await expect(ws.workspaceRequest("/auth/me")).rejects.toThrow(ws.CONNECTION_FAILED);
  expect(received).toEqual([]);
  expect(events).toEqual([]);
  expect(ws.getAccess()).toBe("T1"); // kept, so the person can simply try again
});

test("a server error from refresh keeps the session", async () => {
  ws.setAccess("T1");
  script = ({ path }) => path === "/auth/refresh" ? { status: 503 } : { status: 401 };
  await expect(ws.workspaceRequest("/auth/me")).rejects.toThrow(ws.CONNECTION_FAILED);
  expect(ws.getAccess()).toBe("T1");
});

// --- multiple tabs -------------------------------------------------------------------------------------------

test("a sign out in another tab clears this tab's session and UI", async () => {
  ws.setAccess("T1");
  const events: string[] = [];
  ws.onSessionChange(e => events.push(e));
  new FakeChannel("cardiovanta-session").postMessage("signed-out");
  expect(ws.getAccess()).toBe("");
  expect(events).toEqual(["signed-out"]);
});

test("refreshes from two tabs are serialised, so the second presents the already-rotated cookie", async () => {
  // Two module instances stand for two tabs sharing one cookie jar and one lock manager.
  let cookie = "R1";
  const presented: string[] = [];
  script = async ({ path }) => {
    if (path !== "/auth/refresh") return { status: 200, body: {} };
    presented.push(cookie);
    await new Promise(r => setTimeout(r, 5)); // the server takes a moment to rotate
    const used = cookie; cookie = used === "R1" ? "R2" : "R3";
    return { ...REFRESHED, body: { ...(REFRESHED.body as object), access_token: `A-${used}` } };
  };
  const tabA = ws;
  jest.isolateModules(() => { ws = jest.requireActual<Workspace>("../src/lib/workspace"); });
  const tabB = ws;
  await Promise.all([tabA.refreshAccount(), tabB.refreshAccount()]);
  expect(presented).toEqual(["R1", "R2"]); // never the same cookie twice, so no replay-triggered revocation
  expect(lockRequests).toHaveLength(2);
});

test("tokens never touch web storage", async () => {
  const setItem = jest.spyOn(Storage.prototype, "setItem");
  ws.setAccess("T1");
  script = ({ path, auth }) => path === "/auth/refresh" ? REFRESHED : auth === "Bearer T2" ? { status: 200, body: {} } : { status: 401 };
  await ws.workspaceRequest("/auth/me");
  expect(setItem).not.toHaveBeenCalled();
  setItem.mockRestore();
});

test("other errors keep their message and the 429 retry hint", async () => {
  ws.setAccess("T1");
  script = () => ({ status: 429, body: { detail: "Too many requests." } });
  await expect(ws.workspaceRequest("/research/imports", { method: "POST" })).rejects.toThrow("Too many requests. Retry in 7 seconds.");
  expect(calls).toHaveLength(1);
});

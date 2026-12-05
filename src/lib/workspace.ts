/**
 * Workspace API client and session handling (CV-07).
 *
 * Access tokens live only in memory (never localStorage); the refresh credential is an HttpOnly cookie the
 * backend rotates on every use. Access tokens expire after about ten minutes, so:
 *
 * - a request answered with 401 is retried ONCE after the session is refreshed;
 * - concurrent 401s in one tab share a single refresh (single flight), and a request whose token was already
 *   replaced while it was in flight simply retries with the new token;
 * - refreshes are serialised across tabs with the Web Locks API. The backend treats a reused refresh cookie as a
 *   replay and revokes every session, so two tabs must never present the same cookie at once. The second tab
 *   waits, then uses the cookie the first tab's rotation already set;
 * - when the session ends (sign out, revoked or expired refresh), every tab is told through a BroadcastChannel,
 *   which carries event names only, never tokens;
 * - auth endpoints are never retried (no recursive refresh), and request bodies that cannot be replayed
 *   (streams) are not retried.
 */
export type Account = { id: string; email: string; roles: string[] };
export type ImportState = { id: string; status: "ready" | "validating" | "importing" | "completed" | "failed"; row_count: number; notice?: string };
/** Why a session ended: it could not be refreshed (or was revoked), or someone signed out. */
export type SessionEvent = "expired" | "signed-out";

export const workspaceBase = process.env.NEXT_PUBLIC_API_BASE_URL || "";
export const SESSION_EXPIRED = "Your session expired. Sign in again.";
export const CONNECTION_FAILED = "The server could not be reached. Check your connection and try again.";
const LOCK_NAME = "cardiovanta-session-refresh";
const CHANNEL_NAME = "cardiovanta-session";
/** Paths whose 401 means "these credentials are wrong", not "the access token expired": never refreshed or retried. */
const NO_REFRESH = /^\/auth\/(refresh|login|register|logout|status)(\/|$|\?)/;

let access = "";
let refreshing: Promise<Account | null> | null = null;
const listeners = new Set<(event: SessionEvent) => void>();
let channel: BroadcastChannel | null | undefined;

export function setAccess(value: string) { access = value; }
export function getAccess() { return access; }

function sessionChannel(): BroadcastChannel | null {
  if (channel === undefined) {
    channel = typeof BroadcastChannel === "function" ? new BroadcastChannel(CHANNEL_NAME) : null;
    channel?.addEventListener("message", (message: MessageEvent) => {
      if (message.data === "expired" || message.data === "signed-out") { access = ""; notify(message.data); }
    });
  }
  return channel;
}

function notify(event: SessionEvent) {
  for (const listener of [...listeners]) listener(event);
}

/** Subscribe to session changes in this tab and others (for UI state). Returns the unsubscribe function. */
export function onSessionChange(listener: (event: SessionEvent) => void): () => void {
  sessionChannel();
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Forget the session here and in every other tab (after sign out, or when it can no longer be refreshed). */
export function endSession(reason: SessionEvent = "expired") {
  access = "";
  notify(reason);
  sessionChannel()?.postMessage(reason);
}

function replayable(body: RequestInit["body"]): boolean {
  return !(typeof ReadableStream !== "undefined" && body instanceof ReadableStream);
}

async function send(path: string, options: RequestInit, token: string): Promise<Response> {
  const headers = new Headers(options.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (typeof options.body === "string") headers.set("Content-Type", "application/json");
  return fetch(`${workspaceBase}/api/v1${path}`, { ...options, headers, credentials: "include", cache: "no-store" });
}

async function failure(response: Response): Promise<Error> {
  const data = await response.json().catch(() => null);
  const detail = typeof data?.detail === "string" ? data.detail : "The request could not be completed. Please try again.";
  return new Error(detail + (response.status === 429 ? ` Retry in ${response.headers.get("Retry-After") || "60"} seconds.` : ""));
}

export async function workspaceRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const sentWith = access;
  let response = await send(path, options, sentWith);

  if (response.status === 401 && !NO_REFRESH.test(path) && replayable(options.body) && !options.signal?.aborted) {
    // Another request may already have replaced the token while this one was in flight.
    const fresh = access && access !== sentWith ? access : (await refreshAccount()) && access;
    if (!fresh) {
      if (!sentWith) throw await failure(response); // was never signed in: report the server's own reason
      // refreshAccount already ended the session if the server rejected it. If the token is still set, the
      // refresh could not reach the server: keep the session and let the person try again.
      throw new Error(access ? CONNECTION_FAILED : SESSION_EXPIRED);
    }
    response = await send(path, options, fresh); // the one and only retry
    if (response.status === 401) {
      endSession();
      throw new Error(SESSION_EXPIRED);
    }
  }

  if (!response.ok) throw await failure(response);
  return (response.status === 204 ? null : await response.json().catch(() => null)) as T;
}

/** Run `task` while holding the cross-tab refresh lock (where the browser supports Web Locks). */
async function exclusively<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== "undefined" ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  return locks ? locks.request(LOCK_NAME, task) as Promise<T> : task();
}

/**
 * Exchange the refresh cookie for a new access token. One refresh at a time per tab, and one at a time across
 * tabs. Resolves to the account, or null when there is no valid session (the session is then ended everywhere).
 */
export function refreshAccount(): Promise<Account | null> {
  if (!refreshing) {
    refreshing = exclusively(async () => {
      const response = await send("/auth/refresh", { method: "POST" }, "");
      if (response.status === 401 || response.status === 403) {
        endSession(); // missing, expired, revoked or replayed refresh cookie: the session is over in every tab
        return null;
      }
      if (!response.ok) return null; // server trouble: the session may still be valid, so leave it alone
      const result = (await response.json()) as { access_token: string; user: Account };
      access = result.access_token;
      return result.user;
    })
      .catch(() => null) // network failure: do not end the session here or in other tabs
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

/** Browser scheduling: synchronous state work precedes Promise microtasks, then timer tasks.
 * Used to let React flush the import-start status before beginning the file transfer. */
export function afterStatusUpdate(onPhase: (phase: "sync" | "microtask" | "timer") => void = () => {}): Promise<void> {
  onPhase("sync");
  return new Promise(resolve => {
    Promise.resolve().then(() => onPhase("microtask"));
    setTimeout(() => { onPhase("timer"); resolve(); }, 0);
  });
}

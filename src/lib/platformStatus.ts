/**
 * Server-side health check behind /platform-status.
 *
 * It answers two questions separately: is the backend API answering, and is the model package loaded? The
 * FastAPI health endpoint returns 200 {"status":"ok","service":"CardioVanta"} when both are true, and its own
 * recognisable 503 when the API answers but the model is not loaded.
 *
 * A check that cannot be completed (no configured origin, a protected deployment URL, a wrong route, an
 * unrecognised body, a timeout or a network error) is reported as "unknown", never as an outage: the page must
 * not claim the platform is down when it merely could not look.
 */

export type ServiceState = "available" | "unavailable" | "unknown";

export type HealthReason =
  | "ok" // both checks passed
  | "model_not_ready" // the API answered and reported that the model package is not loaded
  | "server_error" // the API (or the platform in front of it) answered with a server error
  | "not_configured" // no trustworthy origin is configured for this server
  | "protected" // the request was redirected or refused (e.g. Vercel deployment protection)
  | "unexpected_status" // e.g. 404: the configured origin does not serve this route
  | "invalid_response" // a 200 whose body is not the CardioVanta health contract
  | "timeout"
  | "network";

export interface PlatformHealth {
  backend: ServiceState;
  model: ServiceState;
  reason: HealthReason;
}

/**
 * Upper bound for one check. Warm production responses take 0.3-0.6 s, but a cold start of the Python function
 * was measured at 3.75 s (2026-12-05), so the previous 2.5 s bound turned every cold start into a failure.
 */
export const REQUEST_TIMEOUT_MS = 6_000;
export const HEALTH_PATH = "/api/v1/health";
const MODEL_NOT_LOADED = "Service Unavailable: Model package not loaded";

const HOSTNAME = /^[a-z0-9.-]+(?::\d{1,5})?$/i;

interface Target {
  url: string;
  headers: Record<string, string>;
}

/** An http(s) origin from configuration, with no credentials. Anything else is rejected rather than guessed. */
function originFrom(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function vercelOrigin(host: string | undefined): string | null {
  const value = host?.trim();
  return value && HOSTNAME.test(value) ? `https://${value}` : null;
}

/**
 * Where to send the check. Only server configuration is used, never the incoming request's Host or
 * X-Forwarded-Host headers, so a visitor cannot point this server-side request somewhere else.
 *
 * 1. CARDIOVANTA_BACKEND_URL: explicit, server-only (Docker Compose, self-hosting, or any deployment).
 * 2. NEXT_PUBLIC_API_BASE_URL: the API origin the browser already uses, when one is configured.
 * 3. On Vercel production: VERCEL_PROJECT_PRODUCTION_URL, the project's public production domain. The
 *    deployment-specific VERCEL_URL is behind Vercel Authentication and redirects to a login page.
 * 4. Other Vercel deployments: VERCEL_URL, sending the protection-bypass secret when Vercel provides one.
 * 5. Local development: the FastAPI dev server.
 */
export function healthTarget(env: NodeJS.ProcessEnv = process.env): Target | null {
  const explicit = originFrom(env.CARDIOVANTA_BACKEND_URL) ?? originFrom(env.NEXT_PUBLIC_API_BASE_URL);
  if (explicit) return { url: `${explicit}${HEALTH_PATH}`, headers: {} };

  if (env.VERCEL_ENV === "production") {
    const production = vercelOrigin(env.VERCEL_PROJECT_PRODUCTION_URL);
    if (production) return { url: `${production}${HEALTH_PATH}`, headers: {} };
  }
  const deployment = vercelOrigin(env.VERCEL_URL);
  if (deployment) {
    const bypass = env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim();
    // The secret is only ever sent to this deployment's own Vercel URL.
    return { url: `${deployment}${HEALTH_PATH}`, headers: bypass ? { "x-vercel-protection-bypass": bypass } : {} };
  }
  if (env.NODE_ENV === "development") return { url: `http://127.0.0.1:8000${HEALTH_PATH}`, headers: {} };
  return null;
}

const result = (backend: ServiceState, model: ServiceState, reason: HealthReason): PlatformHealth => ({ backend, model, reason });

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function field(body: unknown, key: string): unknown {
  return body && typeof body === "object" ? (body as Record<string, unknown>)[key] : undefined;
}

/** Interpret one HTTP response from the health endpoint. Exported for tests. */
export function classify(status: number, body: unknown): PlatformHealth {
  if (status === 200) {
    return field(body, "status") === "ok" && field(body, "service") === "CardioVanta"
      ? result("available", "available", "ok")
      : result("unknown", "unknown", "invalid_response");
  }
  if (status === 503) {
    const recognised = (field(body, "service") === "CardioVanta" && field(body, "status") === "model_unavailable")
      || field(body, "detail") === MODEL_NOT_LOADED; // deployments that predate the explicit fields
    if (recognised) return result("available", "unavailable", "model_not_ready");
  }
  if (status >= 500) return result("unavailable", "unavailable", "server_error");
  if ((status >= 300 && status < 400) || status === 401 || status === 403) return result("unknown", "unknown", "protected");
  return result("unknown", "unknown", "unexpected_status");
}

export async function getPlatformHealth(fetcher: typeof fetch = fetch, env: NodeJS.ProcessEnv = process.env): Promise<PlatformHealth> {
  const target = healthTarget(env);
  if (!target) return result("unknown", "unknown", "not_configured");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetcher(target.url, {
      cache: "no-store",
      redirect: "manual", // a redirect means "protected or moved", never a login page to parse as health
      headers: { accept: "application/json", ...target.headers },
      signal: controller.signal,
    });
    // Browsers report a manual redirect as an opaque response with status 0.
    if (response.type === "opaqueredirect" || response.status === 0) return result("unknown", "unknown", "protected");
    const body = parseJson(await response.text());
    return classify(response.status, body);
  } catch {
    return result("unknown", "unknown", controller.signal.aborted ? "timeout" : "network");
  } finally {
    clearTimeout(timeout);
  }
}

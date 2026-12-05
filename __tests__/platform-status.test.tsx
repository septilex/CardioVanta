import { render, screen } from "@testing-library/react";
import PlatformStatusPage from "../src/app/platform-status/page";
import { REQUEST_TIMEOUT_MS, getPlatformHealth, healthTarget } from "../src/lib/platformStatus";

/** A minimal fetch Response for the status check. */
function response(status: number, body: unknown, type: ResponseType = "basic") {
  return {
    status,
    type,
    ok: status >= 200 && status < 300,
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  } as unknown as Response;
}

const HEALTHY = { status: "ok", service: "CardioVanta" };
const BACKEND = { CARDIOVANTA_BACKEND_URL: "http://backend:8000" } as unknown as NodeJS.ProcessEnv;
const check = (reply: Response | Promise<Response>, env: NodeJS.ProcessEnv = BACKEND) =>
  getPlatformHealth(jest.fn().mockReturnValue(Promise.resolve(reply)) as unknown as typeof fetch, env);

describe("health target resolution", () => {
  test("an explicit backend URL wins and only its origin is used", () => {
    expect(healthTarget({ ...BACKEND, VERCEL_URL: "x.vercel.app" } as NodeJS.ProcessEnv)?.url).toBe("http://backend:8000/api/v1/health");
    expect(healthTarget({ CARDIOVANTA_BACKEND_URL: "https://api.example.test/some/path?q=1" } as unknown as NodeJS.ProcessEnv)?.url)
      .toBe("https://api.example.test/api/v1/health");
  });

  test("Vercel production uses the public production domain, not the protected deployment URL", () => {
    const env = { VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "cardio-vanta-prod.vercel.app",
      VERCEL_URL: "cardio-vanta-prod-abc123-team.vercel.app" } as unknown as NodeJS.ProcessEnv;
    expect(healthTarget(env)).toEqual({ url: "https://cardio-vanta-prod.vercel.app/api/v1/health", headers: {} });
  });

  test("other Vercel deployments use their own URL and send the bypass secret only there", () => {
    const env = { VERCEL_ENV: "preview", VERCEL_URL: "cv-git-x-team.vercel.app", VERCEL_AUTOMATION_BYPASS_SECRET: "s3cr3t",
      VERCEL_PROJECT_PRODUCTION_URL: "cardio-vanta-prod.vercel.app" } as unknown as NodeJS.ProcessEnv;
    expect(healthTarget(env)).toEqual({ url: "https://cv-git-x-team.vercel.app/api/v1/health",
      headers: { "x-vercel-protection-bypass": "s3cr3t" } });
  });

  test.each([
    ["javascript:alert(1)"], ["ftp://backend/"], ["https://user:pass@api.example.test"], ["not a url"],
  ])("rejects an unsafe or malformed configured URL: %s", (url) => {
    expect(healthTarget({ CARDIOVANTA_BACKEND_URL: url } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });

  test("a malformed Vercel host is never turned into a URL", () => {
    expect(healthTarget({ VERCEL_URL: "evil.test/@other", VERCEL_ENV: "preview" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});

describe("health classification", () => {
  test("1-2. healthy backend and model", async () => {
    const fetcher = jest.fn().mockResolvedValue(response(200, HEALTHY));
    await expect(getPlatformHealth(fetcher as unknown as typeof fetch, BACKEND))
      .resolves.toEqual({ backend: "available", model: "available", reason: "ok" });
    expect(fetcher).toHaveBeenCalledWith("http://backend:8000/api/v1/health",
      expect.objectContaining({ cache: "no-store", redirect: "manual" }));
  });

  test("3. backend answers but the model is not loaded", async () => {
    await expect(check(response(503, { detail: "x", service: "CardioVanta", status: "model_unavailable" })))
      .resolves.toEqual({ backend: "available", model: "unavailable", reason: "model_not_ready" });
    // deployments that predate the explicit fields still send this detail
    await expect(check(response(503, { detail: "Service Unavailable: Model package not loaded" })))
      .resolves.toMatchObject({ backend: "available", model: "unavailable" });
  });

  test("4. an incorrect backend URL that answers with another site is unknown, not an outage", async () => {
    await expect(check(response(200, "<!DOCTYPE html><html>Some other site</html>")))
      .resolves.toEqual({ backend: "unknown", model: "unknown", reason: "invalid_response" });
  });

  test("5. missing production origin is reported as not configured", async () => {
    const fetcher = jest.fn();
    await expect(getPlatformHealth(fetcher as unknown as typeof fetch, {} as NodeJS.ProcessEnv))
      .resolves.toEqual({ backend: "unknown", model: "unknown", reason: "not_configured" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  test("6. timeout is unknown, after the cold-start-tolerant bound", async () => {
    jest.useFakeTimers();
    const fetcher = jest.fn((_url: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
    }));
    const pending = getPlatformHealth(fetcher as unknown as typeof fetch, BACKEND);
    await jest.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
    expect(fetcher.mock.calls[0][1]?.signal?.aborted).toBe(false); // a 3.75 s cold start is not cut off
    await jest.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toEqual({ backend: "unknown", model: "unknown", reason: "timeout" });
    jest.useRealTimers();
  });

  test("7. DNS or network failure is unknown and leaks nothing", async () => {
    const fetcher = jest.fn().mockRejectedValue(new Error("getaddrinfo ENOTFOUND internal-host.local"));
    await expect(getPlatformHealth(fetcher as unknown as typeof fetch, BACKEND))
      .resolves.toEqual({ backend: "unknown", model: "unknown", reason: "network" });
  });

  test.each([[301], [302], [307], [401], [403]])("8. %i from deployment protection is unknown, not an outage", async (status) => {
    await expect(check(response(status, "Protected by Vercel Authentication")))
      .resolves.toEqual({ backend: "unknown", model: "unknown", reason: "protected" });
  });

  test("8. a browser-style opaque manual redirect is unknown", async () => {
    await expect(check(response(0, "", "opaqueredirect")))
      .resolves.toEqual({ backend: "unknown", model: "unknown", reason: "protected" });
  });

  test("9. 404 (wrong route) is unknown", async () => {
    await expect(check(response(404, { detail: "Not Found" })))
      .resolves.toEqual({ backend: "unknown", model: "unknown", reason: "unexpected_status" });
  });

  test.each([[500], [502], [503], [504]])("10. unrecognised %i server error is unavailable", async (status) => {
    await expect(check(response(status, "FUNCTION_INVOCATION_FAILED")))
      .resolves.toEqual({ backend: "unavailable", model: "unavailable", reason: "server_error" });
  });

  test("11. malformed JSON is unknown", async () => {
    await expect(check(response(200, '{"status": "ok", "service": ')))
      .resolves.toEqual({ backend: "unknown", model: "unknown", reason: "invalid_response" });
  });

  test.each([
    [{ status: "degraded", service: "CardioVanta" }],
    [{ status: "ok", service: "SomethingElse" }],
    [{ ok: true }],
    [["ok"]],
    [null],
  ])("12. unexpected health fields %j are unknown", async (body) => {
    await expect(check(response(200, body))).resolves.toMatchObject({ backend: "unknown", model: "unknown" });
  });

  test("12. additional fields alongside the contract are accepted", async () => {
    await expect(check(response(200, { ...HEALTHY, version: "x" }))).resolves.toMatchObject({ backend: "available", model: "available" });
  });
});

describe("13. status page", () => {
  const prior = { ...process.env };
  beforeEach(() => {
    process.env.CARDIOVANTA_BACKEND_URL = "http://backend:8000";
  });
  afterEach(() => {
    process.env = { ...prior };
  });
  const serve = (reply: Response) => Object.defineProperty(globalThis, "fetch", {
    configurable: true, value: jest.fn().mockResolvedValue(reply),
  });

  test("shows both services available and a request-time timestamp", async () => {
    serve(response(200, HEALTHY));
    render(await PlatformStatusPage());
    expect(screen.getByRole("heading", { name: "Platform status" })).toBeVisible();
    expect(screen.getAllByText("Available")).toHaveLength(2);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByText(/Last checked/).querySelector("time")).toHaveAttribute("datetime");
  });

  test("shows a reachable backend with an unavailable model", async () => {
    serve(response(503, { detail: "x", service: "CardioVanta", status: "model_unavailable" }));
    render(await PlatformStatusPage());
    expect(screen.getByText("Available")).toBeVisible();
    expect(screen.getByText("Unavailable")).toBeVisible();
  });

  test("a protected or unverifiable check says so instead of reporting an outage", async () => {
    serve(response(302, "Protected by Vercel Authentication"));
    const { container } = render(await PlatformStatusPage());
    expect(screen.getAllByText("Unable to verify")).toHaveLength(2);
    expect(screen.queryByText("Unavailable")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(/does not mean the service is down/);
    // No infrastructure detail reaches the page.
    expect(container.textContent).not.toMatch(/Vercel|backend:8000|302|protected/i);
  });

  test("a missing origin is reported as not configured", async () => {
    delete process.env.CARDIOVANTA_BACKEND_URL;
    delete process.env.NEXT_PUBLIC_API_BASE_URL;
    delete process.env.VERCEL_URL;
    serve(response(200, HEALTHY));
    render(await PlatformStatusPage());
    expect(screen.getByRole("status")).toHaveTextContent(/not configured for this deployment/);
  });
});

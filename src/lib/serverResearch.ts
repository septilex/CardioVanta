/**
 * Server-only loading of research evaluations for request-time rendering (/research/evaluations).
 *
 * When RESEARCH_API_ORIGIN is set (for example http://backend:8000 in Docker Compose), reads the FastAPI
 * research endpoint (Redis cache + PostgreSQL) with cache: "no-store". Otherwise reads PostgreSQL
 * directly on the server through Prisma Client ORM (src/lib/prismaResearch.ts). If neither is configured,
 * reports an unavailable state instead of rendering stale or invented numbers.
 */
import type { ResearchEvaluations } from "./api";
import { loadEvaluationsWithPrisma } from "./prismaResearch";

export type ServerEvaluations =
  | { kind: "ready"; data: ResearchEvaluations }
  | { kind: "unavailable"; message: string };

const TIMEOUT_MS = 5000;

function isEvaluations(value: unknown): value is ResearchEvaluations {
  const v = value as ResearchEvaluations;
  return !!v && Array.isArray(v.evaluations) && Array.isArray(v.version_coverage) && Array.isArray(v.unevaluated_cohorts);
}

export async function loadEvaluationsOnServer(): Promise<ServerEvaluations> {
  const origin = process.env.RESEARCH_API_ORIGIN?.trim();
  if (origin) {
    if (!/^https?:\/\/[^\s/]+$/.test(origin)) {
      return { kind: "unavailable", message: "Server rendering of research data is not configured in this environment." };
    }
    try {
      // no-store: read PostgreSQL (through the API and its Redis cache) on every request, never at build time.
      const response = await fetch(`${origin}/api/v1/research/evaluations`, {
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body: unknown = await response.json().catch(() => null);
      if (response.ok && isEvaluations(body)) return { kind: "ready", data: body };
      if (response.status === 503) {
        return { kind: "unavailable", message: "The research database is temporarily unavailable." };
      }
    } catch {
      // network error or timeout: fall through to the generic message (details are not shown to readers)
    }
    return { kind: "unavailable", message: "Research data could not be loaded right now." };
  }

  const prismaResult = await loadEvaluationsWithPrisma();
  if (prismaResult.kind === "ready" || prismaResult.kind === "unavailable") {
    return prismaResult;
  }
  return { kind: "unavailable", message: "Server rendering of research data is not configured in this environment." };
}

import "server-only";

import { Prisma } from "@prisma/client";
import type { ResearchEvaluations } from "./api";
import { getPrismaClient } from "./prisma";

export type PrismaEvaluationsResult =
  | { kind: "ready"; data: ResearchEvaluations }
  | { kind: "unconfigured" }
  | { kind: "unavailable"; message: string };

function isMissingConnectionConfig(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return error.errorCode === "P1012" || /Environment variable not found/i.test(error.message);
  }
  return error instanceof Error && /Environment variable not found/i.test(error.message);
}

/**
 * Read normalized research evaluation metadata from PostgreSQL via Prisma Client ORM.
 *
 * Uses relational includes across Metric -> Evaluation -> (ModelVersion, Cohort),
 * ModelVersion -> Evaluation -> Cohort, and a relational `none` filter on Cohort -> Evaluation.
 * No patient data or clinical inputs exist in these models.
 */
export async function loadEvaluationsWithPrisma(client = getPrismaClient()): Promise<PrismaEvaluationsResult> {
  try {
    const [metricRows, modelVersions, unevaluated] = await Promise.all([
      client.metric.findMany({
        include: {
          evaluation: {
            include: {
              modelVersion: true,
              cohort: true,
            },
          },
        },
        orderBy: [
          { evaluation: { modelVersion: { version: "asc" } } },
          { evaluation: { cohort: { code: "asc" } } },
          { evaluation: { method: "asc" } },
          { metric: "asc" },
        ],
      }),
      client.modelVersion.findMany({
        include: {
          evaluations: {
            include: {
              cohort: { select: { code: true } },
            },
          },
        },
        orderBy: { version: "asc" },
      }),
      client.cohort.findMany({
        where: {
          evaluations: { none: {} },
        },
        orderBy: { code: "asc" },
      }),
    ]);

    const evaluations = metricRows.map((row) => ({
      version: row.evaluation.modelVersion.version,
      serialization: row.evaluation.modelVersion.serialization,
      cohort: row.evaluation.cohort.code,
      cohort_name: row.evaluation.cohort.name,
      cohort_role: row.evaluation.cohort.role,
      n_patients: row.evaluation.cohort.nPatients,
      method: row.evaluation.method,
      evaluated_on: row.evaluation.evaluatedOn.toISOString().slice(0, 10),
      source: row.evaluation.source,
      metric: row.metric,
      value: Number(row.value),
    }));

    const version_coverage = modelVersions.map((mv) => ({
      version: mv.version,
      serialization: mv.serialization,
      calibration: mv.calibration,
      evaluation_count: mv.evaluations.length,
      cohorts: Array.from(new Set(mv.evaluations.map((ev) => ev.cohort.code))).sort(),
    }));

    const unevaluated_cohorts = unevaluated.map((c) => ({
      code: c.code,
      name: c.name,
      country: c.country,
      n_patients: c.nPatients,
      role: c.role,
    }));

    return {
      kind: "ready",
      data: { evaluations, version_coverage, unevaluated_cohorts },
    };
  } catch (error) {
    if (isMissingConnectionConfig(error)) {
      return { kind: "unconfigured" };
    }
    return { kind: "unavailable", message: "The research database is temporarily unavailable." };
  }
}

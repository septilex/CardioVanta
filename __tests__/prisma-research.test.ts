/**
 * Prisma ORM unit, schema-consistency, and server-only boundary tests.
 */
import fs from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { loadEvaluationsWithPrisma } from "../src/lib/prismaResearch";
import { loadEvaluationsOnServer } from "../src/lib/serverResearch";

const ROOT = path.resolve(__dirname, "..");

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsFiles(full));
    else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

describe("Prisma ORM schema and server-only boundaries", () => {
  test("schema.prisma maps all four normalized research tables without competing Prisma migrations", () => {
    const schema = fs.readFileSync(path.join(ROOT, "prisma/schema.prisma"), "utf8");
    const sql = fs.readFileSync(path.join(ROOT, "backend/app/db/sql/001_research_schema.sql"), "utf8");

    expect(fs.existsSync(path.join(ROOT, "prisma/migrations"))).toBe(false);
    for (const model of ["model ModelVersion", "model Cohort", "model Evaluation", "model Metric"]) {
      expect(schema).toContain(model);
    }
    for (const table of ["model_versions", "cohorts", "evaluations", "metrics"]) {
      expect(schema).toContain(`@@map("${table}")`);
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
    expect(schema).toContain("references: [id], onDelete: Cascade");
    expect(schema).toContain('@@unique([modelId, version])');
    expect(schema).toContain('@@unique([modelVersionId, cohortId, method])');
    expect(schema).toContain('@@id([evaluationId, metric])');
  });

  test("Prisma modules enforce server-only and are never imported by client components", () => {
    const prismaFile = fs.readFileSync(path.join(ROOT, "src/lib/prisma.ts"), "utf8");
    const researchFile = fs.readFileSync(path.join(ROOT, "src/lib/prismaResearch.ts"), "utf8");
    expect(prismaFile).toMatch(/^import ["']server-only["'];/m);
    expect(researchFile).toMatch(/^import ["']server-only["'];/m);

    for (const file of walkTsFiles(path.join(ROOT, "src"))) {
      const text = fs.readFileSync(file, "utf8");
      if (/^\s*["']use client["'];/m.test(text)) {
        expect(text).not.toMatch(/from\s+["']@prisma\/client["']/);
        expect(text).not.toMatch(/prismaResearch/);
        expect(text).not.toMatch(/lib\/prisma["']/);
      }
    }
  });

  test("loadEvaluationsWithPrisma executes relational queries and maps ResearchEvaluations", async () => {
    const mockClient = {
      metric: {
        findMany: jest.fn().mockResolvedValue([
          {
            evaluationId: 1,
            metric: "roc_auc",
            value: new Prisma.Decimal("0.910900"),
            evaluation: {
              id: 1,
              method: "nested CV, 20 repeats (H2.1)",
              evaluatedOn: new Date("2026-11-01T00:00:00.000Z"),
              source: "reports/h2_1_calibration_confirmation.md",
              modelVersion: {
                id: 2,
                modelId: "cardiovanta-lr13",
                version: "1.1.0",
                serialization: "joblib",
              },
              cohort: {
                id: 1,
                code: "cleveland_dev",
                name: "Cleveland Clinic development rows",
                role: "development",
                nPatients: 242,
              },
            },
          },
        ]),
      },
      modelVersion: {
        findMany: jest.fn().mockResolvedValue([
          {
            version: "1.1.0",
            serialization: "joblib",
            calibration: "sigmoid, pooled out-of-fold (H2.1)",
            evaluations: [{ cohort: { code: "cleveland_dev" } }],
          },
          {
            version: "1.1.1",
            serialization: "portable_json",
            calibration: "sigmoid, pooled out-of-fold (H2.1)",
            evaluations: [],
          },
        ]),
      },
      cohort: {
        findMany: jest.fn().mockResolvedValue([
          {
            code: "hungary",
            name: "Hungarian Institute of Cardiology",
            country: "Hungary",
            nPatients: 294,
            role: "external",
          },
        ]),
      },
    };

    const result = await loadEvaluationsWithPrisma(mockClient as never);
    expect(mockClient.metric.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        include: { evaluation: { include: { modelVersion: true, cohort: true } } },
      }),
    );
    expect(mockClient.cohort.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { evaluations: { none: {} } },
      }),
    );
    expect(result).toEqual({
      kind: "ready",
      data: {
        evaluations: [
          {
            version: "1.1.0",
            serialization: "joblib",
            cohort: "cleveland_dev",
            cohort_name: "Cleveland Clinic development rows",
            cohort_role: "development",
            n_patients: 242,
            method: "nested CV, 20 repeats (H2.1)",
            evaluated_on: "2026-11-01",
            source: "reports/h2_1_calibration_confirmation.md",
            metric: "roc_auc",
            value: 0.9109,
          },
        ],
        version_coverage: [
          {
            version: "1.1.0",
            serialization: "joblib",
            calibration: "sigmoid, pooled out-of-fold (H2.1)",
            evaluation_count: 1,
            cohorts: ["cleveland_dev"],
          },
          {
            version: "1.1.1",
            serialization: "portable_json",
            calibration: "sigmoid, pooled out-of-fold (H2.1)",
            evaluation_count: 0,
            cohorts: [],
          },
        ],
        unevaluated_cohorts: [
          {
            code: "hungary",
            name: "Hungarian Institute of Cardiology",
            country: "Hungary",
            n_patients: 294,
            role: "external",
          },
        ],
      },
    });
  });

  test("loadEvaluationsWithPrisma reports unconfigured or unavailable safely without leaking credentials", async () => {
    const missingEnv = new Prisma.PrismaClientInitializationError(
      "error: Environment variable not found: DATABASE_URL.",
      "6.12.0",
      "P1012",
    );
    const unconfiguredClient = {
      metric: { findMany: jest.fn().mockRejectedValue(missingEnv) },
      modelVersion: { findMany: jest.fn().mockRejectedValue(missingEnv) },
      cohort: { findMany: jest.fn().mockRejectedValue(missingEnv) },
    };
    expect(await loadEvaluationsWithPrisma(unconfiguredClient as never)).toEqual({ kind: "unconfigured" });

    const connFailure = new Error("postgresql://cardiovanta:secret-pw@db.invalid:5432/cardiovanta unreachable");
    const failingClient = {
      metric: { findMany: jest.fn().mockRejectedValue(connFailure) },
      modelVersion: { findMany: jest.fn().mockRejectedValue(connFailure) },
      cohort: { findMany: jest.fn().mockRejectedValue(connFailure) },
    };
    const unavailable = await loadEvaluationsWithPrisma(failingClient as never);
    expect(unavailable).toEqual({
      kind: "unavailable",
      message: "The research database is temporarily unavailable.",
    });
    expect(JSON.stringify(unavailable)).not.toContain("secret-pw");
  });

  test("loadEvaluationsOnServer falls back to Prisma when RESEARCH_API_ORIGIN is unset", async () => {
    const previousOrigin = process.env.RESEARCH_API_ORIGIN;
    const previousFetch = global.fetch;
    delete process.env.RESEARCH_API_ORIGIN;
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;
    try {
      const res = await loadEvaluationsOnServer();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(res.kind).toBe("unavailable");
    } finally {
      global.fetch = previousFetch;
      if (previousOrigin !== undefined) process.env.RESEARCH_API_ORIGIN = previousOrigin;
    }
  });
});

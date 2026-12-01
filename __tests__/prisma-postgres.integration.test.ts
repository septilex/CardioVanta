/**
 * @jest-environment node
 *
 * Real PostgreSQL integration test for Prisma ORM (Concept 13) and Next.js SSR (Concept 9).
 * Skips locally when TEST_DATABASE_URL is unset; fails in CI if TEST_DATABASE_URL is missing.
 */
import { PrismaClient } from "@prisma/client";
import { renderToStaticMarkup } from "react-dom/server";
import ResearchEvaluationsPage from "../src/app/research/evaluations/page";
import { loadEvaluationsWithPrisma } from "../src/lib/prismaResearch";

const testDbUrl = process.env.TEST_DATABASE_URL?.trim();
const inCi = process.env.CI === "true" || process.env.GITHUB_ACTIONS === "true";
const describeIfDb = testDbUrl || inCi ? describe : describe.skip;

describeIfDb("Prisma PostgreSQL integration (real database)", () => {
  let prisma: PrismaClient;
  const previousDbUrl = process.env.DATABASE_URL;
  const previousOrigin = process.env.RESEARCH_API_ORIGIN;

  beforeAll(() => {
    if (!testDbUrl) {
      throw new Error("TEST_DATABASE_URL is required in CI for Prisma PostgreSQL integration tests.");
    }
    process.env.DATABASE_URL = testDbUrl;
    delete process.env.RESEARCH_API_ORIGIN;
    prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.$disconnect();
    }
    if (previousDbUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousDbUrl;
    if (previousOrigin === undefined) delete process.env.RESEARCH_API_ORIGIN;
    else process.env.RESEARCH_API_ORIGIN = previousOrigin;
  });

  test("queries seeded model_versions, cohorts, evaluations, and metrics via Prisma relationships", async () => {
    const result = await loadEvaluationsWithPrisma(prisma);
    expect(result.kind).toBe("ready");
    if (result.kind !== "ready") return;

    expect(result.data.evaluations).toHaveLength(12);
    const rocAuc = result.data.evaluations.find(
      (r) => r.version === "1.1.0" && r.cohort === "cleveland_dev" && r.metric === "roc_auc",
    );
    expect(rocAuc?.value).toBeCloseTo(0.9109, 4);

    const v111 = result.data.version_coverage.find((v) => v.version === "1.1.1");
    expect(v111?.evaluation_count).toBe(0);
    expect(result.data.unevaluated_cohorts.map((c) => c.code)).toEqual(["hungary", "long_beach_va"]);
  });

  test("renders /research/evaluations on the server using live PostgreSQL via Prisma", async () => {
    const element = await ResearchEvaluationsPage();
    const html = renderToStaticMarkup(element);

    expect(html).toContain("Recorded evaluations");
    expect(html).toContain("ROC-AUC");
    expect(html).toContain("0.911");
    expect(html).toContain("Hungarian Institute of Cardiology (294 patients)");
    expect(html).toContain("Rendered on the server for this request at");
  });
});

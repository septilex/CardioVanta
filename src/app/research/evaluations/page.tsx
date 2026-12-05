import type { Metadata } from "next";
import { ArrowLink, Container, PageHeader } from "../../../components/ui";
import { EvaluationsTable } from "../../../components/research/EvaluationsTable";
import { loadEvaluationsOnServer } from "../../../lib/serverResearch";

/*
 * Server-side rendering (request time). This page is rendered on the server for EVERY request: it reads the live
 * research database through the API and sends finished HTML, so the table is present with JavaScript disabled and
 * reflects an import immediately. Contrast /research, which is prerendered once at build time and loads the same
 * table in the browser (DatabaseEvaluations, useEffect).
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Recorded evaluations",
  description: "Every research evaluation recorded in the CardioVanta research database, rendered on the server per request.",
};

export default async function ResearchEvaluationsPage() {
  const result = await loadEvaluationsOnServer();
  const renderedAt = new Date().toISOString();
  return (
    <>
      <PageHeader
        eyebrow="Research database"
        title="Recorded evaluations"
        lede={
          <>
            Rendered on the server for this request at <time dateTime={renderedAt}>{renderedAt}</time>. Reload to render
            again; a new research import appears here immediately.
          </>
        }
      />
      <section className="cv-section" aria-label="Evaluations">
        <Container>
          {result.kind === "ready" ? (
            <EvaluationsTable data={result.data} />
          ) : (
            <p className="cv-state cv-db-status" role="status">
              {result.message}
            </p>
          )}
          <div className="cv-actions cv-mt">
            <ArrowLink href="/research">Back to Research &amp; Evidence</ArrowLink>
          </div>
        </Container>
      </section>
    </>
  );
}

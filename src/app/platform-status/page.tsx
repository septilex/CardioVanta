import type { Metadata } from "next";
import { Container, Icon, PageHeader } from "../../components/ui";
import { getPlatformHealth, type ServiceState } from "../../lib/platformStatus";

export const metadata: Metadata = {
  title: "Platform status",
  description: "Current availability of the CardioVanta backend and model-serving service.",
};

// This route reads live health at request time; it must not be generated at build time.
export const dynamic = "force-dynamic";

const LABELS: Record<ServiceState, string> = {
  available: "Available",
  unavailable: "Unavailable",
  unknown: "Unable to verify",
};

const TONE: Record<ServiceState, string> = {
  available: "live",
  unavailable: "critical",
  unknown: "planned",
};

export default async function PlatformStatusPage() {
  const [health] = await Promise.all([getPlatformHealth()]);
  const checkedAt = new Date().toISOString();

  return (
    <>
      <PageHeader
        eyebrow="Service availability"
        title="Platform status"
        lede="A live check of the services that support CardioVanta, made when this page was requested."
      />
      <section className="cv-section" aria-label="Platform services">
        <Container narrow>
          <ul className="cv-status-list">
            <li>
              <div>
                <h2>Backend API</h2>
                <p>Responds to a health check request</p>
              </div>
              <StatusValue state={health.backend} />
            </li>
            <li>
              <div>
                <h2>Model service</h2>
                <p>Model package loaded and ready to serve</p>
              </div>
              <StatusValue state={health.model} />
            </li>
          </ul>

          {(health.backend === "unknown" || health.model === "unknown") && (
            <p className="cv-state cv-mt" role="status">
              {health.reason === "not_configured"
                ? "Status checks are not configured for this deployment, so availability cannot be shown."
                : "The status check could not be completed, so availability is not known. This does not mean the service is down; please try again shortly."}
            </p>
          )}

          <p className="cv-fine cv-mt">
            <Icon name="status" width={16} height={16} className="cv-inline-icon" />
            Last checked{" "}
            <time dateTime={checkedAt}>{new Date(checkedAt).toLocaleString("en", { timeZone: "UTC", timeZoneName: "short" })}</time>
          </p>
          <p className="cv-fine">This check reports service availability only. It does not create or assess a prediction.</p>
        </Container>
      </section>
    </>
  );
}

function StatusValue({ state }: { state: ServiceState }) {
  return <span className={`cv-tag cv-tag--${TONE[state]}`}>{LABELS[state]}</span>;
}

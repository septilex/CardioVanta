/** Loading state for request-time routes: the page header shape plus placeholder rows. Announced once. */
export function PageSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true">
      <p className="sr-only" role="status">
        {label}
      </p>
      <div className="cv-page-head" aria-hidden="true">
        <div className="cv-container">
          <span className="cv-skeleton" style={{ width: "8rem" }} />
          <span className="cv-skeleton" style={{ width: "min(28rem, 80%)", height: "2.5rem", marginTop: "1rem" }} />
          <span className="cv-skeleton" style={{ width: "min(36rem, 90%)", marginTop: "1rem" }} />
        </div>
      </div>
      <div className="cv-section" aria-hidden="true">
        <div className="cv-container">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="cv-skeleton" style={{ height: "3rem", marginTop: i ? "0.75rem" : 0 }} />
          ))}
        </div>
      </div>
    </div>
  );
}

"use client";

/**
 * Route error boundary. Shows a calm, generic message: never the error text, which can contain request details.
 * `digest` is a server-side identifier that operators can match in the logs.
 */
import Link from "next/link";

export default function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="cv-fallback">
      <div className="cv-container">
        <div className="cv-state" role="alert">
          <span className="cv-plate">Error</span>
          <h1>Something went wrong on this page</h1>
          <p>
            The page could not be shown. Nothing you entered has been stored. You can try again, or return to the home
            page.
          </p>
          {error.digest && <p className="cv-fine">Reference: {error.digest}</p>}
          <div className="cv-actions">
            <button type="button" className="cv-btn cv-btn--primary" onClick={reset}>
              Try again
            </button>
            <Link href="/" className="cv-btn cv-btn--secondary">
              Home
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

import Link from "next/link";
import { FOOTER_GROUPS } from "../../domain/navigation";
import { SERVED_MODEL } from "../../domain/model";
import { Brand } from "./Brand";

/** Global footer. Server-rendered; carries the intended-use statement on every page. */
export function SiteFooter() {
  return (
    <footer className="cv-footer">
      <div className="cv-container">
        <div className="cv-footer-top">
          <div className="cv-footer-brand">
            <Brand inverse />
            <p>
              A research platform for calibrated, explainable cardiovascular machine learning. Serving{" "}
              <span className="cv-mono">{SERVED_MODEL.id} {SERVED_MODEL.version}</span>.
            </p>
          </div>
          {FOOTER_GROUPS.map((group) => (
            <nav key={group.title} aria-label={group.title}>
              <h2>{group.title}</h2>
              <ul>
                {group.links.map((link) => (
                  <li key={link.href}>
                    {link.external ? (
                      <a href={link.href} target="_blank" rel="noopener noreferrer">
                        {link.label}
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    ) : (
                      <Link href={link.href}>{link.label}</Link>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="cv-footer-legal">
          <p>
            CardioVanta is an educational and research prototype. It is not clinically validated and must not be used
            for diagnosis, treatment decisions or emergency medical decisions. If you are worried about your heart,
            speak to a doctor; in an emergency, call your local emergency number.
          </p>
          <p>© 2026 CardioVanta</p>
        </div>
      </div>
    </footer>
  );
}

import Link from "next/link";
import { Container, Icon } from "../components/ui";

export default function NotFound() {
  return (
    <div className="cv-fallback">
      <Container>
        <div className="cv-state">
          <span className="cv-plate">404</span>
          <h1>This page does not exist</h1>
          <p>The address may be mistyped, or the page may have moved during the CardioVanta V2 redesign.</p>
          <div className="cv-actions">
            <Link href="/" className="cv-btn cv-btn--primary">
              Go to the home page
            </Link>
            <Link href="/assessment" className="cv-link-arrow">
              Start the assessment <Icon name="arrowRight" />
            </Link>
          </div>
        </div>
      </Container>
    </div>
  );
}

import Link from "next/link";
import { Icon } from "../../components/ui/Icon";

/**
 * Shown instead of the assessment while predictions are switched off (configs/prediction_service.json).
 * It renders no form, no controls and no numbers, and sends no request.
 */
export default function PredictionsUnavailable({ notice }: { notice: string }) {
  return (
    <div className="cv-container cv-container--narrow ax-unavailable">
      <div className="cv-state">
        <span className="cv-tag cv-tag--caution">Assessment paused</span>
        <h1>Predictions are temporarily unavailable</h1>
        <p role="status">{notice}</p>
        <p>
          The assessment form is switched off until the prediction service has been verified. Nothing is entered or sent
          from this page.
        </p>
        <Link href="/" className="cv-link-arrow">
          <Icon name="arrowLeft" /> Return to the home page
        </Link>
        <p className="cv-fine">
          Meanwhile, <Link href="/model">read how the model works</Link> or{" "}
          <Link href="/research">browse the research</Link>.
        </p>
      </div>
    </div>
  );
}

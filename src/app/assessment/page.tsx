import type { Metadata } from "next";
import { AssessmentForm } from "../../features/assessment/AssessmentForm";
import PredictionsUnavailable from "../../features/assessment/PredictionsUnavailable";
import { PREDICTION_AVAILABILITY } from "../../lib/predictionAvailability";
import { SERVED_MODEL } from "../../domain/model";
import "../../features/assessment/assessment.css";

export const metadata: Metadata = {
  title: "Assessment",
  description:
    "Estimate the probability of existing significant obstructive coronary artery disease from 13 clinical measurements. A research estimate, not a diagnosis.",
};

/*
 * Containment (Phase 10): while configs/prediction_service.json disables predictions, the page renders only the
 * notice. The form, its state and its submit handler are never mounted.
 */
export default function AssessmentPage() {
  if (!PREDICTION_AVAILABILITY.enabled) {
    return <PredictionsUnavailable notice={PREDICTION_AVAILABILITY.notice} />;
  }
  return (
    <>
      <header className="ax-head">
        <div className="cv-container">
          <p className="cv-eyebrow">Assessment · {SERVED_MODEL.id} {SERVED_MODEL.version}</p>
          <h1>Estimate the probability of existing coronary artery disease</h1>
          <p className="cv-lede">
            Enter 13 clinical measurements to see a calibrated research estimate, what moved it, and how far it can be
            trusted. It is not a diagnosis and does not predict future events. Nothing you enter is stored.
          </p>
        </div>
      </header>
      <div className="cv-container ax-body">
        <AssessmentForm />
      </div>
    </>
  );
}

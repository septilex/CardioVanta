from fastapi import APIRouter, Depends, Query, HTTPException, Request, Response
from typing import Optional
import logging
from backend.app.schemas.predict import (
    PredictRequest, PredictResponse, PredictionResult,
    DevelopmentRangeWarning, ExplanationResult, MetadataResult,
    BeforeScansRequest, BeforeScansResponse,
)
from backend.app.core.prediction_availability import require_predictions_available
from backend.app.core.config import settings
# ML logic lives in the cardiovanta_ml package; this module only translates HTTP <-> package results.
from cardiovanta_ml.inference.predict import InferenceEngine

logger = logging.getLogger(__name__)

router = APIRouter()

# Containment (Phase 10): the dependency runs before body validation and before any model call, so
# while predictions are unavailable every request gets the structured 503 and no probability.
@router.post(
    "/predict",
    response_model=PredictResponse,
    dependencies=[Depends(require_predictions_available)],
    responses={503: {"description": "Predictions are temporarily unavailable (configs/prediction_service.json)"}},
)
def predict_endpoint(
    request: Request,
    response: Response,
    payload: PredictRequest,
    threshold: Optional[float] = Query(None, ge=0.0, le=1.0)
):
    try:
        # Get the initialized inference engine from app state
        engine: InferenceEngine = request.app.state.inference_engine
        
        # Determine out-of-range features manually based on schema
        out_features = []
        for feature in engine.schema["features"]:
            if feature["type"] == "continuous":
                val = getattr(payload, feature["name"])
                if val < feature["min"] or val > feature["max"]:
                    out_features.append(feature["name"])
                    
        # Predict
        pred_res = engine.predict(payload.model_dump(), apply_threshold=threshold)
        
        # Explain
        exp_res = engine.explain(payload.model_dump())
        shap_exp_res = engine.explain_shap_equivalent(payload.model_dump())
        
        if threshold is None:
            t_status = "no_validated_production_threshold_configured"
        else:
            t_status = "mathematical_model_operating_point"
            
        prediction = PredictionResult(
            probability=pred_res["probability"],
            outcome=pred_res["outcome"],
            probability_definition=pred_res["probability_definition"],
            threshold_applied=pred_res["threshold_applied"],
            class_=pred_res["class"],
            threshold_status=t_status
        )
        
        development_range_warning = DevelopmentRangeWarning(
            outside_development_range=pred_res["outside_development_range"],
            features=out_features,
            note=pred_res["development_range_note"]
        )
        
        explanation = ExplanationResult(
            intercept=exp_res["intercept"],
            contributions=exp_res["contributions"],
            decision_function_log_odds=exp_res["decision_function_log_odds"],
            note=exp_res["note"]
        )
        
        from backend.app.schemas.predict import ShapEquivalentExplanationResult
        shap_explanation = ShapEquivalentExplanationResult(
            expected_value=shap_exp_res["expected_value"],
            contributions=shap_exp_res["contributions"],
            decision_function_log_odds=shap_exp_res["decision_function_log_odds"],
            note=shap_exp_res["note"]
        )
        
        # We know metadata["model_configuration"] and ["calibration_configuration"] exist, but let's check exact keys
        metadata = MetadataResult(
            package_version=engine.metadata.get("package_version", "unknown"),
            model_type=engine.metadata.get("model_configuration", {}).get("algorithm", "Logistic Regression"),
            calibration_method=engine.metadata.get("calibration_configuration", {}).get("method", "sigmoid"),
            outcome_mapping=engine.outcome_mapping_source,
        )
        
        response_obj = PredictResponse(
            prediction=prediction,
            development_range_warning=development_range_warning,
            explanation=explanation,
            shap_equivalent_explanation=shap_explanation,
            metadata=metadata
        )
        
        # Emit prediction telemetry
        try:
            import time
            start_time = getattr(request.state, "start_time", time.perf_counter())
            latency_ms = (time.perf_counter() - start_time) * 1000
            
            # Operational telemetry only (CV-05): no probability, outcome, threshold status or health field
            # names, so a request ID can never be joined to a health result in the logs.
            logger.info("Prediction event", extra={
                "event_type": "prediction_event",
                "request_id": getattr(request.state, "request_id", None),
                "endpoint": request.url.path,
                "package_version": metadata.package_version,
                "model_type": metadata.model_type,
                "calibration_method": metadata.calibration_method,
                "status_code": 200,
                "latency_ms": latency_ms,
            })
            if settings.DRIFT_TELEMETRY_ENABLED:
                # Opt-in drift sample: the model-output distribution only, rounded, with no request ID, outcome
                # or field names, so it is not linkable to a request or a person.
                logger.info("Prediction drift sample", extra={
                    "event_type": "prediction_drift_sample",
                    "package_version": metadata.package_version,
                    "model_type": metadata.model_type,
                    "prediction_probability": round(float(prediction.probability), 3),
                    "outside_development_range": bool(development_range_warning.outside_development_range),
                })
        except Exception as log_err:
            # The type only: the message or traceback could carry values from the response.
            logger.error("Telemetry logging failed (%s)", type(log_err).__name__)
            
        # Optional capability header preserves the existing prediction JSON contract.
        from backend.app.ai.client import available
        if available():
            try:
                from backend.app.ai.security import issue
                from backend.app.ai.schemas import ExplanationRequest
                data = ExplanationRequest(probability=prediction.probability, outcome=prediction.outcome,
                    contributing_factors=[{"feature_name": name, "contribution_direction": "increases" if value > 0 else "decreases" if value < 0 else "neutral"}
                        for name, value in exp_res["contributions"].items()])
                response.headers["X-Explanation-Token"] = issue(data)
                response.headers["Cache-Control"] = "no-store"
            except Exception:
                pass  # Optional explanation failure must never break prediction serving.
        return response_obj
    except Exception as e:
        # Do not log or print the exception string/traceback: engine error messages can
        # embed raw clinical input values (R0.3 log-privacy hardening).
        logger.error(f"Inference failed with exception type: {type(e).__name__}")
        # Return 500 without leaking stack trace
        raise HTTPException(status_code=500, detail="Internal inference failure")



# The first step of a case: 9 everyday inputs, before any scan. Values and results are never logged.
@router.post(
    "/predict/before-scans",
    response_model=BeforeScansResponse,
    dependencies=[Depends(require_predictions_available)],
    responses={503: {"description": "Predictions are temporarily unavailable (configs/prediction_service.json)"}},
)
def predict_before_scans(request: Request, payload: BeforeScansRequest):
    model = request.app.state.before_scans_model
    try:
        result = model.predict(payload.model_dump())
    except Exception as e:
        logger.error("Before-scans inference failed (%s)", type(e).__name__)
        raise HTTPException(status_code=500, detail="Internal inference failure")
    return BeforeScansResponse(**result, model=f"{model.metadata['model_id']}@{model.metadata['version']}")

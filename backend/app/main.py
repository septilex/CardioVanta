from fastapi import FastAPI, HTTPException
from contextlib import asynccontextmanager
import logging
from backend.app.core.config import settings
from cardiovanta_ml import InferenceEngine, load_model
from cardiovanta_ml.inference.before_scans import load_before_scans
from backend.app.api.endpoints import ecg_beats, feedback, heart_facts, predict, pulse, research, ai_explanation
from backend.app.api.endpoints import accounts, oauth
from backend.app.api.endpoints import imports, realtime, payments, maintenance
from backend.app.api.body_limit import WorkspaceBodyLimit
from backend.app.core.logging import setup_logging
from backend.app.api.middleware import MonitoringMiddleware
from backend.app.core import prediction_availability
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi import Request

setup_logging()
logger = logging.getLogger(__name__)

# Global state for the application
model_package = None

@asynccontextmanager
async def lifespan(app: FastAPI):
    global model_package
    logger.info("Starting up CardioVanta API...")
    try:
        # Single load path (R2): the versioned registry selects the model by explicit
        # ID/version, verifies SHA-256 checksums BEFORE deserializing, validates the
        # metadata, contract compatibility and outcome mapping, and caches the result
        # (one load per process and model version).
        model_package = load_model(
            settings.MODEL_ID,
            settings.MODEL_VERSION,
            registry_root=settings.MODEL_REGISTRY_ROOT,
        )
        app.state.inference_engine = InferenceEngine(model_package)
        app.state.before_scans_model = load_before_scans()

        logger.info(
            "Startup validation complete. CardioVanta Core Runtime ready.",
            extra={"model_id": model_package.model_id, "model_version": model_package.model_version},
        )
        if not prediction_availability.current_availability().enabled:
            logger.warning("Predictions are temporarily unavailable: POST /api/v1/predict returns 503 "
                           "(configs/prediction_service.json)")
    except Exception as e:
        logger.error(f"Startup validation failed: {type(e).__name__}: {e}")
        # Fail clearly on startup
        raise RuntimeError(f"Startup validation failed: {e}")

    yield

    logger.info("Shutting down CardioVanta API...")
    model_package = None
    app.state.inference_engine = None

from fastapi.middleware.cors import CORSMiddleware

docs_url = "/docs" if settings.ENABLE_DOCS else None
redoc_url = "/redoc" if settings.ENABLE_DOCS else None
openapi_url = "/openapi.json" if settings.ENABLE_DOCS else None

app = FastAPI(
    title=settings.PROJECT_NAME,
    lifespan=lifespan,
    docs_url=docs_url,
    redoc_url=redoc_url,
    openapi_url=openapi_url,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    expose_headers=["X-Explanation-Token"],
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],  # PATCH/DELETE: feedback update and withdrawal
    allow_headers=["*"],
)
app.add_middleware(MonitoringMiddleware)
app.add_middleware(WorkspaceBodyLimit)

@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request: Request, exc: RequestValidationError):
    req_id = getattr(request.state, "request_id", None)

    # Strip sensitive raw input to avoid logging or returning clinical data
    sanitized_errors = []
    for err in exc.errors():
        err_copy = err.copy()
        err_copy.pop("input", None)
        err_copy.pop("ctx", None)
        sanitized_errors.append(err_copy)

    logger.error("Validation error", extra={
        "request_id": req_id,
        "status_code": 422,
        "endpoint": request.url.path,
        "errors": sanitized_errors
    })
    return JSONResponse(
        status_code=422,
        content={"detail": sanitized_errors},
    )

@app.exception_handler(HTTPException)
async def http_exception_handler(request: Request, exc: HTTPException):
    req_id = getattr(request.state, "request_id", None)
    logger.error(f"HTTP exception: {exc.detail}", extra={
        "request_id": req_id,
        "status_code": exc.status_code,
        "endpoint": request.url.path
    })
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail},
        headers=exc.headers,
    )

@app.exception_handler(prediction_availability.PredictionsUnavailableError)
async def predictions_unavailable_handler(request: Request, exc: prediction_availability.PredictionsUnavailableError):
    # No request body or input values are logged (the request is refused before it is parsed).
    logger.warning("Prediction request refused: predictions temporarily unavailable", extra={
        "event_type": "prediction_refused",
        "request_id": getattr(request.state, "request_id", None),
        "status_code": 503,
        "endpoint": request.url.path,
    })
    return JSONResponse(
        status_code=503,
        content=prediction_availability.unavailable_body(exc.notice),
        headers={"Cache-Control": "no-store"},
    )

app.include_router(predict.router, prefix="/api/v1", tags=["predict"])
app.include_router(ecg_beats.router, prefix="/api/v1", tags=["ecg"])
app.include_router(heart_facts.router, prefix="/api/v1", tags=["maya"])
app.include_router(pulse.router, prefix="/api/v1", tags=["pulse"])
app.include_router(research.router, prefix="/api/v1", tags=["research"])
app.include_router(feedback.router, prefix="/api/v1", tags=["feedback"])

@app.get("/api/v1/health")
def health_check():
    """Readiness of the API and the model package. Does not expose sensitive metadata.

    200 {"status": "ok", "service": "CardioVanta"} is unchanged: Docker HEALTHCHECK and the smoke tests rely on it,
    and it means the API answered and the model package is loaded. When the API answers but the model is not
    loaded, the 503 body says so explicitly, so /platform-status can report "backend available, model unavailable".
    """
    if model_package is None:
        return JSONResponse(status_code=503, headers={"Cache-Control": "no-store"}, content={
            "detail": "Service Unavailable: Model package not loaded",
            "service": "CardioVanta",
            "status": "model_unavailable",
        })
    return {"status": "ok", "service": "CardioVanta"}

app.include_router(ai_explanation.router, prefix="/api/v1", tags=["ai"])
app.include_router(accounts.router, prefix="/api/v1", tags=["accounts"])
app.include_router(oauth.router, prefix="/api/v1", tags=["accounts"])
app.include_router(imports.router, prefix="/api/v1", tags=["research imports"])
app.include_router(realtime.router, prefix="/api/v1", tags=["realtime"])
app.include_router(payments.router, prefix="/api/v1", tags=["support"])
app.include_router(maintenance.router, prefix="/api/v1", tags=["maintenance"])

"""
Anonymous explanation feedback: create, read, update and delete MongoDB documents.

    POST   /api/v1/feedback            201 Created + Location, returns a one-time edit token
    GET    /api/v1/feedback/summary    200, counts per section (aggregation pipeline)
    GET    /api/v1/feedback/{id}       200, or 404
    PATCH  /api/v1/feedback/{id}       200; needs X-Edit-Token (401 missing, 403 wrong), 404
    DELETE /api/v1/feedback/{id}       204; needs X-Edit-Token (401 missing, 403 wrong), 404

503 when MongoDB is not configured or unreachable. No personal or clinical data is accepted: the request models
forbid any field outside the schema.

Abuse protection (CV-06): writes are rate-limited per client through the shared Redis limiter, so the limits hold
across serverless instances (429 with Retry-After; 503 if the limiter is unavailable: limits fail closed). Bodies are
capped before parsing (WorkspaceBodyLimit). Every vote and its events carry expires_at, FEEDBACK_RETENTION_DAYS after
submission, and a TTL index removes them (docs/privacy.md).
"""
import logging
from typing import Any, Callable, Literal, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, Response, status as http_status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from backend.app.core.config import MissingSecretError, settings
from backend.app.db import mongo
from backend.app.db.mongo_setup import EVENTS
from backend.app.auth.security import require_roles
from backend.app.services import shared

logger = logging.getLogger(__name__)
router = APIRouter()

Section = Literal["summary", "why", "audit"]
NOT_CONFIGURED = "feedback_store_not_configured"
MAX_EDIT_TOKEN_LENGTH = 128  # issued tokens are 32 characters; anything far longer is not one of ours
UNAVAILABLE = "feedback_store_unavailable"


class FeedbackCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    helpful: bool
    section: Section
    model_version: str = Field(pattern=r"^\d+\.\d+\.\d+$", max_length=20)


class FeedbackUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    helpful: Optional[bool] = None
    section: Optional[Section] = None


def _error(status_code: int, detail: str, code: Optional[str] = None) -> JSONResponse:
    body = {"detail": detail}
    if code:
        body["code"] = code
    headers = {"Cache-Control": "no-store"}
    if status_code == http_status.HTTP_503_SERVICE_UNAVAILABLE:
        headers["Retry-After"] = "60"
    return JSONResponse(status_code=status_code, content=body, headers=headers)


def _with_store(action: Callable[[Any], Any]) -> Any:
    """Run an action against the collection, mapping configuration and connection failures to 503."""
    from pymongo.errors import PyMongoError

    try:
        return action(mongo.collection())
    except MissingSecretError:
        logger.warning("Feedback requested but MONGODB_URI is not configured")
        return _error(http_status.HTTP_503_SERVICE_UNAVAILABLE, "The feedback store is not configured.", NOT_CONFIGURED)
    except PyMongoError as e:
        logger.error("Feedback store unavailable (%s)", type(e).__name__)
        return _error(http_status.HTTP_503_SERVICE_UNAVAILABLE, "The feedback store is temporarily unavailable.", UNAVAILABLE)


def _limit_writes(request: Request, operation: str) -> None:
    """Shared, per-client write limits. The client identity is hashed inside shared.limit and never logged."""
    identity = shared.anonymous_id(request)
    try:
        if operation == "create":
            shared.limit("feedback-create-minute", identity, settings.FEEDBACK_CREATE_PER_MINUTE, 60)
            shared.limit("feedback-create-hour", identity, settings.FEEDBACK_CREATE_PER_HOUR, 3600)
        else:
            shared.limit("feedback-change-hour", identity, settings.FEEDBACK_CHANGE_PER_HOUR, 3600)
    except HTTPException as refused:
        # Counts for monitoring only: no client address, feedback id, token or content.
        logger.warning("Feedback write refused", extra={
            "event_type": "feedback_rate_limited" if refused.status_code == 429 else "feedback_limiter_unavailable",
            "operation": operation, "status_code": refused.status_code})
        raise


def _object_id(feedback_id: str) -> Optional[Any]:
    from bson import ObjectId

    return ObjectId(feedback_id) if ObjectId.is_valid(feedback_id) else None


def _authorise(col: Any, feedback_id: str, token: Optional[str]) -> Any:
    """The stored document, or an error response: 404 unknown id, 401 no token, 403 wrong token."""
    oid = _object_id(feedback_id)
    doc = col.find_one({"_id": oid}) if oid is not None else None
    if doc is None:
        return _error(http_status.HTTP_404_NOT_FOUND, "Feedback not found.")
    if not token:
        return _error(http_status.HTTP_401_UNAUTHORIZED, "An X-Edit-Token header is required to change feedback.")
    if len(token) > MAX_EDIT_TOKEN_LENGTH or not mongo.token_matches(token, doc["edit_token_hash"]):
        return _error(http_status.HTTP_403_FORBIDDEN, "The edit token does not match this feedback.")
    return doc


@router.post("/feedback", status_code=http_status.HTTP_201_CREATED)
def create_feedback(payload: FeedbackCreate, request: Request, response: Response):
    def action(col):
        _limit_writes(request, "create")
        token, digest = mongo.new_edit_token()
        stamp = mongo.now()
        expires = mongo.expiry(stamp)
        doc = {**payload.model_dump(), "created_at": stamp, "updated_at": stamp, "edit_token_hash": digest,
               "metadata": {"surface": "assessment", "schema_version": 1}, "expires_at": expires}
        with col.database.client.start_session() as session, session.start_transaction():
            doc["_id"] = col.insert_one(doc, session=session).inserted_id
            col.database[EVENTS].insert_one({"feedback_id": doc["_id"], "action": "created",
                                             "fields": [], "created_at": stamp, "expires_at": expires}, session=session)
        body = {**mongo.public_view(doc), "edit_token": token}
        return JSONResponse(status_code=http_status.HTTP_201_CREATED, content=body,
                            headers={"Location": f"/api/v1/feedback/{doc['_id']}", "Cache-Control": "no-store"})

    return _with_store(action)


@router.get("/feedback/summary", status_code=http_status.HTTP_200_OK)
def feedback_summary(section: Optional[Section] = Query(default=None)):
    def action(col):
        pipeline = ([{"$match": {"section": section}}] if section is not None else []) + [
            {"$group": {"_id": "$section", "total": {"$sum": 1},
                        "helpful": {"$sum": {"$cond": ["$helpful", 1, 0]}}}},
            {"$sort": {"_id": 1}},
        ]
        sections = [{"section": row["_id"], "total": row["total"], "helpful": row["helpful"]}
                    for row in col.aggregate(pipeline)]
        return {"sections": sections, "total": sum(s["total"] for s in sections)}

    return _with_store(action)


@router.get("/research/feedback", status_code=http_status.HTTP_200_OK)
def research_feedback(section: Optional[Section] = None,
                      model_version: Optional[str] = Query(default=None, pattern=r"^\d+\.\d+\.\d+$", max_length=20),
                      user=Depends(require_roles("researcher", "admin"))):
    if (section is None) == (model_version is None):
        return _error(http_status.HTTP_422_UNPROCESSABLE_CONTENT, "Choose exactly one filter: section or model_version.")
    def action(col):
        query = {"section": section} if section is not None else {"model_version": model_version}
        return {"feedback": [mongo.public_view(doc) for doc in col.find(query).sort("created_at", -1).limit(50)]}
    return _with_store(action)


@router.get("/research/feedback/{feedback_id}/events", status_code=http_status.HTTP_200_OK)
def research_feedback_events(feedback_id: str, user=Depends(require_roles("researcher", "admin"))):
    def action(col):
        oid = _object_id(feedback_id)
        if oid is None or col.find_one({"_id": oid}) is None:
            return _error(http_status.HTTP_404_NOT_FOUND, "Feedback not found.")
        events = col.database[EVENTS].find({"feedback_id": oid}).sort("created_at", -1).limit(50)
        return {"events": [{"action": e["action"], "fields": e["fields"], "created_at": e["created_at"].isoformat()} for e in events]}
    return _with_store(action)


@router.get("/feedback/{feedback_id}", status_code=http_status.HTTP_200_OK)
def read_feedback(feedback_id: str):
    def action(col):
        oid = _object_id(feedback_id)
        doc = col.find_one({"_id": oid}) if oid is not None else None
        if doc is None:
            return _error(http_status.HTTP_404_NOT_FOUND, "Feedback not found.")
        return mongo.public_view(doc)

    return _with_store(action)


@router.patch("/feedback/{feedback_id}", status_code=http_status.HTTP_200_OK)
def update_feedback(feedback_id: str, payload: FeedbackUpdate, request: Request,
                    x_edit_token: Optional[str] = Header(default=None)):
    changes = payload.model_dump(exclude_none=True)
    if not changes:
        return _error(http_status.HTTP_422_UNPROCESSABLE_CONTENT, "Provide at least one of: helpful, section.")

    def action(col):
        _limit_writes(request, "change")
        doc = _authorise(col, feedback_id, x_edit_token)
        if isinstance(doc, JSONResponse):
            return doc
        changes["updated_at"] = mongo.now()
        with col.database.client.start_session() as session, session.start_transaction():
            updated = col.find_one_and_update({"_id": doc["_id"]}, {"$set": changes}, return_document=True, session=session)
            if updated is None:
                return _error(http_status.HTTP_404_NOT_FOUND, "Feedback not found.")
            # An edit never extends retention: the event expires with the vote it describes.
            col.database[EVENTS].insert_one({"feedback_id": doc["_id"], "action": "updated",
                                             "fields": sorted(set(changes)-{"updated_at"}), "created_at": changes["updated_at"],
                                             "expires_at": doc.get("expires_at") or mongo.expiry(doc["created_at"])}, session=session)
        return mongo.public_view(updated)

    return _with_store(action)


@router.delete("/feedback/{feedback_id}", status_code=http_status.HTTP_204_NO_CONTENT)
def delete_feedback(feedback_id: str, request: Request, x_edit_token: Optional[str] = Header(default=None)):
    def action(col):
        _limit_writes(request, "change")
        doc = _authorise(col, feedback_id, x_edit_token)
        if isinstance(doc, JSONResponse):
            return doc
        with col.database.client.start_session() as session, session.start_transaction():
            col.delete_one({"_id": doc["_id"]}, session=session)
            col.database[EVENTS].delete_many({"feedback_id": doc["_id"]}, session=session)
        return Response(status_code=http_status.HTTP_204_NO_CONTENT)

    return _with_store(action)

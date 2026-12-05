"""Idempotent Mongo validators/indexes. Run before serving feedback writes (replica set required).

Retention (CV-06): every vote and every audit event carries expires_at, FEEDBACK_RETENTION_DAYS after the vote was
submitted, and a TTL index (expireAfterSeconds=0) removes the document once that time has passed. MongoDB's TTL
monitor runs roughly once a minute, so deletion follows the expiry time closely but not to the second. Running setup
again re-derives expires_at from created_at, so a changed FEEDBACK_RETENTION_DAYS applies to existing records too.
"""
from backend.app.db import mongo

EVENTS = "feedback_events"
TTL_INDEX = "expires_at_ttl"
FEEDBACK_SCHEMA = {
    "bsonType": "object", "additionalProperties": False,
    "required": ["helpful", "section", "model_version", "created_at", "updated_at", "edit_token_hash", "metadata",
                 "expires_at"],
    "properties": {
        "_id": {"bsonType": "objectId"}, "helpful": {"bsonType": "bool"},
        "section": {"enum": ["summary", "why", "audit"]},
        "model_version": {"bsonType": "string", "pattern": r"^\d+\.\d+\.\d+$", "maxLength": 20},
        "created_at": {"bsonType": "date"}, "updated_at": {"bsonType": "date"}, "expires_at": {"bsonType": "date"},
        "edit_token_hash": {"bsonType": "string", "pattern": "^[a-f0-9]{64}$"},
        "metadata": {"bsonType": "object", "additionalProperties": False,
                     "required": ["surface", "schema_version"], "properties": {
                         "surface": {"enum": ["assessment"]}, "schema_version": {"enum": [1]}}},
    },
}
EVENT_SCHEMA = {
    "bsonType": "object", "additionalProperties": False,
    "required": ["feedback_id", "action", "fields", "created_at", "expires_at"],
    "properties": {
        "_id": {"bsonType": "objectId"}, "feedback_id": {"bsonType": "objectId"},
        "action": {"enum": ["created", "updated"]}, "created_at": {"bsonType": "date"},
        "expires_at": {"bsonType": "date"},
        "fields": {"bsonType": "array", "maxItems": 2, "uniqueItems": True,
                   "items": {"enum": ["helpful", "section"]}},
    },
}


def _apply_retention(db, retention_days: int) -> None:
    """Set expires_at on existing records: votes from their own created_at, events from their parent vote, so an
    audit event never outlives the vote it describes. Orphaned events fall back to their own created_at."""
    days = {"$dateAdd": {"startDate": "$created_at", "unit": "day", "amount": retention_days}}
    db[mongo.COLLECTION].update_many({}, [{"$set": {"expires_at": days}}])
    for parent in db[mongo.COLLECTION].find({}, {"expires_at": 1}):
        db[EVENTS].update_many({"feedback_id": parent["_id"]}, {"$set": {"expires_at": parent["expires_at"]}})
    parents = db[mongo.COLLECTION].distinct("_id")
    db[EVENTS].update_many({"feedback_id": {"$nin": parents}}, [{"$set": {"expires_at": days}}])


def setup(cfg=None):
    from backend.app.core.config import settings

    db = mongo.collection(cfg).database
    schemas = ((mongo.COLLECTION, FEEDBACK_SCHEMA), (EVENTS, EVENT_SCHEMA))
    for name, schema in schemas:
        if name not in db.list_collection_names():
            db.create_collection(name)
        # Warn-only while existing documents are brought up to the new schema; strict again below.
        db.command("collMod", name, validator={"$jsonSchema": schema}, validationLevel="strict", validationAction="warn")

    # Existing valid feedback gains bounded non-sensitive metadata, and every record gains its expiry.
    db[mongo.COLLECTION].update_many({"metadata": {"$exists": False}},
                                     {"$set": {"metadata": {"surface": "assessment", "schema_version": 1}}})
    _apply_retention(db, (cfg or settings).FEEDBACK_RETENTION_DAYS)

    for name, schema in schemas:
        invalid = db[name].count_documents({"$nor": [{"$jsonSchema": schema}]})
        if invalid:
            raise RuntimeError(f"Existing {name} documents violate the schema; review them before enabling strict "
                               "validation.")
        db.command("collMod", name, validator={"$jsonSchema": schema}, validationLevel="strict", validationAction="error")

    db[mongo.COLLECTION].create_index([("section", 1), ("created_at", -1)], name="feedback_section_created")
    db[mongo.COLLECTION].create_index([("model_version", 1), ("created_at", -1)], name="feedback_version_created")
    db[EVENTS].create_index([("feedback_id", 1), ("created_at", -1)], name="events_parent_created")
    for name, _ in schemas:
        db[name].create_index([("expires_at", 1)], name=TTL_INDEX, expireAfterSeconds=0)


if __name__ == "__main__":
    setup()
    print("MongoDB validators, indexes and retention are ready.")

from datetime import datetime, timezone
from typing import Any, Dict, Optional

from pymongo import MongoClient

from app.config import settings

_client: Optional[MongoClient] = None


def _get_client() -> MongoClient:
    global _client
    if _client is None:
        _client = MongoClient(
            settings.MONGO_URL,
            serverSelectionTimeoutMS=300,
            connectTimeoutMS=300,
            socketTimeoutMS=300,
        )
    return _client


def check_mongo_health() -> str:
    """Ping MongoDB with a short timeout and return connection status."""
    try:
        client = _get_client()
        client.admin.command("ping")
        return "connected"
    except Exception as exc:
        return f"unavailable ({type(exc).__name__})"


def log_detection_event(event: Dict[str, Any]) -> bool:
    """
    Persist rich AI detection telemetry (bboxes, top-5 predictions) in MongoDB
    when MongoDB is available. Fails gracefully without interrupting primary
    PostgreSQL sighting storage.
    """
    try:
        client = _get_client()
        db = client["wildlife_mongo_db"]
        doc = {
            **event,
            "logged_at": datetime.now(timezone.utc),
        }
        db["detection_logs"].insert_one(doc)
        return True
    except Exception:
        return False

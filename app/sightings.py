import csv
import io
import os
import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional, Tuple

import cv2
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ai_engines.health_calculator import calculate_ecosystem_health
from app import models, schemas
from app.ai_engine import detect_species
from app.audio_engine import detect_audio
from app.auth import get_current_user, get_optional_user
from app.config import settings
from app.database import get_db
from app.mongo import log_detection_event


# ============================================================
# ROUTER
# ============================================================

router = APIRouter(prefix="/sightings", tags=["Sightings"])


# ============================================================
# UPLOAD DIRECTORIES & VALIDATION CONSTANTS
# ============================================================

BASE_DIR = Path(__file__).resolve().parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
IMAGE_DIR = UPLOAD_DIR / "images"
AUDIO_DIR = UPLOAD_DIR / "audio"

IMAGE_DIR.mkdir(parents=True, exist_ok=True)
AUDIO_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_IMAGE_TYPES = {
    "image/jpeg", "image/jpg", "image/png", "image/webp", "image/bmp", "image/tiff", "image/avif"
}
ALLOWED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tiff", ".tif", ".avif"}

ALLOWED_AUDIO_TYPES = {
    "audio/wav", "audio/x-wav", "audio/wave", "audio/mpeg", "audio/mp3", "audio/ogg", "audio/flac", "audio/x-flac"
}
ALLOWED_AUDIO_EXTS = {".wav", ".mp3", ".ogg", ".flac"}

MAX_SIZE_BYTES = settings.UPLOAD_MAX_SIZE_MB * 1024 * 1024

PRIORITY_SPECIES = {"Elephant", "Lion", "Leopard", "Giraffe", "Rhinoceros", "Tiger", "Gorilla", "Chimpanzee"}


# ============================================================
# SHARED HELPERS
# ============================================================

def _unique_filename(original: str, fallback: str) -> str:
    """Add a UUID suffix to prevent filename collisions and sanitize path."""
    safe_name = os.path.basename(original or fallback)
    name, ext = os.path.splitext(safe_name)
    if not ext:
        _, ext = os.path.splitext(fallback)
    return f"{name}_{uuid.uuid4().hex[:8]}{ext.lower()}"


def _to_relative_upload_url(path: Path) -> str:
    """Convert an absolute path inside uploads/ to a portable forward-slash relative path."""
    return path.relative_to(BASE_DIR).as_posix()


def _validate_coordinates(latitude: Optional[float], longitude: Optional[float]) -> None:
    if latitude is not None and not (-90.0 <= latitude <= 90.0):
        raise HTTPException(
            status_code=422,
            detail="Latitude must be between -90 and 90 degrees.",
        )
    if longitude is not None and not (-180.0 <= longitude <= 180.0):
        raise HTTPException(
            status_code=422,
            detail="Longitude must be between -180 and 180 degrees.",
        )


async def _read_and_validate_upload(
    file: UploadFile,
    kind: str,
) -> bytes:
    """Read upload bytes and validate non-empty, size limit, and MIME/extension."""
    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    if len(file_bytes) > MAX_SIZE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Maximum allowed size is {settings.UPLOAD_MAX_SIZE_MB} MB.",
        )

    content_type = (file.content_type or "").lower()
    ext = os.path.splitext(file.filename or "")[1].lower()

    if kind == "image":
        valid_mime = content_type in ALLOWED_IMAGE_TYPES or content_type.startswith("image/")
        valid_ext = ext in ALLOWED_IMAGE_EXTS
        if not valid_mime and not (content_type in ("", "application/octet-stream") and valid_ext):
            raise HTTPException(
                status_code=415,
                detail=f"Invalid image type ({content_type or ext or 'unknown'}). Allowed: JPEG, PNG, WebP, BMP.",
            )
    elif kind == "audio":
        valid_mime = content_type in ALLOWED_AUDIO_TYPES or content_type.startswith("audio/")
        valid_ext = ext in ALLOWED_AUDIO_EXTS
        if not valid_mime and not (content_type in ("", "application/octet-stream") and valid_ext):
            raise HTTPException(
                status_code=415,
                detail=f"Invalid audio type ({content_type or ext or 'unknown'}). Allowed: WAV, MP3, OGG, FLAC.",
            )

    return file_bytes


def _save_and_detect_image(
    file_bytes: bytes,
    filename: Optional[str],
) -> Tuple[List[dict], str, Optional[str], Optional[str], float]:
    """Run YOLOv8 inference, persist original + annotated images, and return summary."""
    try:
        detections, annotated_image = detect_species(file_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Image detection error: {exc}")

    unique_name = _unique_filename(filename or "image.jpg", "image.jpg")
    orig_abs = IMAGE_DIR / unique_name
    ann_abs = IMAGE_DIR / f"annotated_{unique_name}"

    # Force .jpg fallback if OpenCV cannot encode exotic extension like .avif
    if ann_abs.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp", ".bmp"}:
        ann_abs = ann_abs.with_suffix(".jpg")

    try:
        orig_abs.write_bytes(file_bytes)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not save image: {exc}")

    annotated_rel: Optional[str] = None
    try:
        annotated_bgr = cv2.cvtColor(annotated_image, cv2.COLOR_RGB2BGR)
        if cv2.imwrite(str(ann_abs), annotated_bgr):
            annotated_rel = _to_relative_upload_url(ann_abs)
    except Exception as exc:
        print(f"Warning: could not save annotated image: {exc}")

    if detections:
        species_str = ", ".join(d["species"] for d in detections)
        best_conf = max(d["confidence"] for d in detections)
    else:
        species_str = "Unknown"
        best_conf = 0.0

    return detections, _to_relative_upload_url(orig_abs), annotated_rel, species_str, best_conf


def _save_and_detect_audio(
    file_bytes: bytes,
    filename: Optional[str],
) -> Tuple[dict, str]:
    """Run Keras audio classification, save audio file, and return result + relative path."""
    try:
        audio_result = detect_audio(file_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Audio detection error: {exc}")

    unique_name = _unique_filename(filename or "audio.wav", "audio.wav")
    audio_abs = AUDIO_DIR / unique_name
    try:
        audio_abs.write_bytes(file_bytes)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Could not save audio: {exc}")

    return audio_result, _to_relative_upload_url(audio_abs)


def _persist_sighting(
    db: Session,
    *,
    species: Optional[str],
    confidence: Optional[float],
    detection_type: str,
    file_path: str,
    annotated_path: Optional[str],
    latitude: Optional[float],
    longitude: Optional[float],
    location_name: Optional[str],
    notes: Optional[str],
    user_id: Optional[int],
) -> models.Sighting:
    try:
        sighting = models.Sighting(
            species=species,
            confidence=float(confidence) if confidence is not None else None,
            detection_type=detection_type,
            file_path=file_path,
            annotated_path=annotated_path,
            latitude=latitude,
            longitude=longitude,
            location_name=location_name,
            notes=notes,
            user_id=user_id,
        )
        db.add(sighting)
        db.commit()
        db.refresh(sighting)
        return sighting
    except Exception as exc:
        db.rollback()
        for rel in (file_path, annotated_path):
            if rel:
                p = BASE_DIR / rel
                if p.exists():
                    try:
                        p.unlink()
                    except Exception:
                        pass
        raise HTTPException(status_code=500, detail=f"Database error: {exc}")


def _apply_sighting_filters(
    query,
    *,
    species: Optional[str] = None,
    detection_type: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    min_confidence: Optional[float] = None,
    search: Optional[str] = None,
):
    if species:
        query = query.filter(models.Sighting.species.ilike(f"%{species}%"))

    if detection_type in ("image", "audio"):
        query = query.filter(models.Sighting.detection_type == detection_type)

    if min_confidence is not None:
        query = query.filter(models.Sighting.confidence >= min_confidence)

    if search:
        pattern = f"%{search}%"
        query = query.filter(
            or_(
                models.Sighting.species.ilike(pattern),
                models.Sighting.location_name.ilike(pattern),
                models.Sighting.notes.ilike(pattern),
            )
        )

    if date_from:
        try:
            dt_from = datetime.strptime(date_from, "%Y-%m-%d").replace(tzinfo=timezone.utc)
            query = query.filter(models.Sighting.timestamp >= dt_from)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date_from format. Use YYYY-MM-DD.")

    if date_to:
        try:
            dt_to = datetime.strptime(date_to, "%Y-%m-%d").replace(tzinfo=timezone.utc) + timedelta(days=1)
            query = query.filter(models.Sighting.timestamp < dt_to)
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid date_to format. Use YYYY-MM-DD.")

    return query


# ============================================================
# ENDPOINT: UPLOAD IMAGE OR AUDIO -> DETECT -> SAVE SIGHTING
# ============================================================

@router.post(
    "/upload",
    response_model=schemas.SightingResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload image or audio and auto-detect species",
)
async def upload_sighting_file(
    detection_type: str = Form(...),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    location_name: Optional[str] = Form(None),
    notes: Optional[str] = Form(None),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: Optional[models.User] = Depends(get_optional_user),
):
    if detection_type not in ("image", "audio"):
        raise HTTPException(status_code=400, detail="detection_type must be 'image' or 'audio'.")

    _validate_coordinates(latitude, longitude)
    file_bytes = await _read_and_validate_upload(file, detection_type)
    user_id = current_user.id if current_user else None

    if detection_type == "image":
        detections, orig_rel, ann_rel, final_species, final_conf = _save_and_detect_image(
            file_bytes, file.filename
        )
        sighting = _persist_sighting(
            db,
            species=final_species,
            confidence=final_conf,
            detection_type="image",
            file_path=orig_rel,
            annotated_path=ann_rel,
            latitude=latitude,
            longitude=longitude,
            location_name=location_name,
            notes=notes,
            user_id=user_id,
        )
        log_detection_event({
            "sighting_id": sighting.id,
            "detection_type": "image",
            "detections": detections,
            "user_id": user_id,
        })
        return sighting

    audio_result, audio_rel = _save_and_detect_audio(file_bytes, file.filename)
    sighting = _persist_sighting(
        db,
        species=audio_result["species"],
        confidence=audio_result["confidence"],
        detection_type="audio",
        file_path=audio_rel,
        annotated_path=None,
        latitude=latitude,
        longitude=longitude,
        location_name=location_name,
        notes=notes,
        user_id=user_id,
    )
    log_detection_event({
        "sighting_id": sighting.id,
        "detection_type": "audio",
        "top_predictions": audio_result["top_predictions"],
        "user_id": user_id,
    })
    return sighting


# ============================================================
# ENDPOINT: DETECT IMAGE (rich response + saves to DB)
# ============================================================

@router.post(
    "/detect/image",
    response_model=schemas.ImageDetectionResult,
    summary="Detect species in an image (rich response, saves to DB)",
)
async def detect_image_rich(
    file: UploadFile = File(...),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    location_name: Optional[str] = Form(None),
    notes: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    current_user: Optional[models.User] = Depends(get_optional_user),
):
    _validate_coordinates(latitude, longitude)
    file_bytes = await _read_and_validate_upload(file, "image")
    detections, orig_rel, ann_rel, species_str, best_conf = _save_and_detect_image(
        file_bytes, file.filename
    )
    user_id = current_user.id if current_user else None

    sighting = _persist_sighting(
        db,
        species=species_str,
        confidence=best_conf,
        detection_type="image",
        file_path=orig_rel,
        annotated_path=ann_rel,
        latitude=latitude,
        longitude=longitude,
        location_name=location_name,
        notes=notes,
        user_id=user_id,
    )
    log_detection_event({
        "sighting_id": sighting.id,
        "detection_type": "image",
        "detections": detections,
        "user_id": user_id,
    })

    return schemas.ImageDetectionResult(
        detections=[schemas.DetectionBox(**d) for d in detections],
        annotated_image_url=ann_rel,
        original_image_url=orig_rel,
        sighting_id=sighting.id,
        total_animals=len(detections),
        primary_species=species_str if detections else None,
        primary_confidence=best_conf if detections else None,
    )


# ============================================================
# ENDPOINT: DETECT AUDIO (rich response + saves to DB)
# ============================================================

@router.post(
    "/detect/audio",
    response_model=schemas.AudioDetectionResult,
    summary="Classify wildlife audio (rich response, saves to DB)",
)
async def detect_audio_rich(
    file: UploadFile = File(...),
    latitude: Optional[float] = Form(None),
    longitude: Optional[float] = Form(None),
    location_name: Optional[str] = Form(None),
    notes: Optional[str] = Form(None),
    db: Session = Depends(get_db),
    current_user: Optional[models.User] = Depends(get_optional_user),
):
    _validate_coordinates(latitude, longitude)
    file_bytes = await _read_and_validate_upload(file, "audio")
    audio_result, audio_rel = _save_and_detect_audio(file_bytes, file.filename)
    user_id = current_user.id if current_user else None

    sighting = _persist_sighting(
        db,
        species=audio_result["species"],
        confidence=audio_result["confidence"],
        detection_type="audio",
        file_path=audio_rel,
        annotated_path=None,
        latitude=latitude,
        longitude=longitude,
        location_name=location_name,
        notes=notes,
        user_id=user_id,
    )
    log_detection_event({
        "sighting_id": sighting.id,
        "detection_type": "audio",
        "top_predictions": audio_result["top_predictions"],
        "user_id": user_id,
    })

    return schemas.AudioDetectionResult(
        species=audio_result["species"],
        confidence=audio_result["confidence"],
        class_id=audio_result["class_id"],
        confidence_status=audio_result["confidence_status"],
        top_predictions=[schemas.AudioPrediction(**p) for p in audio_result["top_predictions"]],
        label_note=audio_result["label_note"],
        sighting_id=sighting.id,
    )


# ============================================================
# ENDPOINT: GET ALL SIGHTINGS (with filters)
# ============================================================

@router.get(
    "/",
    response_model=List[schemas.SightingResponse],
    summary="Get all sightings with optional filters",
)
def get_sightings(
    species: Optional[str] = Query(None, description="Filter by species name (partial match)"),
    detection_type: Optional[str] = Query(None, description="Filter by 'image' or 'audio'"),
    date_from: Optional[str] = Query(None, description="Start date (YYYY-MM-DD)"),
    date_to: Optional[str] = Query(None, description="End date (YYYY-MM-DD)"),
    min_confidence: Optional[float] = Query(None, ge=0.0, le=1.0, description="Minimum confidence (0.0 - 1.0)"),
    search: Optional[str] = Query(None, description="Search species, location, or notes"),
    limit: int = Query(100, ge=1, le=1000),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    query = _apply_sighting_filters(
        db.query(models.Sighting),
        species=species,
        detection_type=detection_type,
        date_from=date_from,
        date_to=date_to,
        min_confidence=min_confidence,
        search=search,
    )

    return (
        query
        .order_by(models.Sighting.timestamp.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )


# ============================================================
# NAMED ANALYTICS / MAP / EXPORT ROUTES (before /{sighting_id})
# ============================================================

@router.get(
    "/analysis",
    summary="Get population analysis and species statistics",
)
def population_analysis(db: Session = Depends(get_db)):
    total_sightings = db.query(func.count(models.Sighting.id)).scalar() or 0
    image_count = db.query(func.count(models.Sighting.id)).filter(
        models.Sighting.detection_type == "image"
    ).scalar() or 0
    audio_count = db.query(func.count(models.Sighting.id)).filter(
        models.Sighting.detection_type == "audio"
    ).scalar() or 0

    avg_conf = db.query(func.avg(models.Sighting.confidence)).scalar()
    average_confidence = round(float(avg_conf), 4) if avg_conf else 0.0

    # Split multi-animal comma-joined strings cleanly so each species is counted accurately
    all_species_rows = (
        db.query(models.Sighting.species)
        .filter(models.Sighting.species.isnot(None))
        .filter(models.Sighting.species != "Unknown")
        .all()
    )
    counter = defaultdict(int)
    for (sp_val,) in all_species_rows:
        for part in sp_val.split(","):
            name = part.strip()
            if name and name != "Unknown":
                counter[name] += 1

    species_counts = [
        {"species": sp, "count": cnt}
        for sp, cnt in sorted(counter.items(), key=lambda x: (-x[1], x[0]))
    ]
    most_detected = species_counts[0]["species"] if species_counts else None

    return {
        "total_sightings": total_sightings,
        "image_count": image_count,
        "audio_count": audio_count,
        "average_confidence": average_confidence,
        "most_detected_species": most_detected,
        "unique_species": len(species_counts),
        "species_counts": species_counts,
    }


@router.get(
    "/stats/daily",
    summary="Get daily detection counts (last N days)",
)
def stats_daily(
    days: int = Query(30, ge=7, le=365),
    db: Session = Depends(get_db),
):
    cutoff = datetime.now(timezone.utc) - timedelta(days=days)

    rows = (
        db.query(models.Sighting.timestamp)
        .filter(models.Sighting.timestamp >= cutoff)
        .all()
    )

    date_map = defaultdict(int)
    for (ts,) in rows:
        if ts is not None:
            date_map[ts.strftime("%Y-%m-%d")] += 1

    result = []
    for i in range(days):
        d = (datetime.now(timezone.utc) - timedelta(days=days - 1 - i)).strftime("%Y-%m-%d")
        result.append({"date": d, "count": date_map.get(d, 0)})

    return {"daily_stats": result, "period_days": days}


@router.get(
    "/stats/weekly",
    summary="Get weekly detection counts (last 12 weeks)",
)
def stats_weekly(db: Session = Depends(get_db)):
    cutoff = datetime.now(timezone.utc) - timedelta(weeks=12)

    rows = (
        db.query(models.Sighting.timestamp)
        .filter(models.Sighting.timestamp >= cutoff)
        .all()
    )

    week_map = defaultdict(int)
    for (ts,) in rows:
        if ts is not None:
            week_map[ts.strftime("%Y-W%W")] += 1

    result = [{"week": wk, "count": cnt} for wk, cnt in sorted(week_map.items())]
    return {"weekly_stats": result}


@router.get(
    "/stats/species-by-type",
    summary="Species counts broken down by detection type",
)
def stats_species_by_type(db: Session = Depends(get_db)):
    rows = (
        db.query(
            models.Sighting.species,
            models.Sighting.detection_type,
        )
        .filter(models.Sighting.species.isnot(None))
        .filter(models.Sighting.species != "Unknown")
        .all()
    )

    counts = defaultdict(int)
    for sp_val, det_type in rows:
        for part in sp_val.split(","):
            name = part.strip()
            if name and name != "Unknown":
                counts[(name, det_type)] += 1

    result = [
        {"species": sp, "detection_type": dt, "count": cnt}
        for (sp, dt), cnt in sorted(counts.items(), key=lambda x: (-x[1], x[0][0]))
    ]
    return {"species_by_type": result}


@router.get(
    "/stats/conservation",
    summary="Conservation monitoring indicators derived from recorded sightings",
)
def stats_conservation(db: Session = Depends(get_db)):
    sightings = db.query(models.Sighting).all()
    total = len(sightings)

    species_counter = defaultdict(int)
    priority_hits = 0
    geotagged = 0
    high_conf = 0

    for s in sightings:
        if s.latitude is not None and s.longitude is not None:
            geotagged += 1
        if (s.confidence or 0.0) >= 0.7:
            high_conf += 1
        if s.species and s.species != "Unknown":
            for part in s.species.split(","):
                sp = part.strip()
                if sp and sp != "Unknown":
                    species_counter[sp] += 1
                    if sp in PRIORITY_SPECIES:
                        priority_hits += 1

    unique_species = len(species_counter)
    # Observed diversity relative to 10-species sanctuary baseline (capped at 100)
    diversity_index = min(100.0, (unique_species / 10.0) * 100.0) if total > 0 else 0.0
    detection_quality = (high_conf / total) * 100.0 if total > 0 else 0.0
    geo_coverage = (geotagged / total) * 100.0 if total > 0 else 0.0
    priority_ratio = min(100.0, (priority_hits / max(1, total)) * 100.0) if total > 0 else 0.0

    health = calculate_ecosystem_health(
        species_diversity=diversity_index,
        population_stability=detection_quality,
        habitat_quality=geo_coverage,
        endangered_status=priority_ratio,
        environmental_conditions=detection_quality,
    )

    priority_breakdown = [
        {"species": sp, "sightings": cnt, "priority": sp in PRIORITY_SPECIES}
        for sp, cnt in sorted(species_counter.items(), key=lambda x: -x[1])
    ]

    return {
        "total_sightings": total,
        "unique_species": unique_species,
        "priority_species_detections": priority_hits,
        "geotagged_sightings": geotagged,
        "high_confidence_ratio": round(detection_quality, 1),
        "ecosystem_index": health,
        "species_summary": priority_breakdown,
        "methodology_note": (
            "Weighted screening index computed strictly from recorded detection diversity, "
            "confidence quality, spatial coverage, and IUCN-priority species frequency. "
            "It reflects monitoring activity and does not estimate absolute wildlife population size."
        ),
    }


@router.get(
    "/map",
    response_model=List[schemas.SightingResponse],
    summary="Get all sightings with GPS coordinates for map visualization",
)
def get_geotagged_sightings(db: Session = Depends(get_db)):
    return (
        db.query(models.Sighting)
        .filter(models.Sighting.latitude.isnot(None))
        .filter(models.Sighting.longitude.isnot(None))
        .order_by(models.Sighting.timestamp.desc())
        .limit(500)
        .all()
    )


@router.get(
    "/export/csv",
    summary="Export sightings as a CSV file (respects optional filters)",
)
def export_csv(
    species: Optional[str] = Query(None),
    detection_type: Optional[str] = Query(None),
    date_from: Optional[str] = Query(None),
    date_to: Optional[str] = Query(None),
    min_confidence: Optional[float] = Query(None, ge=0.0, le=1.0),
    search: Optional[str] = Query(None),
    db: Session = Depends(get_db),
):
    query = _apply_sighting_filters(
        db.query(models.Sighting),
        species=species,
        detection_type=detection_type,
        date_from=date_from,
        date_to=date_to,
        min_confidence=min_confidence,
        search=search,
    )
    sightings = query.order_by(models.Sighting.timestamp.desc()).all()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "ID", "Species", "Confidence (%)", "Detection Type",
        "Location Name", "Latitude", "Longitude",
        "Notes", "Timestamp", "File Path"
    ])

    for s in sightings:
        writer.writerow([
            s.id,
            s.species or "",
            f"{(s.confidence or 0) * 100:.1f}",
            s.detection_type,
            s.location_name or "",
            s.latitude if s.latitude is not None else "",
            s.longitude if s.longitude is not None else "",
            s.notes or "",
            s.timestamp.strftime("%Y-%m-%d %H:%M:%S") if s.timestamp else "",
            s.file_path or "",
        ])

    output.seek(0)
    filename = f"wildlife_sightings_{datetime.now().strftime('%Y%m%d_%H%M%S')}.csv"

    return StreamingResponse(
        io.BytesIO(output.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.post(
    "/manual",
    response_model=schemas.SightingResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a sighting record manually (requires authentication)",
)
def create_sighting_manual(
    sighting: schemas.SightingCreate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    return _persist_sighting(
        db,
        species=sighting.species,
        confidence=sighting.confidence,
        detection_type=sighting.detection_type,
        file_path=sighting.file_path,
        annotated_path=sighting.annotated_path,
        latitude=sighting.latitude,
        longitude=sighting.longitude,
        location_name=sighting.location_name,
        notes=sighting.notes,
        user_id=current_user.id,
    )


# ============================================================
# WILDCARD SIGHTING BY ID & DELETE (MUST BE LAST)
# ============================================================

@router.get(
    "/{sighting_id}",
    response_model=schemas.SightingResponse,
    summary="Get a single sighting by ID",
)
def get_sighting(sighting_id: int, db: Session = Depends(get_db)):
    sighting = db.query(models.Sighting).filter(models.Sighting.id == sighting_id).first()
    if not sighting:
        raise HTTPException(status_code=404, detail="Sighting not found.")
    return sighting


@router.delete(
    "/{sighting_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a sighting and its associated files (requires authentication)",
)
def delete_sighting(
    sighting_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    sighting = db.query(models.Sighting).filter(models.Sighting.id == sighting_id).first()
    if not sighting:
        raise HTTPException(status_code=404, detail="Sighting not found.")

    if (
        current_user.role not in ("admin", "ranger")
        and sighting.user_id is not None
        and sighting.user_id != current_user.id
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete your own sightings unless you are an admin or ranger.",
        )

    for rel in (sighting.file_path, sighting.annotated_path):
        if rel:
            file_abs = BASE_DIR / rel if not os.path.isabs(rel) else Path(rel)
            if file_abs.exists():
                try:
                    file_abs.unlink()
                except Exception:
                    pass

    db.delete(sighting)
    db.commit()
    return None

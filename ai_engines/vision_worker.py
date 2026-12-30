from fastapi import APIRouter, File, HTTPException, UploadFile
from app.ai_engine import detect_species

router = APIRouter(prefix="/ai/vision", tags=["AI Vision Engine"])

ENDANGERED_SPECIES = {"Elephant", "Lion", "Leopard", "Giraffe", "Rhinoceros", "Tiger"}


@router.post("/analyze-image/")
async def analyze_camera_trap(file: UploadFile = File(...)):
    """Run real YOLOv8 inference on a camera-trap image without mocking."""
    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")

    try:
        detections, _ = detect_species(file_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Inference failed: {exc}")

    primary = max(detections, key=lambda d: d["confidence"]) if detections else None

    return {
        "filename": file.filename,
        "species_classification": primary["species"] if primary else "Unknown",
        "confidence_score": primary["confidence"] if primary else 0.0,
        "count": len(detections),
        "is_endangered": any(d["species"] in ENDANGERED_SPECIES for d in detections),
        "bounding_boxes": [
            {"label": d["species"], "confidence": d["confidence"], "box": d["bbox"]}
            for d in detections
        ],
    }

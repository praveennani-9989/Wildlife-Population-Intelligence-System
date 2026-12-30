import io
from pathlib import Path

import cv2
from PIL import Image
from ultralytics import YOLO

# ============================================================
# MODEL CONFIGURATION
# ============================================================

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_PATH = BASE_DIR / "models" / "best.pt"
CONFIDENCE_THRESHOLD = 0.40

model = None


# ============================================================
# LOAD MODEL (singleton — loaded once at startup)
# ============================================================

def load_model():
    global model
    if model is not None:
        return model

    if not MODEL_PATH.exists():
        raise FileNotFoundError(
            f"YOLOv8 model not found at: {MODEL_PATH}\n"
            "Expected: models/best.pt"
        )

    print(f"Loading YOLOv8 wildlife detection model from {MODEL_PATH}…")
    model = YOLO(str(MODEL_PATH))
    print(f"YOLOv8 model loaded. Classes: {list(model.names.values())}")
    return model


# ============================================================
# DETECT SPECIES
# ============================================================

def detect_species(image_bytes: bytes):
    """
    Run YOLOv8 inference on the uploaded image bytes.

    Returns
    -------
    detections : list[dict]
        Each dict contains 'species', 'confidence', 'bbox' (x1, y1, x2, y2).
    annotated_image : np.ndarray (RGB, uint8)
        Image with bounding boxes drawn by YOLO.
    """
    global model
    if model is None:
        load_model()

    if not image_bytes:
        raise ValueError("Image bytes are empty.")

    # Decode bytes -> PIL RGB
    try:
        pil_image = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    except Exception as e:
        raise ValueError(f"Could not decode image: {e}")

    # Run inference
    results = model.predict(
        source=pil_image,
        conf=CONFIDENCE_THRESHOLD,
        verbose=False,
        save=False,
    )

    if not results:
        raise RuntimeError("YOLO returned no results.")

    result = results[0]

    detections = []
    if result.boxes is not None:
        for box in result.boxes:
            class_id = int(box.cls[0])
            confidence = float(box.conf[0])
            x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
            detections.append({
                "species": model.names[class_id],
                "confidence": round(confidence, 4),
                "bbox": [x1, y1, x2, y2],
            })

    # YOLO produces BGR annotated image — convert to RGB for saving
    annotated_bgr = result.plot()
    annotated_rgb = cv2.cvtColor(annotated_bgr, cv2.COLOR_BGR2RGB)

    return detections, annotated_rgb

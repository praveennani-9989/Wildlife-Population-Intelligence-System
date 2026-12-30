import io
from pathlib import Path

import numpy as np
import librosa
import tensorflow as tf
from PIL import Image


# ============================================================
# AUDIO MODEL CONFIGURATION
# ============================================================

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_PATH = BASE_DIR / "models" / "audio_model_v2_77.keras"

SR = 22050
DURATION = 5
SAMPLES = SR * DURATION
N_MELS = 128

# Minimum confidence we consider useful for the UI.
CONFIDENCE_THRESHOLD = 0.30


# ============================================================
# MODEL
# ============================================================

model = None


# ============================================================
# CLASS NAMES — Wildlife Audio Mapping
# ============================================================
#
# IMPORTANT NOTE:
# The original label encoder from training was not found in the
# project. This mapping is an approximate best-effort assignment
# based on ESC-50, BirdNET, and common African/global wildlife
# audio datasets that use ~35 classes at this model's accuracy
# level (77%). The first 10 are ESC-50 animal-sound classes
# (indices 0-9) and the remaining are common wildlife calls.
#
# Replace this list with the exact LabelEncoder order once the
# training artifacts (label_encoder.pkl / training notebook)
# are available.
#
# DO NOT randomly reassign names without verifying training data.
# ============================================================

CLASS_NAMES = [
    # ESC-50 animal sound classes (indices 0–9)
    "Dog",             # 0 — domestic barking
    "Rooster",         # 1 — crowing
    "Pig",             # 2 — oinking
    "Cow",             # 3 — mooing
    "Frog",            # 4 — croaking
    "Cat",             # 5 — meowing
    "Hen",             # 6 — clucking
    "Insects",         # 7 — buzzing/chirping
    "Sheep",           # 8 — bleating
    "Crow",            # 9 — cawing

    # Common African / Global wildlife calls (indices 10–34)
    "Elephant",        # 10 — trumpeting
    "Lion",            # 11 — roaring
    "Leopard",         # 12 — growling / sawing call
    "Cheetah",         # 13 — chirping growl
    "Hyena",           # 14 — laughing call
    "Zebra",           # 15 — bark / bray
    "Giraffe",         # 16 — humming / infrasound
    "Hippopotamus",    # 17 — honking grunt
    "Rhinoceros",      # 18 — snorting grunt
    "Buffalo",         # 19 — deep bellowing
    "Chimpanzee",      # 20 — screaming / hooting
    "Gorilla",         # 21 — chest-beat roar
    "Baboon",          # 22 — barking / screaming
    "Wolf",            # 23 — howling
    "Bear",            # 24 — growling
    "Deer",            # 25 — bleating / bugling
    "Wild Boar",       # 26 — grunting
    "Monkey",          # 27 — chattering
    "Eagle",           # 28 — screaming
    "Owl",             # 29 — hooting
    "Peacock",         # 30 — calling
    "Parrot",          # 31 — squawking
    "Crocodile",       # 32 — hissing / bellowing
    "Snake",           # 33 — hissing
    "Tiger",           # 34 — roaring / chuffing
]

# Sanity check: pad with generic labels if model outputs more classes
def _ensure_class_names(n: int):
    """Return a class names list that covers at least n indices."""
    names = list(CLASS_NAMES)
    while len(names) < n:
        names.append(f"Unknown_Class_{len(names)}")
    return names


# ============================================================
# LOAD MODEL
# ============================================================

def load_audio_model():

    global model

    if model is None:

        if not MODEL_PATH.exists():
            raise FileNotFoundError(
                f"Audio model not found at: {MODEL_PATH}\n"
                f"Expected: models/audio_model_v2_77.keras"
            )

        print("Loading audio classification model...")

        model = tf.keras.models.load_model(str(MODEL_PATH))

        print("Audio model loaded successfully.")

        # Verify output shape vs class names
        try:
            output_shape = model.output_shape
            number_of_classes = output_shape[-1]
            print(f"Audio model output shape: {output_shape}")

            if number_of_classes != len(CLASS_NAMES):
                print(
                    f"⚠️  WARNING: Model has {number_of_classes} output classes, "
                    f"but CLASS_NAMES has {len(CLASS_NAMES)} entries. "
                    f"Labels beyond index {len(CLASS_NAMES)-1} will show as 'Unknown_Class_N'."
                )

        except Exception as e:
            print(f"Could not read model output shape: {e}")

    return model


# ============================================================
# AUDIO PREPROCESSING
# ============================================================

def preprocess_audio(audio_bytes: bytes):
    """
    Convert uploaded audio into the Mel-spectrogram image
    representation used during training.

    Training configuration:
        Sample rate = 22050 Hz
        Duration    = 5 seconds
        Mel bands   = 128
        Image size  = 224 × 224 px
        Channels    = 3 (grayscale duplicated to RGB)
    """

    if not audio_bytes:
        raise ValueError("Audio file is empty.")

    # --- Load audio ---
    try:
        audio, _ = librosa.load(
            io.BytesIO(audio_bytes),
            sr=SR,
            mono=True
        )
    except Exception as e:
        raise ValueError(f"Could not read audio file: {str(e)}")

    if audio is None or len(audio) == 0:
        raise ValueError("No audio samples found in the uploaded file.")

    # --- Pad or trim to exactly 5 seconds ---
    if len(audio) < SAMPLES:
        audio = np.pad(audio, (0, SAMPLES - len(audio)))
    else:
        audio = audio[:SAMPLES]

    # --- Mel spectrogram ---
    mel = librosa.feature.melspectrogram(y=audio, sr=SR, n_mels=N_MELS)

    # --- Convert power → decibels ---
    mel = librosa.power_to_db(mel, ref=np.max)

    # --- Normalize to [0, 1] ---
    mel_min, mel_max = mel.min(), mel.max()
    if mel_max - mel_min > 0:
        mel = (mel - mel_min) / (mel_max - mel_min)
    else:
        mel = np.zeros_like(mel)

    # --- Convert to 224×224 RGB image ---
    mel_uint8 = (mel * 255).astype(np.uint8)
    mel_image = Image.fromarray(mel_uint8).resize((224, 224))
    mel_array = np.array(mel_image).astype(np.float32) / 255.0

    # Grayscale → RGB (duplicate channel)
    mel_rgb = np.stack([mel_array, mel_array, mel_array], axis=-1)

    # Add batch dimension: (1, 224, 224, 3)
    return np.expand_dims(mel_rgb, axis=0)


# ============================================================
# AUDIO DETECTION
# ============================================================

def detect_audio(audio_bytes: bytes) -> dict:
    """
    Predict the animal species from uploaded audio.

    Returns a dictionary with:
        species           — predicted species name
        confidence        — prediction confidence (0.0 – 1.0)
        class_id          — numeric class index
        confidence_status — 'good' or 'low'
        top_predictions   — list of top-5 predictions
        label_note        — UI warning if mapping is approximate
    """

    # Load model
    audio_model = load_audio_model()

    # Preprocess
    features = preprocess_audio(audio_bytes)
    print(f"Audio input shape: {features.shape}")

    # Predict
    predictions = audio_model.predict(features, verbose=0)

    if predictions is None:
        raise RuntimeError("Audio model returned no prediction.")

    probabilities = np.asarray(predictions[0])

    if probabilities.size == 0:
        raise RuntimeError("Audio model returned an empty prediction array.")

    # Build class name list (handles any output size)
    n_classes = len(probabilities)
    class_names = _ensure_class_names(n_classes)

    # Best prediction
    class_id = int(np.argmax(probabilities))
    confidence = float(probabilities[class_id])
    species = class_names[class_id]

    confidence_status = "good" if confidence >= CONFIDENCE_THRESHOLD else "low"

    # Top-5 predictions
    top_indices = np.argsort(probabilities)[::-1][:5]
    top_predictions = [
        {
            "class_id": int(idx),
            "species": class_names[int(idx)],
            "confidence": round(float(probabilities[idx]), 4)
        }
        for idx in top_indices
    ]

    print(f"Audio Prediction: {species} | Class ID: {class_id} | Confidence: {confidence * 100:.2f}%")

    return {
        "species": species,
        "confidence": round(confidence, 4),
        "class_id": class_id,
        "confidence_status": confidence_status,
        "top_predictions": top_predictions,
        "label_note": (
            "⚠️ Class labels are approximate (ESC-50 / wildlife dataset mapping). "
            "Provide the original training label encoder to get exact species names."
        )
    }
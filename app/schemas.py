from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# ============================================================
# USER SCHEMAS
# ============================================================

class UserBase(BaseModel):
    username: str = Field(..., min_length=3, max_length=100)
    email: EmailStr
    role: Literal["admin", "ranger", "researcher"] = "researcher"


class UserCreate(UserBase):
    password: str = Field(..., min_length=6, max_length=128)


class UserResponse(UserBase):
    id: int
    is_active: bool
    created_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class UserLogin(BaseModel):
    username: str
    password: str


class PasswordChangeRequest(BaseModel):
    current_password: str = Field(..., min_length=1)
    new_password: str = Field(..., min_length=6, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse


# ============================================================
# SIGHTING SCHEMAS
# ============================================================

class SightingCreate(BaseModel):
    species: Optional[str] = Field(None, max_length=255)
    confidence: Optional[float] = Field(None, ge=0.0, le=1.0)
    detection_type: Literal["image", "audio"]
    file_path: str
    annotated_path: Optional[str] = None
    latitude: Optional[float] = Field(None, ge=-90.0, le=90.0)
    longitude: Optional[float] = Field(None, ge=-180.0, le=180.0)
    location_name: Optional[str] = Field(None, max_length=255)
    notes: Optional[str] = None


class SightingResponse(BaseModel):
    id: int
    species: Optional[str] = None
    confidence: Optional[float] = None
    detection_type: str
    file_path: str
    annotated_path: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    location_name: Optional[str] = None
    notes: Optional[str] = None
    timestamp: datetime
    user_id: Optional[int] = None

    model_config = ConfigDict(from_attributes=True)


# ============================================================
# DETECTION RESULT SCHEMAS (rich responses)
# ============================================================

class DetectionBox(BaseModel):
    species: str
    confidence: float
    bbox: List[int]  # [x1, y1, x2, y2]


class ImageDetectionResult(BaseModel):
    detections: List[DetectionBox]
    annotated_image_url: Optional[str] = None
    original_image_url: Optional[str] = None
    sighting_id: Optional[int] = None
    total_animals: int
    primary_species: Optional[str] = None
    primary_confidence: Optional[float] = None


class AudioPrediction(BaseModel):
    class_id: int
    species: str
    confidence: float


class AudioDetectionResult(BaseModel):
    species: str
    confidence: float
    class_id: int
    confidence_status: str  # "good" | "low"
    top_predictions: List[AudioPrediction]
    label_note: str
    sighting_id: Optional[int] = None


# ============================================================
# ANALYTICS SCHEMAS
# ============================================================

class SpeciesCount(BaseModel):
    species: str
    count: int


class DailyStat(BaseModel):
    date: str
    count: int


class AnalysisResponse(BaseModel):
    total_sightings: int
    image_count: int
    audio_count: int
    average_confidence: float
    most_detected_species: Optional[str]
    unique_species: int
    species_counts: List[SpeciesCount]

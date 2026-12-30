from sqlalchemy import Column, Integer, String, Boolean, Float, DateTime, Text, ForeignKey
from sqlalchemy.sql import func
from app.database import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    username = Column(String(100), unique=True, index=True, nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(50), default="researcher")  # admin | ranger | researcher
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now())


class Sighting(Base):
    __tablename__ = "sightings"

    id = Column(Integer, primary_key=True, index=True)

    # --- Detection result ---
    species = Column(String(255), index=True, nullable=True)
    confidence = Column(Float, nullable=True)
    detection_type = Column(String(20), nullable=False)   # "image" | "audio"

    # --- Files ---
    file_path = Column(String(512), nullable=False)
    annotated_path = Column(String(512), nullable=True)   # YOLO annotated image path

    # --- Location (optional, supplied by ranger) ---
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    location_name = Column(String(255), nullable=True)

    # --- Metadata ---
    notes = Column(Text, nullable=True)
    timestamp = Column(DateTime(timezone=True), server_default=func.now(), index=True)

    # --- Links sighting to the user who uploaded ---
    user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
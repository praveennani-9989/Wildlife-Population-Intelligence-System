from contextlib import asynccontextmanager
from datetime import timedelta
from pathlib import Path
from typing import List

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import OAuth2PasswordRequestForm
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from ai_engines.vision_worker import router as vision_router
from app import models, schemas
from app.ai_engine import load_model
from app.audio_engine import load_audio_model
from app.auth import (
    create_access_token,
    get_current_user,
    get_password_hash,
    require_admin,
    verify_password,
)
from app.config import settings
from app.database import engine, get_db
from app.mongo import check_mongo_health
from app.sightings import router as sightings_router


# ============================================================
# LIFESPAN — init DB tables & warm up AI models
# ============================================================

@asynccontextmanager
async def lifespan(app: FastAPI):
    print("=" * 60)
    print("🦁  Wildlife Population Intelligence System — Starting Up")
    print("=" * 60)

    try:
        models.Base.metadata.create_all(bind=engine)
        print("✅  Database tables verified.")
    except Exception as e:
        print(f"⚠️   Database initialization warning: {e}")

    for name, loader in [("YOLOv8 image", load_model), ("Audio classification", load_audio_model)]:
        try:
            print(f"🔭  Loading {name} model…")
            loader()
            print(f"✅  {name} model ready.")
        except Exception as e:
            print(f"⚠️   {name} model failed: {e}")

    print("🚀  API ready at http://127.0.0.1:8000  |  Docs: /docs")
    print("=" * 60)
    yield
    print("🛑  Shutting down.")


# ============================================================
# FASTAPI APP
# ============================================================

app = FastAPI(
    title=settings.APP_NAME,
    description=(
        "AI-powered wildlife population monitoring system. "
        "Species detection from camera-trap images (YOLOv8) and "
        "audio recordings (Keras CNN). PostgreSQL-backed sightings log."
    ),
    version="2.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Static files (uploaded images / audio)
BASE_DIR = Path(__file__).resolve().parent.parent
UPLOADS_DIR = BASE_DIR / "uploads"
UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOADS_DIR)), name="uploads")


# ============================================================
# HEALTH / ROOT
# ============================================================

@app.get("/", tags=["Health"])
def root():
    return {
        "status": "online",
        "system": settings.APP_NAME,
        "version": "2.0.0",
        "docs": "/docs",
    }


@app.get("/health", tags=["Health"])
def health(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        db_status = "connected"
    except Exception as e:
        db_status = f"error: {e}"

    return {
        "api": "online",
        "database": db_status,
        "mongodb": check_mongo_health(),
    }


# ============================================================
# AUTH ENDPOINTS
# ============================================================

@app.post(
    "/register",
    response_model=schemas.UserResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Authentication"],
    summary="Register a new user account",
)
def register(user_in: schemas.UserCreate, db: Session = Depends(get_db)):
    conflict = db.query(models.User).filter(
        (models.User.email == user_in.email) |
        (models.User.username == user_in.username)
    ).first()
    if conflict:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Username or email already registered.",
        )
    new_user = models.User(
        username=user_in.username,
        email=user_in.email,
        hashed_password=get_password_hash(user_in.password),
        role="researcher",
    )
    db.add(new_user)
    db.commit()
    db.refresh(new_user)
    return new_user


@app.post(
    "/login",
    tags=["Authentication"],
    summary="Login and receive a JWT access token",
)
def login(form: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    user = db.query(models.User).filter(models.User.username == form.username).first()
    if not user or not verify_password(form.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled.")

    token = create_access_token(
        data={"sub": user.username, "role": user.role},
        expires_delta=timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES),
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {
            "id": user.id,
            "username": user.username,
            "email": user.email,
            "role": user.role,
            "is_active": user.is_active,
            "created_at": user.created_at,
        },
    }


@app.get(
    "/me",
    response_model=schemas.UserResponse,
    tags=["Authentication"],
    summary="Return the current authenticated user",
)
def me(current_user: models.User = Depends(get_current_user)):
    return current_user


@app.post(
    "/change-password",
    tags=["Authentication"],
    summary="Update the current authenticated user's password",
)
def change_password(
    body: schemas.PasswordChangeRequest,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    if not verify_password(body.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Current password is incorrect.",
        )

    current_user.hashed_password = get_password_hash(body.new_password)
    db.commit()
    return {"message": "Password updated successfully."}


# ============================================================
# ADMIN ENDPOINTS
# ============================================================

@app.get(
    "/admin/users",
    response_model=List[schemas.UserResponse],
    tags=["Admin"],
    summary="List all registered users (Admin only)",
)
def list_users(
    db: Session = Depends(get_db),
    _: models.User = Depends(require_admin),
):
    return db.query(models.User).order_by(models.User.id.asc()).all()


@app.patch(
    "/admin/users/{user_id}/toggle-active",
    response_model=schemas.UserResponse,
    tags=["Admin"],
    summary="Enable or disable a user account (Admin only)",
)
def toggle_user_active(
    user_id: int,
    db: Session = Depends(get_db),
    admin_user: models.User = Depends(require_admin),
):
    if user_id == admin_user.id:
        raise HTTPException(status_code=400, detail="You cannot disable your own account.")
    user = db.query(models.User).filter(models.User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    user.is_active = not user.is_active
    db.commit()
    db.refresh(user)
    return user


# ============================================================
# INCLUDE ROUTERS
# ============================================================

app.include_router(sightings_router)
app.include_router(vision_router)

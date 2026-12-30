# Wildlife Population Intelligence System

> AI-powered wildlife monitoring platform — YOLOv8 camera-trap image detection, deep-learning audio species classification, PostgreSQL-backed sightings log, and a React analytics dashboard.

---

## Table of Contents
- [Features](#features)
- [Architecture](#architecture)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Running without Docker](#running-without-docker)
- [API Reference](#api-reference)
- [AI Models](#ai-models)
- [Project Structure](#project-structure)
- [Important Notes](#important-notes)

---

## Features

| Feature | Details |
|---|---|
| **Image Detection** | YOLOv8 (`models/best.pt`) · 54 wildlife species · bounding boxes + confidence |
| **Audio Classification** | Keras CNN (`models/audio_model_v2_77.keras`) · 35 wildlife sound classes · top-5 predictions |
| **Live Dashboard** | Real counts from DB — total sightings, species, accuracy |
| **Population Analytics** | Species bar chart, distribution pie, daily/weekly trend lines, stacked type comparison |
| **Sightings History** | Filter by species/type/date · paginated · CSV export · delete |
| **Authentication** | JWT login/register · role-based (admin / ranger / researcher) · protected routes |
| **REST API** | FastAPI · auto Swagger docs at `/docs` |
| **Databases** | PostgreSQL + PostGIS · MongoDB |

---

## Architecture

```
Browser (React/Vite :5173)
       │
       ▼
FastAPI Backend (:8000)
  ├── /register  /login  /me
  ├── /sightings/detect/image   → YOLOv8 (models/best.pt)
  ├── /sightings/detect/audio   → Keras CNN (models/audio_model_v2_77.keras)
  ├── /sightings/               → CRUD + filters
  ├── /sightings/analysis       → aggregate stats
  ├── /sightings/stats/daily    → trend data
  ├── /sightings/stats/weekly
  ├── /sightings/stats/species-by-type
  └── /sightings/export/csv
       │
       ├── PostgreSQL (PostGIS) — sightings, users
       └── MongoDB              — available for extended logging
```

---

## Prerequisites

- Python 3.10+
- Node.js 18+
- Docker + Docker Compose (for databases)
- `models/best.pt` — YOLOv8 trained model
- `models/audio_model_v2_77.keras` — Keras audio model

---

## Quick Start

### 1. Clone and configure

```bash
cd "D:\Projects\Wild life Population"
cp .env.example .env
# Edit .env if you change any passwords
```

### 2. Start databases

```bash
docker-compose up -d postgres mongodb
```

### 3. Install backend dependencies

```bash
# Windows — activate virtual environment first
.venv\Scripts\activate

pip install -r requirements.txt
```

### 4. Start the backend

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

API docs: http://127.0.0.1:8000/docs

### 5. Install and start the frontend

```bash
cd Frontend
npm install
npm run dev
```

App: http://localhost:5173

---

## Running without Docker

If you have PostgreSQL installed locally, update `.env`:

```
DATABASE_URL=postgresql://your_user:your_password@localhost:5432/wildlife_db
```

Create the database manually:

```sql
CREATE DATABASE wildlife_db;
```

Tables are created automatically by SQLAlchemy on first startup.

---

## API Reference

| Method | Endpoint | Description |
|---|---|---|
| POST | `/register` | Create user account |
| POST | `/login` | Get JWT token |
| GET  | `/me` | Current user info |
| GET  | `/health` | API + DB status |
| POST | `/sightings/detect/image` | YOLOv8 image detection (rich response) |
| POST | `/sightings/detect/audio` | Audio classification (rich response) |
| POST | `/sightings/upload` | Upload + detect + save (simple response) |
| GET  | `/sightings/` | List sightings (filterable) |
| GET  | `/sightings/analysis` | Aggregate statistics |
| GET  | `/sightings/stats/daily` | Daily trend (last N days) |
| GET  | `/sightings/stats/weekly` | Weekly trend (last 12 weeks) |
| GET  | `/sightings/stats/species-by-type` | Image vs audio by species |
| GET  | `/sightings/export/csv` | Download all sightings as CSV |
| DELETE | `/sightings/{id}` | Delete a sighting |

Full interactive docs: **http://127.0.0.1:8000/docs**

---

## AI Models

### Image Model — YOLOv8
- **File:** `models/best.pt`
- **Framework:** Ultralytics YOLOv8
- **Species:** 54 wildlife species (Zebra, Lion, Leopard, Cheetah, Tiger, Bear, Elephant, Giraffe, Rhinoceros, Hippopotamus, and more)
- **Confidence threshold:** 0.40

### Audio Model — Keras CNN
- **File:** `models/audio_model_v2_77.keras`
- **Framework:** TensorFlow / Keras
- **Input:** 22050 Hz · 5 s mono → 224×224 Mel-spectrogram (RGB)
- **Output:** 35 classes
- **Accuracy:** ~77%
- **⚠️ Label note:** Class labels are mapped using ESC-50 + common African wildlife audio datasets (approximate). Replace `CLASS_NAMES` in `app/audio_engine.py` with the original training label encoder if available.

---

## Project Structure

```
Wild life Population/
├── app/
│   ├── main.py          # FastAPI app, auth endpoints
│   ├── ai_engine.py     # YOLOv8 loader + detect_species()
│   ├── audio_engine.py  # Keras loader + detect_audio() + CLASS_NAMES
│   ├── sightings.py     # Sightings router (all /sightings/* endpoints)
│   ├── database.py      # SQLAlchemy engine + get_db()
│   ├── models.py        # User + Sighting ORM models
│   ├── schemas.py       # Pydantic schemas
│   └── config.py        # Settings (reads .env)
├── models/
│   ├── best.pt          # YOLOv8 weights (required)
│   └── audio_model_v2_77.keras  # Keras model (required)
├── uploads/
│   ├── images/          # Saved + annotated images
│   └── audio/           # Saved audio files
├── Frontend/
│   └── src/
│       ├── pages/       # Dashboard, ImageDetection, AudioDetection,
│       │                #   Analytics, History, Settings, Login, Register
│       ├── components/  # Layout, Sidebar, Navbar
│       ├── context/     # AuthContext.jsx
│       ├── services/    # api.js (all API calls)
│       ├── App.jsx      # Routes + ProtectedRoute
│       ├── main.jsx     # Entry point + AuthProvider
│       └── index.css    # Complete design system
├── .env                 # Credentials (never commit)
├── .env.example         # Safe template
├── requirements.txt     # Python dependencies
├── docker-compose.yml   # PostgreSQL + MongoDB + Backend
├── Dockerfile.backend   # Backend Docker image
└── README.md
```

---

## Important Notes

1. **Never commit `.env`** — it contains real database passwords.
2. **Audio labels are approximate** — the UI displays a warning. Replace `CLASS_NAMES` in `app/audio_engine.py` once the original training label encoder is available.
3. **Detection counts ≠ population estimates** — The analytics page shows raw sighting counts. True wildlife population estimation requires census methodology (N-mixture models, occupancy models, etc.).
4. **Model files are not in source control** — ensure `models/best.pt` and `models/audio_model_v2_77.keras` exist before starting the backend.

import io
import math
import os
import struct
import unittest
import wave
from pathlib import Path

from fastapi import HTTPException
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

PROJECT_ROOT = Path(__file__).resolve().parent.parent
os.environ.setdefault("YOLO_CONFIG_DIR", str(PROJECT_ROOT / "Ultralytics"))
TEST_DB_PATH = PROJECT_ROOT / "tests" / "test_wildlife.db"
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB_PATH}"

from app import models, schemas  # noqa: E402
from app.auth import get_current_user, require_admin  # noqa: E402
from app.database import Base  # noqa: E402
from app.main import (  # noqa: E402
    app,
    change_password,
    health,
    list_users,
    login,
    me,
    register,
    root,
    toggle_user_active,
)
from app.sightings import (  # noqa: E402
    create_sighting_manual,
    delete_sighting,
    detect_audio_rich,
    detect_image_rich,
    export_csv,
    get_geotagged_sightings,
    get_sighting,
    get_sightings,
    population_analysis,
    stats_conservation,
    stats_daily,
    stats_species_by_type,
    stats_weekly,
    upload_sighting_file,
)

engine = create_engine(
    f"sqlite:///{TEST_DB_PATH}",
    connect_args={"check_same_thread": False},
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def _drive_coro(coro):
    """Execute a simple coroutine without spawning an asyncio socketpair event loop."""
    try:
        while True:
            coro.send(None)
    except StopIteration as stop:
        return stop.value


class FakeUploadFile:
    def __init__(self, filename: str, content: bytes, content_type: str):
        self.filename = filename
        self._content = content
        self.content_type = content_type

    async def read(self) -> bytes:
        return self._content


def _make_wav_bytes(freq=440.0, duration_s=1.0, sr=22050) -> bytes:
    buf = io.BytesIO()
    n_samples = int(sr * duration_s)
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        frames = bytearray()
        for i in range(n_samples):
            val = int(16000 * math.sin(2.0 * math.pi * freq * i / sr))
            frames.extend(struct.pack("<h", val))
        wf.writeframes(bytes(frames))
    return buf.getvalue()


def _find_sample_image() -> Path:
    candidates = [
        PROJECT_ROOT / "uploads" / "images" / "Zebras-1024x535.jpg",
        PROJECT_ROOT / "uploads" / "images" / "lion-animal-isolated-photo.jpg",
    ]
    for p in candidates:
        if p.exists():
            return p
    test_imgs = list((PROJECT_ROOT / "Datasets" / "test" / "images").glob("*.jpg"))
    assert test_imgs, "No sample test image found"
    return test_imgs[0]


class WildlifeBackendTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if TEST_DB_PATH.exists():
            TEST_DB_PATH.unlink()
        Base.metadata.create_all(bind=engine)

    @classmethod
    def tearDownClass(cls):
        engine.dispose()
        if TEST_DB_PATH.exists():
            TEST_DB_PATH.unlink()

    def setUp(self):
        self.db = TestingSessionLocal()

    def tearDown(self):
        self.db.close()

    def test_01_openapi_routes_and_health(self):
        # Verify route registration & wildcard ordering (no shadowing of /sightings/analysis)
        paths = [r.path for r in app.routes]
        self.assertIn("/sightings/analysis", paths)
        self.assertIn("/sightings/{sighting_id}", paths)
        self.assertLess(paths.index("/sightings/analysis"), paths.index("/sightings/{sighting_id}"))
        self.assertLess(paths.index("/sightings/stats/daily"), paths.index("/sightings/{sighting_id}"))
        self.assertLess(paths.index("/sightings/export/csv"), paths.index("/sightings/{sighting_id}"))

        r_root = root()
        self.assertEqual(r_root["status"], "online")

        r_health = health(db=self.db)
        self.assertEqual(r_health["api"], "online")
        self.assertEqual(r_health["database"], "connected")

    def test_02_auth_password_and_admin_flow(self):
        user_in = schemas.UserCreate(
            username="researcher1",
            email="r1@example.com",
            password="password123",
            role="researcher",
        )
        created = register(user_in, db=self.db)
        self.assertEqual(created.username, "researcher1")
        self.assertEqual(created.role, "researcher")

        # Duplicate blocked
        with self.assertRaises(HTTPException) as ctx:
            register(user_in, db=self.db)
        self.assertEqual(ctx.exception.status_code, 400)

        # Login + /me
        tok = login(OAuth2PasswordRequestForm(username="researcher1", password="password123"), db=self.db)
        current = get_current_user(token=tok["access_token"], db=self.db)
        self.assertEqual(me(current_user=current).username, "researcher1")

        # Non-admin denied on require_admin
        with self.assertRaises(HTTPException) as ctx_adm:
            require_admin(current_user=current)
        self.assertEqual(ctx_adm.exception.status_code, 403)

        # Change password
        pw_res = change_password(
            schemas.PasswordChangeRequest(
                current_password="password123",
                new_password="newpassword456",
            ),
            db=self.db,
            current_user=current,
        )
        self.assertEqual(pw_res["message"], "Password updated successfully.")

        tok2 = login(OAuth2PasswordRequestForm(username="researcher1", password="newpassword456"), db=self.db)
        self.assertTrue(tok2["access_token"])

        # Admin user creation and management
        admin_user = register(
            schemas.UserCreate(
                username="admin1",
                email="admin1@example.com",
                password="adminpassword",
                role="admin",
            ),
            db=self.db,
        )
        users = list_users(db=self.db, _=require_admin(current_user=admin_user))
        self.assertGreaterEqual(len(users), 2)

        toggled = toggle_user_active(created.id, db=self.db, admin_user=admin_user)
        self.assertFalse(toggled.is_active)
        toggled_back = toggle_user_active(created.id, db=self.db, admin_user=admin_user)
        self.assertTrue(toggled_back.is_active)

    def test_03_validation_errors(self):
        img_path = _find_sample_image()
        img_bytes = img_path.read_bytes()

        # Invalid latitude
        with self.assertRaises(HTTPException) as ctx_lat:
            _drive_coro(
                detect_image_rich(
                    file=FakeUploadFile("test.jpg", img_bytes, "image/jpeg"),
                    latitude=99.0,
                    longitude=10.0,
                    location_name=None,
                    notes=None,
                    db=self.db,
                    current_user=None,
                )
            )
        self.assertEqual(ctx_lat.exception.status_code, 422)

        # Invalid file type
        with self.assertRaises(HTTPException) as ctx_mime:
            _drive_coro(
                detect_image_rich(
                    file=FakeUploadFile("evil.txt", b"not an image", "text/plain"),
                    latitude=None,
                    longitude=None,
                    location_name=None,
                    notes=None,
                    db=self.db,
                    current_user=None,
                )
            )
        self.assertEqual(ctx_mime.exception.status_code, 415)

        # Empty file
        with self.assertRaises(HTTPException) as ctx_empty:
            _drive_coro(
                detect_audio_rich(
                    file=FakeUploadFile("empty.wav", b"", "audio/wav"),
                    latitude=None,
                    longitude=None,
                    location_name=None,
                    notes=None,
                    db=self.db,
                    current_user=None,
                )
            )
        self.assertEqual(ctx_empty.exception.status_code, 400)

    def test_04_real_yolo_image_detection_and_storage(self):
        researcher = self.db.query(models.User).filter(models.User.username == "researcher1").first()
        admin = self.db.query(models.User).filter(models.User.username == "admin1").first()

        img_path = _find_sample_image()
        res = _drive_coro(
            detect_image_rich(
                file=FakeUploadFile(img_path.name, img_path.read_bytes(), "image/jpeg"),
                latitude=-2.3333,
                longitude=34.8333,
                location_name="Serengeti Sector A",
                notes="Integration test camera trap",
                db=self.db,
                current_user=researcher,
            )
        )
        self.assertGreaterEqual(res.total_animals, 1)
        self.assertIsNotNone(res.sighting_id)
        self.assertTrue((PROJECT_ROOT / res.original_image_url).exists())
        self.assertTrue((PROJECT_ROOT / res.annotated_image_url).exists())

        # Fetch single sighting
        row = get_sighting(res.sighting_id, db=self.db)
        self.assertEqual(row.location_name, "Serengeti Sector A")
        self.assertEqual(row.user_id, researcher.id)

        # Other researcher cannot delete; owner/admin can
        other = register(
            schemas.UserCreate(
                username="researcher2",
                email="r2@example.com",
                password="password123",
                role="researcher",
            ),
            db=self.db,
        )
        with self.assertRaises(HTTPException) as ctx_forbid:
            delete_sighting(res.sighting_id, db=self.db, current_user=other)
        self.assertEqual(ctx_forbid.exception.status_code, 403)

        delete_sighting(res.sighting_id, db=self.db, current_user=admin)
        self.assertFalse((PROJECT_ROOT / res.original_image_url).exists())
        self.assertFalse((PROJECT_ROOT / res.annotated_image_url).exists())

    def test_05_real_audio_detection_analytics_and_csv(self):
        admin = self.db.query(models.User).filter(models.User.username == "admin1").first()
        wav_bytes = _make_wav_bytes()

        res = _drive_coro(
            detect_audio_rich(
                file=FakeUploadFile("test_tone.wav", wav_bytes, "audio/wav"),
                latitude=-1.2921,
                longitude=36.8219,
                location_name="Acoustic Node 1",
                notes="Synthetic sine verification",
                db=self.db,
                current_user=admin,
            )
        )
        self.assertTrue(res.species)
        self.assertFalse(res.species.startswith("Class_"))
        self.assertEqual(len(res.top_predictions), 5)
        self.assertIn("approximate", res.label_note.lower())

        # Also test /sightings/upload compatibility endpoint
        img_path = _find_sample_image()
        up = _drive_coro(
            upload_sighting_file(
                detection_type="image",
                latitude=0.5,
                longitude=37.5,
                location_name="Upload Endpoint Check",
                notes=None,
                file=FakeUploadFile(img_path.name, img_path.read_bytes(), "image/jpeg"),
                db=self.db,
                current_user=admin,
            )
        )
        self.assertEqual(up.detection_type, "image")

        # Filters & search
        filtered = get_sightings(
            species=None,
            detection_type="audio",
            date_from=None,
            date_to=None,
            min_confidence=0.0,
            search="Acoustic",
            limit=100,
            offset=0,
            db=self.db,
        )
        self.assertTrue(any(s.id == res.sighting_id for s in filtered))

        # Analytics & map
        ana = population_analysis(db=self.db)
        self.assertGreaterEqual(ana["total_sightings"], 2)
        self.assertGreaterEqual(len(stats_daily(days=7, db=self.db)["daily_stats"]), 7)
        self.assertIsInstance(stats_weekly(db=self.db)["weekly_stats"], list)
        self.assertGreaterEqual(len(stats_species_by_type(db=self.db)["species_by_type"]), 1)

        cons = stats_conservation(db=self.db)
        self.assertIn("ecosystem_index", cons)
        self.assertIn("ecosystem_health_score", cons["ecosystem_index"])

        pts = get_geotagged_sightings(db=self.db)
        self.assertGreaterEqual(len(pts), 2)

        # CSV export
        csv_resp = export_csv(
            species=None,
            detection_type=None,
            date_from=None,
            date_to=None,
            min_confidence=None,
            search=None,
            db=self.db,
        )
        self.assertEqual(csv_resp.media_type, "text/csv")

        # Manual sighting creation + cleanup
        manual = create_sighting_manual(
            schemas.SightingCreate(
                species="Zebra",
                confidence=0.92,
                detection_type="image",
                file_path="uploads/images/Zebras-1024x535.jpg",
                latitude=-2.1,
                longitude=34.5,
                location_name="Manual Entry",
            ),
            db=self.db,
            current_user=admin,
        )
        self.assertEqual(manual.species, "Zebra")

        # Cleanup created test records (delete only test-created sightings)
        delete_sighting(res.sighting_id, db=self.db, current_user=admin)
        delete_sighting(up.id, db=self.db, current_user=admin)
        # Keep sample Zebras file intact by clearing file_path on manual row or deleting manual via DB
        self.db.delete(self.db.query(models.Sighting).filter(models.Sighting.id == manual.id).first())
        self.db.commit()


if __name__ == "__main__":
    unittest.main(verbosity=2)

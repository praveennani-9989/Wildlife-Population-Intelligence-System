from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # --- Application ---
    APP_NAME: str = "Wildlife Population Intelligence System"
    DEBUG: bool = False

    # --- Database ---
    # Must match docker-compose.yml credentials unless overridden in .env
    DATABASE_URL: str
    MONGO_URL: str

    # --- JWT Authentication ---
    JWT_SECRET: str = "CHANGE_THIS_IN_PRODUCTION_wildlife_intel_2024_XYZ"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60

    # --- File Upload ---
    UPLOAD_MAX_SIZE_MB: int = 20

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()

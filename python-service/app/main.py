"""WArsip — Python microservice (FastAPI).

Endpoint:
  GET  /health        → status service, storage, uptime
  POST /api/process   → ekstraksi metadata + thumbnail (header X-Service-Key)
"""
from __future__ import annotations

import os
import time
from pathlib import Path
from typing import Optional

import uvicorn
from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from .processors import process_file, safe_resolve

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

SERVICE_KEY = os.getenv("PYTHON_SERVICE_KEY", "")
STORAGE_ROOT = (BASE_DIR / os.getenv("STORAGE_ROOT", "../storage")).resolve()
MAX_WIDTH = int(os.getenv("THUMBNAIL_MAX_WIDTH", "720"))
QUALITY = int(os.getenv("THUMBNAIL_QUALITY", "82"))
SERVICE_VERSION = "1.0.0"

app = FastAPI(
    title="WArsip Python Service",
    description="Ekstraksi metadata dokumen & pembuatan thumbnail untuk WArsip.",
    version=SERVICE_VERSION,
)
STARTED_AT = time.time()


class ProcessRequest(BaseModel):
    file_path: str = Field(min_length=1, description="Path absolut (atau relatif terhadap STORAGE_ROOT)")
    thumbnail_path: Optional[str] = Field(default=None, description="Lokasi output thumbnail (.jpg)")


def _require_service_key(key: Optional[str]) -> None:
    if SERVICE_KEY and key != SERVICE_KEY:
        raise HTTPException(status_code=401, detail="X-Service-Key tidak valid")


@app.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": "warsip-python",
        "version": SERVICE_VERSION,
        "uptime_seconds": int(time.time() - STARTED_AT),
        "storage_root": str(STORAGE_ROOT),
        "storage_ready": STORAGE_ROOT.exists(),
        "auth_enabled": bool(SERVICE_KEY),
    }


@app.post("/api/process")
def process(
    payload: ProcessRequest,
    x_service_key: Optional[str] = Header(default=None, alias="X-Service-Key"),
) -> dict:
    _require_service_key(x_service_key)

    try:
        file_path = safe_resolve(payload.file_path, STORAGE_ROOT)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    if not file_path.exists() or not file_path.is_file():
        raise HTTPException(status_code=404, detail="File tidak ditemukan di storage")

    thumb_path: Optional[Path] = None
    if payload.thumbnail_path:
        try:
            thumb_path = safe_resolve(payload.thumbnail_path, STORAGE_ROOT)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        if thumb_path.suffix.lower() not in {".jpg", ".jpeg"}:
            raise HTTPException(status_code=400, detail="thumbnail_path harus berekstensi .jpg/.jpeg")

    try:
        return process_file(file_path, thumb_path, STORAGE_ROOT, MAX_WIDTH, QUALITY)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status_code=500, detail=f"Gagal memproses file: {exc}") from exc


if __name__ == "__main__":
    uvicorn.run(
        "app.main:app",
        host=os.getenv("PYTHON_SERVICE_HOST", "127.0.0.1"),
        port=int(os.getenv("PYTHON_SERVICE_PORT", "4444")),
        reload=False,
    )

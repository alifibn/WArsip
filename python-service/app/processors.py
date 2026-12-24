"""WArsip — ekstraksi metadata file & pembuatan thumbnail otomatis.

Didukung:
- Gambar  : dimensi, EXIF ringkas, thumbnail JPEG (Pillow)
- PDF     : jumlah halaman, judul/penulis, cuplikan teks, thumbnail halaman 1 (PyMuPDF)
- OOXML   : DOCX / XLSX / PPTX (judul, penulis, jumlah paragraf/sheet/slide)
- Teks    : TXT / MD / CSV / JSON / LOG / YAML (cuplikan & jumlah baris)
- Arsip   : ZIP (jumlah entri & total ukuran)
- Lainnya : hanya ukuran & MIME
"""
from __future__ import annotations

import html
import json as _json
import mimetypes
import re
import time
import zipfile
from pathlib import Path
from typing import Any

from PIL import Image, ImageOps
import pymupdf

Image.MAX_IMAGE_PIXELS = 90_000_000

KIND_MAP: dict[str, set[str]] = {
    "image": {".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".tif", ".tiff", ".svg", ".avif", ".heic"},
    "video": {".mp4", ".mov", ".mkv", ".avi", ".webm", ".m4v", ".3gp"},
    "audio": {".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac", ".opus"},
    "archive": {".zip", ".rar", ".7z", ".tar", ".gz", ".tgz", ".bz2"},
    "document": {
        ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx", ".txt", ".md",
        ".csv", ".json", ".rtf", ".odt", ".ods", ".odp", ".xml", ".log", ".yml", ".yaml",
    },
}

EXT_MIME: dict[str, str] = {
    ".pdf": "application/pdf",
    ".doc": "application/msword",
    ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".xls": "application/vnd.ms-excel",
    ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".ppt": "application/vnd.ms-powerpoint",
    ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ".txt": "text/plain",
    ".md": "text/markdown",
    ".csv": "text/csv",
    ".json": "application/json",
    ".xml": "application/xml",
    ".yml": "text/yaml",
    ".yaml": "text/yaml",
    ".log": "text/plain",
    ".zip": "application/zip",
    ".rar": "application/vnd.rar",
    ".7z": "application/x-7z-compressed",
    ".tar": "application/x-tar",
    ".gz": "application/gzip",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".mp4": "video/mp4",
    ".mov": "video/quicktime",
    ".mp3": "audio/mpeg",
    ".wav": "audio/wav",
    ".m4a": "audio/mp4",
}

TEXT_EXT = {".txt", ".md", ".csv", ".json", ".log", ".xml", ".yml", ".yaml", ".ini", ".conf"}


def safe_resolve(path_str: str, storage_root: Path) -> Path:
    """Resolve path dan pastikan tetap berada di dalam storage_root."""
    root = Path(storage_root).resolve()
    target = Path(path_str)
    if not target.is_absolute():
        target = root / target
    resolved = target.resolve()
    if resolved != root and root not in resolved.parents:
        raise ValueError("Path berada di luar STORAGE_ROOT")
    return resolved


def classify_extension(ext: str) -> str:
    ext = ext.lower()
    for kind, exts in KIND_MAP.items():
        if ext in exts:
            return kind
    return "other"


def guess_mime(path: Path, ext: str) -> str:
    if ext in EXT_MIME:
        return EXT_MIME[ext]
    mime, _ = mimetypes.guess_type(str(path))
    return mime or "application/octet-stream"


def _save_image_thumb(img: Image.Image, thumb_path: Path, max_width: int, quality: int) -> tuple[int, int]:
    img = ImageOps.exif_transpose(img)
    if img.mode in ("RGBA", "LA", "P"):
        rgba = img.convert("RGBA")
        bg = Image.new("RGB", rgba.size, (250, 249, 247))
        bg.paste(rgba, mask=rgba.split()[-1])
        img = bg
    else:
        img = img.convert("RGB")
    w, h = img.size
    if w > max_width > 0:
        nh = max(1, int(h * max_width / w))
        img = img.resize((max_width, nh), Image.LANCZOS)
    thumb_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(thumb_path, "JPEG", quality=quality, optimize=True)
    return img.size


def _process_image(path: Path, thumb_path: Path | None, max_width: int, quality: int) -> dict[str, Any]:
    out: dict[str, Any] = {"width": None, "height": None, "details": {}}
    if path.suffix.lower() == ".svg":
        out["details"] = {"note": "SVG vector tidak dibuatkan thumbnail raster"}
        return out
    with Image.open(path) as img:
        out["width"], out["height"] = img.size
        out["details"]["format"] = img.format
        out["details"]["mode"] = img.mode
        exif = img.getexif()
        if exif:
            for tag_id, label in ((271, "camera_make"), (272, "camera_model"), (306, "taken_at")):
                val = exif.get(tag_id)
                if val:
                    out["details"][label] = str(val)[:80]
        if thumb_path:
            _save_image_thumb(img.copy(), thumb_path, max_width, quality)
    return out


def _process_pdf(path: Path, thumb_path: Path | None, max_width: int, quality: int) -> dict[str, Any]:
    out: dict[str, Any] = {"page_count": None, "title": None, "author": None, "excerpt": None, "details": {}}
    doc = pymupdf.open(str(path))
    try:
        out["page_count"] = doc.page_count
        meta = doc.metadata or {}
        out["title"] = (meta.get("title") or "").strip() or None
        out["author"] = (meta.get("author") or "").strip() or None
        out["details"].update({
            "subject": (meta.get("subject") or "").strip() or None,
            "creator": (meta.get("creator") or "").strip() or None,
            "producer": (meta.get("producer") or "").strip() or None,
            "encrypted": bool(doc.needs_pass),
        })
        if doc.needs_pass or doc.page_count == 0:
            return out

        # Cuplikan teks dari 2 halaman pertama
        try:
            chunks = []
            for i in range(min(2, doc.page_count)):
                chunks.append(doc[i].get_text("text"))
            text = re.sub(r"\s+", " ", " ".join(chunks)).strip()
            out["excerpt"] = text[:500] if text else None
        except Exception:  # noqa: BLE001
            out["excerpt"] = None

        if thumb_path:
            page = doc[0]
            rect = page.rect
            out["details"]["first_page_width_pt"] = round(rect.width, 1)
            out["details"]["first_page_height_pt"] = round(rect.height, 1)
            zoom = (max_width / rect.width) if rect.width else 1.0
            zoom = max(0.1, min(zoom, 4.0))
            pix = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False)
            img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
            _save_image_thumb(img, thumb_path, max_width, quality)
    finally:
        doc.close()
    return out


def _xml_value(xml_text: str, tag: str) -> str | None:
    m = re.search(rf"<{re.escape(tag)}[^>]*>(.*?)</{re.escape(tag)}>", xml_text, flags=re.S | re.I)
    if not m:
        return None
    value = html.unescape(m.group(1)).strip()
    return value or None


def _process_ooxml(path: Path, ext: str) -> dict[str, Any]:
    out: dict[str, Any] = {"title": None, "author": None, "excerpt": None, "details": {}}
    try:
        with zipfile.ZipFile(path) as zf:
            names = set(zf.namelist())
            if "docProps/core.xml" in names:
                core = zf.read("docProps/core.xml").decode("utf-8", "ignore")
                out["title"] = _xml_value(core, "dc:title")
                out["author"] = _xml_value(core, "dc:creator")

            if ext == ".docx" and "word/document.xml" in names:
                xml = zf.read("word/document.xml").decode("utf-8", "ignore")
                paragraphs = re.findall(r"<w:p[ >].*?</w:p>", xml, flags=re.S)
                words = 0
                texts: list[str] = []
                for block in paragraphs:
                    joined = html.unescape("".join(re.findall(r"<w:t[^>]*>(.*?)</w:t>", block, flags=re.S))).strip()
                    if joined:
                        words += len(joined.split())
                        if len(texts) < 30:
                            texts.append(joined)
                out["details"]["paragraph_count"] = len(paragraphs)
                out["details"]["word_count"] = words
                out["excerpt"] = " ".join(texts)[:500] or None

            elif ext == ".xlsx":
                if "xl/workbook.xml" in names:
                    wb = zf.read("xl/workbook.xml").decode("utf-8", "ignore")
                    sheets = re.findall(r'<sheet[^>]*name="([^"]+)"', wb)
                    out["details"]["sheets"] = [html.unescape(s) for s in sheets[:20]]
                    out["details"]["sheet_count"] = len(sheets)
                sheet_files = [n for n in names if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")]
                out["details"]["worksheet_files"] = len(sheet_files)

            elif ext == ".pptx":
                slides = sorted(n for n in names if re.match(r"ppt/slides/slide\d+\.xml$", n))
                out["details"]["slide_count"] = len(slides)
                texts: list[str] = []
                for slide in slides[:10]:
                    xml = zf.read(slide).decode("utf-8", "ignore")
                    for t in re.findall(r"<a:t>(.*?)</a:t>", xml, flags=re.S):
                        clean = html.unescape(t).strip()
                        if clean:
                            texts.append(clean)
                out["excerpt"] = " ".join(texts)[:500] or None
    except (zipfile.BadZipFile, KeyError, OSError):
        out["details"]["note"] = "Struktur OOXML tidak terbaca"
    return out


def _process_text(path: Path) -> dict[str, Any]:
    raw = path.read_bytes()[:65536]
    text = raw.decode("utf-8", "replace")
    out: dict[str, Any] = {"excerpt": None, "details": {}}
    out["details"]["line_count"] = text.count("\n") + (1 if text and not text.endswith("\n") else 0)
    out["details"]["char_count"] = len(text)
    if path.suffix.lower() == ".json":
        try:
            data = _json.loads(path.read_text(encoding="utf-8", errors="replace"))
            out["details"]["json_valid"] = True
            if isinstance(data, dict):
                out["details"]["json_keys"] = len(data)
            elif isinstance(data, list):
                out["details"]["json_items"] = len(data)
        except Exception:  # noqa: BLE001
            out["details"]["json_valid"] = False
    cleaned = re.sub(r"\s+", " ", text).strip()
    out["excerpt"] = cleaned[:500] or None
    return out


def _process_zip(path: Path) -> dict[str, Any]:
    out: dict[str, Any] = {"details": {}}
    try:
        with zipfile.ZipFile(path) as zf:
            infos = zf.infolist()
            out["details"]["entry_count"] = len(infos)
            out["details"]["uncompressed_bytes"] = sum(i.file_size for i in infos)
            out["details"]["preview"] = [i.filename[:120] for i in infos[:12]]
    except zipfile.BadZipFile:
        out["details"]["note"] = "Arsip ZIP tidak valid atau terenkripsi"
    return out


def process_file(
    file_path: Path,
    thumbnail_path: Path | None = None,
    storage_root: Path | None = None,
    max_width: int = 720,
    quality: int = 82,
) -> dict[str, Any]:
    """Proses satu file dan kembalikan metadata siap disimpan ke MySQL."""
    started = time.perf_counter()
    path = Path(file_path)
    if not path.exists() or not path.is_file():
        raise FileNotFoundError(f"File tidak ditemukan: {path}")

    ext = path.suffix.lower()
    kind = classify_extension(ext)
    mime = guess_mime(path, ext)
    size = path.stat().st_size

    result: dict[str, Any] = {
        "ok": True,
        "kind": kind,
        "extension": ext.lstrip("."),
        "mime_type": mime,
        "size_bytes": size,
        "width": None,
        "height": None,
        "page_count": None,
        "title": None,
        "author": None,
        "excerpt": None,
        "thumbnail_created": False,
        "details": {},
    }

    thumb = Path(thumbnail_path) if thumbnail_path else None
    if thumb is not None:
        thumb.parent.mkdir(parents=True, exist_ok=True)

    try:
        if kind == "image":
            data = _process_image(path, thumb, max_width, quality)
        elif ext == ".pdf":
            data = _process_pdf(path, thumb, max_width, quality)
        elif ext in {".docx", ".xlsx", ".pptx"}:
            data = _process_ooxml(path, ext)
        elif ext in TEXT_EXT:
            data = _process_text(path)
        elif ext == ".zip":
            data = _process_zip(path)
        else:
            data = {}
        if data:
            for key in ("width", "height", "page_count", "title", "author", "excerpt", "details"):
                if key in data and data[key] not in (None, {}, ""):
                    result[key] = data[key]
        if thumb is not None and thumb.exists() and thumb.stat().st_size > 0:
            result["thumbnail_created"] = True
            result["details"]["thumbnail_width"] = max_width
    except Exception as exc:  # noqa: BLE001
        result["details"]["processing_error"] = f"{type(exc).__name__}: {exc}"[:300]

    result["processing_ms"] = int((time.perf_counter() - started) * 1000)
    return result

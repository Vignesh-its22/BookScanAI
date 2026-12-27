import json
import uuid
from pathlib import Path
from typing import List
from fastapi import APIRouter, UploadFile, File, Form, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import or_

from ..database import get_db
from ..core.config import UPLOAD_DIR, MAX_UPLOAD_BYTES, ALLOWED_IMAGE_EXTENSIONS
from ..core.security import require_roles
from ..models import User, Book, ScanSession
from ..services.ocr_service import run_ocr_on_image
from ..services.metadata_service import extract_metadata_from_pages, clean_isbn

router = APIRouter(prefix="/api", tags=["Smart Book Scanner"])

VALID_PAGE_LABELS = {
    "Front Cover", "Back Cover", "Title Page", "Copyright Page", "ISBN Page", "Other"
}


@router.post("/scan")
async def scan_book_images(
    files: List[UploadFile] = File(...),
    page_labels: List[str] = Form(default=[]),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("Administrator", "Librarian")),
):
    if not files:
        raise HTTPException(status_code=400, detail="Please upload at least one book image.")

    scans_dir = UPLOAD_DIR / "scans"
    scans_dir.mkdir(parents=True, exist_ok=True)

    processed_pages = []
    combined_chunks = []
    any_success = False
    any_failed = False
    engine_used = "rapidocr"

    for idx, file in enumerate(files):
        if not file.content_type or not file.content_type.startswith("image/"):
            raise HTTPException(
                status_code=400,
                detail=f"File '{file.filename}' is not a supported image.",
            )
        suffix = Path(file.filename or "scan.jpg").suffix.lower() or ".jpg"
        if suffix not in ALLOWED_IMAGE_EXTENSIONS:
            suffix = ".jpg"

        content = await file.read()
        if not content:
            raise HTTPException(status_code=400, detail=f"File '{file.filename}' is empty.")
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status_code=413,
                detail=f"File '{file.filename}' exceeds the 12 MB limit.",
            )

        unique_name = f"{uuid.uuid4().hex}{suffix}"
        dest_path = scans_dir / unique_name
        dest_path.write_bytes(content)
        rel_path = f"scans/{unique_name}"

        raw_label = page_labels[idx] if idx < len(page_labels) else "Other"
        label = raw_label if raw_label in VALID_PAGE_LABELS else "Other"

        ocr_res = run_ocr_on_image(str(dest_path))
        engine_used = ocr_res.get("engine") or engine_used

        if ocr_res["status"] == "success":
            any_success = True
            combined_chunks.append(f"=== {label} ({file.filename}) ===\n{ocr_res['text']}")
        else:
            any_failed = True
            combined_chunks.append(
                f"=== {label} ({file.filename}) ===\n[OCR FAILED: {ocr_res.get('error', 'Unknown error')}]"
            )

        processed_pages.append({
            "file_path": rel_path,
            "original_filename": file.filename or unique_name,
            "page_label": label,
            "sort_order": idx,
            "ocr_text": ocr_res.get("text", ""),
            "ocr_confidence": ocr_res.get("confidence", 0.0),
            "ocr_status": ocr_res.get("status", "failed"),
            "error": ocr_res.get("error"),
        })

    if any_success and not any_failed:
        overall_status = "completed"
    elif any_success and any_failed:
        overall_status = "partial"
    else:
        overall_status = "failed"

    extraction = extract_metadata_from_pages([
        {
            "page_label": p["page_label"],
            "text": p["ocr_text"],
            "confidence": p["ocr_confidence"],
        }
        for p in processed_pages
        if p["ocr_status"] == "success"
    ])

    fields = extraction["fields"]
    combined_text = "\n\n".join(combined_chunks)

    # Duplicate detection by ISBN or exact/similar title
    duplicate_book = None
    dup_conditions = []
    if fields.get("isbn_13"):
        c13 = clean_isbn(fields["isbn_13"])
        dup_conditions.extend([Book.isbn_13 == c13, Book.isbn == c13])
    if fields.get("isbn_10"):
        c10 = clean_isbn(fields["isbn_10"])
        dup_conditions.extend([Book.isbn_10 == c10, Book.isbn == c10])
    if fields.get("title") and len(fields["title"]) >= 4:
        dup_conditions.append(Book.title == fields["title"].strip())

    if dup_conditions:
        duplicate_book = (
            db.query(Book)
            .filter(Book.is_deleted == 0, or_(*dup_conditions))
            .first()
        )

    session_uuid = uuid.uuid4().hex
    session_rec = ScanSession(
        session_uuid=session_uuid,
        user_id=current_user.id,
        image_count=len(processed_pages),
        ocr_engine=engine_used,
        ocr_status=overall_status,
        duplicate_detected=1 if duplicate_book else 0,
        duplicate_book_id=duplicate_book.id if duplicate_book else None,
        combined_ocr_text=combined_text,
        extracted_json=json.dumps(extraction, ensure_ascii=False),
    )
    db.add(session_rec)
    db.commit()

    return {
        "scan_session_uuid": session_uuid,
        "ocr_status": overall_status,
        "ocr_engine": engine_used,
        "image_count": len(processed_pages),
        "images": processed_pages,
        "raw_text": combined_text,
        "fields": fields,
        "provenance": extraction["provenance"],
        "isbn_valid": extraction["isbn_valid"],
        "open_library_enriched": extraction["open_library_enriched"],
        "duplicate_alert": {
            "detected": bool(duplicate_book),
            "existing_book_id": duplicate_book.id if duplicate_book else None,
            "existing_book_code": duplicate_book.book_code if duplicate_book else None,
            "existing_title": duplicate_book.title if duplicate_book else None,
            "existing_copies_count": len(duplicate_book.copies) if duplicate_book else 0,
        },
    }


@router.post("/scan/rescan")
async def rescan_existing_image(
    file_path: str = Form(...),
    page_label: str = Form(default="Other"),
    _: User = Depends(require_roles("Administrator", "Librarian")),
):
    safe_rel = Path(file_path.lstrip("/"))
    full_path = (UPLOAD_DIR / safe_rel).resolve()
    if not str(full_path).startswith(str(UPLOAD_DIR.resolve())) or not full_path.exists():
        raise HTTPException(status_code=404, detail="Image file not found on server.")

    ocr_res = run_ocr_on_image(str(full_path))
    return {
        "file_path": file_path,
        "page_label": page_label,
        "ocr_text": ocr_res.get("text", ""),
        "ocr_confidence": ocr_res.get("confidence", 0.0),
        "ocr_status": ocr_res.get("status", "failed"),
        "error": ocr_res.get("error"),
    }

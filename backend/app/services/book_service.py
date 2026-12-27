import re
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from decimal import Decimal, InvalidOperation
from sqlalchemy.orm import Session
from sqlalchemy import func

from ..core.config import LOCAL_TIMEZONE
from ..models import Book, Author, Publisher, Department, BookCopy


def to_local_iso(dt: datetime | None) -> str | None:
    if dt is None:
        return None
    tz = ZoneInfo(LOCAL_TIMEZONE)
    if dt.tzinfo is None:
        # MySQL DATETIME stores naive server local/UTC; treat naive as local timezone
        localized = dt.replace(tzinfo=tz)
    else:
        localized = dt.astimezone(tz)
    return localized.isoformat()


def parse_price_numeric(price_str: str) -> Decimal | None:
    if not price_str:
        return None
    cleaned = re.sub(r"[^\d.]", "", price_str)
    if not cleaned:
        return None
    try:
        return Decimal(cleaned).quantize(Decimal("0.01"))
    except InvalidOperation:
        return None


def get_or_create_author(db: Session, name: str) -> Author | None:
    clean = re.sub(r"\s+", " ", (name or "").strip())
    if not clean:
        return None
    norm = clean.lower()
    author = db.query(Author).filter(Author.normalized_name == norm).first()
    if author:
        return author
    author = db.query(Author).filter(Author.name == clean).first()
    if author:
        return author
    author = Author(name=clean[:255], normalized_name=norm[:255])
    db.add(author)
    db.flush()
    return author


def get_or_create_publisher(db: Session, name: str, country: str = "") -> Publisher | None:
    clean = re.sub(r"\s+", " ", (name or "").strip())
    if not clean:
        return None
    pub = db.query(Publisher).filter(Publisher.name == clean[:255]).first()
    if pub:
        return pub
    pub = Publisher(name=clean[:255], country=(country or "")[:100])
    db.add(pub)
    db.flush()
    return pub


def get_or_create_department(db: Session, name: str) -> Department | None:
    clean = re.sub(r"\s+", " ", (name or "").strip())
    if not clean:
        return None
    dept = db.query(Department).filter(Department.name == clean[:150]).first()
    if dept:
        return dept
    # Generate short unique code from name
    words = re.findall(r"[A-Za-z0-9]+", clean.upper())
    base_code = "".join(w[0] for w in words[:4]) if len(words) > 1 else (words[0][:4] if words else "DEPT")
    code = base_code
    idx = 1
    while db.query(Department).filter(Department.code == code).first():
        code = f"{base_code[:15]}{idx}"
        idx += 1
    dept = Department(name=clean[:150], code=code[:20])
    db.add(dept)
    db.flush()
    return dept


def generate_next_book_code(db: Session) -> str:
    max_id = db.query(func.max(Book.id)).scalar() or 0
    seq = max_id + 1
    while True:
        code = f"BK{seq:04d}"
        if not db.query(Book.id).filter(Book.book_code == code).first():
            return code
        seq += 1


def generate_next_accession_number(db: Session) -> str:
    max_id = db.query(func.max(BookCopy.id)).scalar() or 0
    seq = max_id + 1
    while True:
        acc = f"ACC-{seq:06d}"
        if not db.query(BookCopy.id).filter(BookCopy.accession_number == acc).first():
            return acc
        seq += 1


def serialize_book(book: Book, include_details: bool = False) -> dict:
    data = {
        "id": book.id,
        "book_code": book.book_code,
        "title": book.title,
        "subtitle": book.subtitle or "",
        "author": book.author_text or "",
        "editor": book.editor or "",
        "publisher": book.publisher_text or "",
        "publication_year": book.publication_year or "",
        "copyright_year": book.copyright_year or "",
        "edition": book.edition or "",
        "isbn_10": book.isbn_10 or "",
        "isbn_13": book.isbn_13 or "",
        "isbn": book.isbn or book.isbn_13 or book.isbn_10 or "",
        "price": book.price or "",
        "price_numeric": float(book.price_numeric) if book.price_numeric is not None else None,
        "subject": book.subject or "",
        "department": book.department_rel.name if book.department_rel else "",
        "department_id": book.department_id,
        "language": book.language or "English",
        "pages": book.pages or "",
        "country": book.country or "",
        "notes": book.notes or "",
        "cover_image_path": book.cover_image_path or "",
        "copies_count": len(book.copies) if book.copies is not None else 0,
        "available_copies": sum(1 for c in (book.copies or []) if c.availability_status == "Available"),
        "availability_status": (
            "Available"
            if any(c.availability_status == "Available" for c in (book.copies or []))
            else "Unavailable"
        ),
        "accession_numbers": [c.accession_number for c in (book.copies or [])],
        "copies": [
            {
                "id": c.id,
                "accession_number": c.accession_number,
                "copy_number": c.copy_number,
                "shelf_location": c.shelf_location,
                "condition_status": c.condition_status,
                "availability_status": c.availability_status,
                "issued_to": c.issued_to or "",
                "qr_payload": c.qr_payload,
                "created_at": to_local_iso(c.created_at),
            }
            for c in (book.copies or [])
        ],
        "registered_by_name": book.registrar.full_name if book.registrar else "System",
        "created_at": to_local_iso(book.created_at),
        "updated_at": to_local_iso(book.updated_at),
    }
    if include_details:
        data["ocr_text"] = book.ocr_text or ""
        data["images"] = [
            {
                "id": img.id,
                "page_label": img.page_label,
                "sort_order": img.sort_order,
                "file_path": img.file_path,
                "original_filename": img.original_filename,
                "ocr_text": img.ocr_text or "",
                "ocr_confidence": float(img.ocr_confidence) if img.ocr_confidence is not None else None,
                "ocr_status": img.ocr_status,
                "created_at": to_local_iso(img.created_at),
            }
            for img in sorted((book.images or []), key=lambda x: x.sort_order)
        ]
        data["metadata_provenance"] = [
            {
                "field_name": m.field_name,
                "field_value": m.field_value,
                "confidence": float(m.confidence) if m.confidence is not None else None,
                "source_page": m.source_page,
                "extraction_source": m.extraction_source,
            }
            for m in (book.metadata_fields or [])
        ]
        data["registration_history"] = [
            {
                "id": h.id,
                "action_type": h.action_type,
                "copies_count": h.copies_count,
                "accession_numbers": h.accession_numbers,
                "registered_by_name": h.registered_by_name,
                "notes": h.notes,
                "registered_at": to_local_iso(h.registered_at),
            }
            for h in sorted((book.history or []), key=lambda x: x.registered_at or datetime.min, reverse=True)
        ]
    return data

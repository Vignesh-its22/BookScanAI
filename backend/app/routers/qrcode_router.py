import io
import json
import qrcode
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload

from ..database import get_db
from ..core.security import get_current_user
from ..models import User, Book, BookCopy
from ..services.book_service import to_local_iso

router = APIRouter(prefix="/api", tags=["QR Code & Accession"])


@router.get("/copies")
def list_copies(
    q: str = "",
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    query = (
        db.query(BookCopy)
        .join(Book, BookCopy.book_id == Book.id)
        .options(joinedload(BookCopy.book))
        .filter(Book.is_deleted == 0)
    )
    if q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(
            (BookCopy.accession_number.like(like))
            | (Book.book_code.like(like))
            | (Book.title.like(like))
        )
    copies = query.order_by(BookCopy.created_at.desc()).limit(limit).all()
    return [
        {
            "id": c.id,
            "book_id": c.book_id,
            "book_code": c.book.book_code if c.book else "",
            "book_title": c.book.title if c.book else "",
            "author": c.book.author_text if c.book else "",
            "accession_number": c.accession_number,
            "copy_number": c.copy_number,
            "shelf_location": c.shelf_location,
            "condition_status": c.condition_status,
            "availability_status": c.availability_status,
            "qr_payload": c.qr_payload,
            "created_at": to_local_iso(c.created_at),
        }
        for c in copies
    ]


@router.get("/copies/{copy_id}/qr")
def get_copy_qr_image(
    copy_id: int,
    db: Session = Depends(get_db),
):
    copy = (
        db.query(BookCopy)
        .options(joinedload(BookCopy.book))
        .filter(BookCopy.id == copy_id)
        .first()
    )
    if not copy or not copy.book:
        raise HTTPException(status_code=404, detail="Physical book copy not found.")

    payload = copy.qr_payload or json.dumps({
        "book_id": copy.book.book_code,
        "accession_number": copy.accession_number,
        "title": copy.book.title[:120],
    })

    qr = qrcode.QRCode(version=1, box_size=8, border=2)
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(fill_color="#12243B", back_color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return StreamingResponse(buf, media_type="image/png")

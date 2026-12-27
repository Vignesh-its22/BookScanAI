from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func

from ..database import get_db
from ..core.config import LOCAL_TIMEZONE
from ..core.security import get_current_user
from ..models import (
    User, Book, BookCopy, Author, Publisher, Department,
    ScanSession, RegistrationHistory
)
from ..services.book_service import to_local_iso

router = APIRouter(prefix="/api", tags=["Dashboard"])


@router.get("/dashboard")
def get_dashboard_stats(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    tz = ZoneInfo(LOCAL_TIMEZONE)
    now_local = datetime.now(tz)
    today_start = now_local.replace(hour=0, minute=0, second=0, microsecond=0).replace(tzinfo=None)
    month_start = now_local.replace(day=1, hour=0, minute=0, second=0, microsecond=0).replace(tzinfo=None)

    total_books = db.query(func.count(Book.id)).filter(Book.is_deleted == 0).scalar() or 0
    total_copies = (
        db.query(func.count(BookCopy.id))
        .join(Book, BookCopy.book_id == Book.id)
        .filter(Book.is_deleted == 0)
        .scalar()
        or 0
    )
    total_authors = (
        db.query(func.count(func.distinct(Book.author_id)))
        .filter(Book.is_deleted == 0, Book.author_id.isnot(None))
        .scalar()
        or 0
    )
    total_publishers = (
        db.query(func.count(func.distinct(Book.publisher_id)))
        .filter(Book.is_deleted == 0, Book.publisher_id.isnot(None))
        .scalar()
        or 0
    )
    books_today = (
        db.query(func.count(Book.id))
        .filter(Book.is_deleted == 0, Book.created_at >= today_start)
        .scalar()
        or 0
    )
    books_this_month = (
        db.query(func.count(Book.id))
        .filter(Book.is_deleted == 0, Book.created_at >= month_start)
        .scalar()
        or 0
    )
    total_departments = db.query(func.count(Department.id)).scalar() or 0
    duplicate_alerts = (
        db.query(func.count(ScanSession.id))
        .filter(ScanSession.duplicate_detected == 1)
        .scalar()
        or 0
    )

    # Month-wise registrations (last 12 months)
    twelve_months_ago = (now_local - timedelta(days=365)).replace(tzinfo=None)
    month_rows = (
        db.query(
            func.date_format(Book.created_at, "%Y-%m").label("ym"),
            func.count(Book.id).label("cnt"),
        )
        .filter(Book.is_deleted == 0, Book.created_at >= twelve_months_ago)
        .group_by("ym")
        .order_by("ym")
        .all()
    )
    books_by_month = [{"month": r.ym, "count": int(r.cnt)} for r in month_rows]

    # Books categorized by department
    dept_rows = (
        db.query(
            func.coalesce(Department.name, "Unassigned").label("dept"),
            func.count(Book.id).label("cnt"),
        )
        .outerjoin(Department, Book.department_id == Department.id)
        .filter(Book.is_deleted == 0)
        .group_by("dept")
        .order_by(func.count(Book.id).desc())
        .limit(10)
        .all()
    )
    books_by_department = [{"department": r.dept, "count": int(r.cnt)} for r in dept_rows]

    # Books by publication year
    year_rows = (
        db.query(Book.publication_year, func.count(Book.id).label("cnt"))
        .filter(Book.is_deleted == 0, Book.publication_year != "")
        .group_by(Book.publication_year)
        .order_by(Book.publication_year.asc())
        .limit(15)
        .all()
    )
    books_by_year = [{"year": r[0], "count": int(r[1])} for r in year_rows]

    # Top publishers
    pub_rows = (
        db.query(Book.publisher_text, func.count(Book.id).label("cnt"))
        .filter(Book.is_deleted == 0, Book.publisher_text != "")
        .group_by(Book.publisher_text)
        .order_by(func.count(Book.id).desc())
        .limit(8)
        .all()
    )
    books_by_publisher = [{"publisher": r[0], "count": int(r[1])} for r in pub_rows]

    # Recent book registration activity
    recent_rows = (
        db.query(RegistrationHistory)
        .order_by(RegistrationHistory.registered_at.desc())
        .limit(10)
        .all()
    )
    recent_activity = [
        {
            "id": h.id,
            "book_id": h.book_id,
            "book_code": h.book_code,
            "book_title": h.book_title,
            "action_type": h.action_type,
            "copies_count": h.copies_count,
            "accession_numbers": h.accession_numbers,
            "registered_by_name": h.registered_by_name,
            "registered_at": to_local_iso(h.registered_at),
        }
        for h in recent_rows
    ]

    return {
        "kpis": {
            "total_books": int(total_books),
            "total_copies": int(total_copies),
            "total_authors": int(total_authors),
            "total_publishers": int(total_publishers),
            "books_today": int(books_today),
            "books_this_month": int(books_this_month),
            "total_departments": int(total_departments),
            "duplicate_alerts": int(duplicate_alerts),
        },
        "charts": {
            "books_by_month": books_by_month,
            "books_by_department": books_by_department,
            "books_by_year": books_by_year,
            "books_by_publisher": books_by_publisher,
        },
        "recent_activity": recent_activity,
    }

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..core.config import LOCAL_TIMEZONE
from ..core.security import get_current_user
from ..models import User, RegistrationHistory
from ..services.book_service import to_local_iso

router = APIRouter(prefix="/api", tags=["Registration History"])


@router.get("/history")
def get_registration_history(
    period: str = Query(default="all", description="today | yesterday | week | month | custom | all"),
    date_from: str = "",
    date_to: str = "",
    action_type: str = "",
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    tz = ZoneInfo(LOCAL_TIMEZONE)
    now_local = datetime.now(tz)
    today_start = now_local.replace(hour=0, minute=0, second=0, microsecond=0).replace(tzinfo=None)

    query = db.query(RegistrationHistory)

    if period == "today":
        query = query.filter(RegistrationHistory.registered_at >= today_start)
    elif period == "yesterday":
        y_start = today_start - timedelta(days=1)
        query = query.filter(
            RegistrationHistory.registered_at >= y_start,
            RegistrationHistory.registered_at < today_start,
        )
    elif period == "week":
        w_start = today_start - timedelta(days=today_start.weekday())
        query = query.filter(RegistrationHistory.registered_at >= w_start)
    elif period == "month":
        m_start = today_start.replace(day=1)
        query = query.filter(RegistrationHistory.registered_at >= m_start)
    elif period == "custom":
        if date_from.strip():
            try:
                query = query.filter(RegistrationHistory.registered_at >= datetime.fromisoformat(date_from.strip()))
            except ValueError:
                pass
        if date_to.strip():
            try:
                dt_to = datetime.fromisoformat(
                    date_to.strip() + " 23:59:59" if len(date_to.strip()) == 10 else date_to.strip()
                )
                query = query.filter(RegistrationHistory.registered_at <= dt_to)
            except ValueError:
                pass

    if action_type.strip():
        query = query.filter(RegistrationHistory.action_type == action_type.strip())

    rows = query.order_by(RegistrationHistory.registered_at.desc()).limit(500).all()

    items = [
        {
            "id": r.id,
            "book_id": r.book_id,
            "book_code": r.book_code,
            "book_title": r.book_title,
            "action_type": r.action_type,
            "copies_count": r.copies_count,
            "accession_numbers": r.accession_numbers,
            "registered_by_name": r.registered_by_name,
            "notes": r.notes,
            "registered_at": to_local_iso(r.registered_at),
        }
        for r in rows
    ]

    return {
        "period": period,
        "timezone": LOCAL_TIMEZONE,
        "total": len(items),
        "items": items,
    }

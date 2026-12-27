import csv
import io
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, landscape
from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
from reportlab.lib.styles import getSampleStyleSheet

from ..database import get_db
from ..core.security import get_current_user
from ..models import User, Book, BookCopy, Department, RegistrationHistory
from ..services.book_service import to_local_iso

router = APIRouter(prefix="/api", tags=["Reports & Export"])

REPORT_TITLES = {
    "collection": "Total Book Collection Report",
    "author": "Author-Wise Book Report",
    "publisher": "Publisher-Wise Book Report",
    "department": "Department-Wise Book Report",
    "year": "Publication Year-Wise Report",
    "registration_date": "Date-Wise Registration Report",
    "accession": "College Library Accession Register",
    "price": "Book Price & Valuation Report",
}


def _build_report_data(report_type: str, db: Session, date_from: str = "", date_to: str = "") -> tuple[list[str], list[list]]:
    if report_type == "collection":
        books = (
            db.query(Book)
            .options(joinedload(Book.copies), joinedload(Book.department_rel))
            .filter(Book.is_deleted == 0)
            .order_by(Book.created_at.desc())
            .all()
        )
        headers = ["Book ID", "Title", "Author", "Publisher", "Year", "Edition", "ISBN", "Department", "Copies", "Registered At"]
        rows = [
            [
                b.book_code, b.title, b.author_text or "—", b.publisher_text or "—",
                b.publication_year or "—", b.edition or "—", b.isbn or "—",
                b.department_rel.name if b.department_rel else "Unassigned",
                len(b.copies), (to_local_iso(b.created_at) or "")[:19].replace("T", " "),
            ]
            for b in books
        ]
        return headers, rows

    if report_type == "author":
        data = (
            db.query(
                func.coalesce(func.nullif(Book.author_text, ""), "Unknown Author").label("author"),
                func.count(Book.id).label("titles"),
            )
            .filter(Book.is_deleted == 0)
            .group_by("author")
            .order_by(func.count(Book.id).desc())
            .all()
        )
        headers = ["Author Name", "Registered Titles"]
        rows = [[r.author, int(r.titles)] for r in data]
        return headers, rows

    if report_type == "publisher":
        data = (
            db.query(
                func.coalesce(func.nullif(Book.publisher_text, ""), "Unknown Publisher").label("pub"),
                func.count(Book.id).label("titles"),
            )
            .filter(Book.is_deleted == 0)
            .group_by("pub")
            .order_by(func.count(Book.id).desc())
            .all()
        )
        headers = ["Publisher Name", "Registered Titles"]
        rows = [[r.pub, int(r.titles)] for r in data]
        return headers, rows

    if report_type == "department":
        data = (
            db.query(
                func.coalesce(Department.name, "Unassigned").label("dept"),
                func.count(Book.id).label("titles"),
            )
            .outerjoin(Department, Book.department_id == Department.id)
            .filter(Book.is_deleted == 0)
            .group_by("dept")
            .order_by(func.count(Book.id).desc())
            .all()
        )
        headers = ["Department", "Registered Titles"]
        rows = [[r.dept, int(r.titles)] for r in data]
        return headers, rows

    if report_type == "year":
        data = (
            db.query(
                func.coalesce(func.nullif(Book.publication_year, ""), "Not Specified").label("yr"),
                func.count(Book.id).label("titles"),
            )
            .filter(Book.is_deleted == 0)
            .group_by("yr")
            .order_by(func.coalesce(func.nullif(Book.publication_year, ""), "0").desc())
            .all()
        )
        headers = ["Publication Year", "Registered Titles"]
        rows = [[r.yr, int(r.titles)] for r in data]
        return headers, rows

    if report_type == "registration_date":
        query = db.query(RegistrationHistory).order_by(RegistrationHistory.registered_at.desc())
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
        hist = query.all()
        headers = ["Date & Time", "Book ID", "Book Title", "Action", "Copies", "Accession Numbers", "Registered By"]
        rows = [
            [
                (to_local_iso(h.registered_at) or "")[:19].replace("T", " "),
                h.book_code, h.book_title, h.action_type, h.copies_count,
                h.accession_numbers or "—", h.registered_by_name,
            ]
            for h in hist
        ]
        return headers, rows

    if report_type == "accession":
        copies = (
            db.query(BookCopy)
            .join(Book, BookCopy.book_id == Book.id)
            .options(joinedload(BookCopy.book))
            .filter(Book.is_deleted == 0)
            .order_by(BookCopy.id.asc())
            .all()
        )
        headers = ["Accession Number", "Book ID", "Book Title", "Author", "Copy #", "Shelf", "Status", "Registered Date"]
        rows = [
            [
                c.accession_number, c.book.book_code, c.book.title, c.book.author_text or "—",
                c.copy_number, c.shelf_location, c.availability_status,
                (to_local_iso(c.created_at) or "")[:10],
            ]
            for c in copies
        ]
        return headers, rows

    if report_type == "price":
        books = (
            db.query(Book)
            .options(joinedload(Book.copies))
            .filter(Book.is_deleted == 0)
            .order_by(Book.created_at.desc())
            .all()
        )
        headers = ["Book ID", "Book Title", "Author", "Printed Price", "Copies", "Estimated Total Value"]
        rows = []
        for b in books:
            copies_n = len(b.copies)
            unit = float(b.price_numeric) if b.price_numeric is not None else 0.0
            total_val = round(unit * copies_n, 2) if unit else 0.0
            rows.append([
                b.book_code, b.title, b.author_text or "—",
                b.price or "Not Specified", copies_n,
                f"{total_val:.2f}" if total_val else "—",
            ])
        return headers, rows

    raise HTTPException(status_code=400, detail=f"Unknown report type '{report_type}'.")


@router.get("/reports/{report_type}")
def get_report(
    report_type: str,
    export: str = Query(default="json", description="json | xlsx | pdf | csv"),
    date_from: str = "",
    date_to: str = "",
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    if report_type not in REPORT_TITLES:
        raise HTTPException(status_code=404, detail="Report type not found.")

    title = REPORT_TITLES[report_type]
    headers, rows = _build_report_data(report_type, db, date_from, date_to)

    if export == "json":
        return {
            "report_type": report_type,
            "title": title,
            "headers": headers,
            "rows": rows,
            "total_rows": len(rows),
        }

    if export == "csv":
        buf = io.StringIO()
        writer = csv.writer(buf)
        writer.writerow(headers)
        writer.writerows(rows)
        data = buf.getvalue().encode("utf-8-sig")
        return StreamingResponse(
            io.BytesIO(data),
            media_type="text/csv",
            headers={"Content-Disposition": f'attachment; filename="bookscan_{report_type}.csv"'},
        )

    if export == "xlsx":
        wb = Workbook()
        ws = wb.active
        ws.title = report_type[:31]
        ws.append([title])
        ws["A1"].font = Font(bold=True, size=13, color="12243B")
        ws.append([])
        ws.append(headers)
        header_fill = PatternFill(start_color="12243B", end_color="12243B", fill_type="solid")
        header_font = Font(bold=True, color="FFFFFF")
        for col_idx in range(1, len(headers) + 1):
            cell = ws.cell(row=3, column=col_idx)
            cell.fill = header_fill
            cell.font = header_font
            cell.alignment = Alignment(horizontal="left")
        for r in rows:
            ws.append(r)
        for col in ws.columns:
            max_len = max(len(str(c.value or "")) for c in col)
            ws.column_dimensions[col[0].column_letter].width = min(max_len + 4, 45)
        out = io.BytesIO()
        wb.save(out)
        out.seek(0)
        return StreamingResponse(
            out,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="bookscan_{report_type}.xlsx"'},
        )

    if export == "pdf":
        out = io.BytesIO()
        doc = SimpleDocTemplate(out, pagesize=landscape(A4), leftMargin=24, rightMargin=24, topMargin=24, bottomMargin=24)
        styles = getSampleStyleSheet()
        elements = [
            Paragraph(f"<b>BOOKSCAN AI — {title}</b>", styles["Title"]),
            Spacer(1, 8),
        ]
        table_data = [headers] + [[str(cell)[:45] for cell in r] for r in rows]
        if len(table_data) == 1:
            table_data.append(["No records found"] + [""] * (len(headers) - 1))
        t = Table(table_data, repeatRows=1)
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#12243B")),
            ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#CBD5E1")),
            ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F8FAFC")]),
            ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
            ("LEFTPADDING", (0, 0), (-1, -1), 5),
            ("RIGHTPADDING", (0, 0), (-1, -1), 5),
        ]))
        elements.append(t)
        doc.build(elements)
        out.seek(0)
        return StreamingResponse(
            out,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="bookscan_{report_type}.pdf"'},
        )

    raise HTTPException(status_code=400, detail="Export format must be json, xlsx, pdf, or csv.")

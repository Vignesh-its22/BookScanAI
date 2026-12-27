import json
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_, desc, asc

from ..database import get_db
from ..core.security import get_current_user, require_roles
from ..models import (
    User, Book, BookCopy, BookImage, BookMetadata,
    RegistrationHistory, ScanSession, Department, Publisher
)
from ..schemas import BookCreate, BookUpdate, AddCopiesRequest, CopyStatusUpdate
from ..services.book_service import (
    get_or_create_author, get_or_create_publisher, get_or_create_department,
    generate_next_book_code, generate_next_accession_number,
    parse_price_numeric, serialize_book
)
from ..services.metadata_service import clean_isbn

router = APIRouter(prefix="/api", tags=["Books & Library"])


@router.get("/books/filters")
def get_filter_options(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    departments = db.query(Department).order_by(Department.name.asc()).all()
    publishers = db.query(Publisher).order_by(Publisher.name.asc()).all()
    years = (
        db.query(Book.publication_year)
        .filter(Book.is_deleted == 0, Book.publication_year != "")
        .distinct()
        .order_by(Book.publication_year.desc())
        .all()
    )
    return {
        "departments": [{"id": d.id, "name": d.name, "code": d.code} for d in departments],
        "publishers": [p.name for p in publishers],
        "years": [y[0] for y in years if y[0]],
    }


@router.get("/books/lookup-qr")
def lookup_by_qr(
    code: str = Query(..., min_length=1),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    q = code.strip()
    # Support JSON payload or plain Book ID / Accession Number
    if q.startswith("{"):
        try:
            parsed = json.loads(q)
            q = parsed.get("accession_number") or parsed.get("book_code") or q
        except Exception:
            pass

    copy = db.query(BookCopy).filter(BookCopy.accession_number == q).first()
    if copy and copy.book and copy.book.is_deleted == 0:
        return serialize_book(copy.book, include_details=True)

    book = (
        db.query(Book)
        .options(
            joinedload(Book.copies),
            joinedload(Book.images),
            joinedload(Book.metadata_fields),
            joinedload(Book.history),
            joinedload(Book.department_rel),
            joinedload(Book.registrar),
        )
        .filter(Book.is_deleted == 0, Book.book_code == q)
        .first()
    )
    if not book:
        raise HTTPException(status_code=404, detail=f"No book found for code '{q}'.")
    return serialize_book(book, include_details=True)


@router.get("/books")
def list_books(
    q: str = "",
    department_id: int | None = None,
    publication_year: str = "",
    publisher: str = "",
    date_from: str = "",
    date_to: str = "",
    sort_by: str = "created_at",
    sort_dir: str = "desc",
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=200),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    query = (
        db.query(Book)
        .options(
            joinedload(Book.copies),
            joinedload(Book.department_rel),
            joinedload(Book.registrar),
        )
        .filter(Book.is_deleted == 0)
    )

    if q.strip():
        like = f"%{q.strip()}%"
        copy_book_ids = (
            db.query(BookCopy.book_id)
            .filter(BookCopy.accession_number.like(like))
            .subquery()
        )
        query = query.filter(
            or_(
                Book.title.like(like),
                Book.subtitle.like(like),
                Book.author_text.like(like),
                Book.publisher_text.like(like),
                Book.isbn.like(like),
                Book.isbn_10.like(like),
                Book.isbn_13.like(like),
                Book.book_code.like(like),
                Book.subject.like(like),
                Book.id.in_(copy_book_ids),
            )
        )

    if department_id:
        query = query.filter(Book.department_id == department_id)
    if publication_year.strip():
        query = query.filter(Book.publication_year == publication_year.strip())
    if publisher.strip():
        query = query.filter(Book.publisher_text.like(f"%{publisher.strip()}%"))
    if date_from.strip():
        try:
            dt_from = datetime.fromisoformat(date_from.strip())
            query = query.filter(Book.created_at >= dt_from)
        except ValueError:
            pass
    if date_to.strip():
        try:
            dt_to = datetime.fromisoformat(date_to.strip() + " 23:59:59" if len(date_to.strip()) == 10 else date_to.strip())
            query = query.filter(Book.created_at <= dt_to)
        except ValueError:
            pass

    sort_col_map = {
        "created_at": Book.created_at,
        "title": Book.title,
        "author": Book.author_text,
        "publisher": Book.publisher_text,
        "publication_year": Book.publication_year,
        "book_code": Book.book_code,
    }
    sort_col = sort_col_map.get(sort_by, Book.created_at)
    query = query.order_by(asc(sort_col) if sort_dir == "asc" else desc(sort_col))

    total = query.count()
    items = query.offset((page - 1) * page_size).limit(page_size).all()

    return {
        "items": [serialize_book(b) for b in items],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": max(1, (total + page_size - 1) // page_size),
    }


@router.post("/books", status_code=201)
def create_book(
    payload: BookCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("Administrator", "Librarian")),
):
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Book title is required.")

    isbn_10 = clean_isbn(payload.isbn_10)
    isbn_13 = clean_isbn(payload.isbn_13)
    primary_isbn = clean_isbn(payload.isbn) or isbn_13 or isbn_10
    if len(primary_isbn) == 13 and not isbn_13:
        isbn_13 = primary_isbn
    elif len(primary_isbn) == 10 and not isbn_10:
        isbn_10 = primary_isbn

    try:
        author_obj = get_or_create_author(db, payload.author)
        pub_obj = get_or_create_publisher(db, payload.publisher, payload.country)
        dept_obj = get_or_create_department(db, payload.department or payload.subject)
        book_code = generate_next_book_code(db)

        cover_path = ""
        for img in payload.images:
            if img.page_label == "Front Cover":
                cover_path = img.file_path
                break
        if not cover_path and payload.images:
            cover_path = payload.images[0].file_path

        book = Book(
            book_code=book_code,
            title=title,
            subtitle=payload.subtitle.strip(),
            author_text=payload.author.strip(),
            editor=payload.editor.strip(),
            publisher_text=payload.publisher.strip(),
            publication_year=payload.publication_year.strip()[:10],
            copyright_year=payload.copyright_year.strip()[:10],
            edition=payload.edition.strip()[:100],
            isbn_10=isbn_10[:20],
            isbn_13=isbn_13[:20],
            isbn=primary_isbn[:30],
            price=payload.price.strip()[:50],
            price_numeric=parse_price_numeric(payload.price),
            subject=payload.subject.strip()[:200],
            department_id=dept_obj.id if dept_obj else None,
            author_id=author_obj.id if author_obj else None,
            publisher_id=pub_obj.id if pub_obj else None,
            language=(payload.language or "English").strip()[:80],
            pages=payload.pages.strip()[:30],
            country=payload.country.strip()[:100],
            notes=payload.notes.strip(),
            cover_image_path=cover_path,
            ocr_text=payload.ocr_text,
            registered_by=current_user.id,
        )
        db.add(book)
        db.flush()

        # Create physical copies with unique accession numbers & QR payloads
        accession_list = []
        for idx in range(1, payload.copies_count + 1):
            acc_num = generate_next_accession_number(db)
            qr_data = json.dumps({
                "book_id": book.book_code,
                "accession_number": acc_num,
                "title": book.title[:120],
            })
            copy_rec = BookCopy(
                book_id=book.id,
                accession_number=acc_num,
                copy_number=idx,
                shelf_location=payload.shelf_location.strip() or "Main Stack",
                condition_status="New",
                availability_status="Available",
                qr_payload=qr_data,
                registered_by=current_user.id,
            )
            db.add(copy_rec)
            db.flush()
            accession_list.append(acc_num)

        # Save scanned images
        scan_session = None
        if payload.scan_session_uuid:
            scan_session = (
                db.query(ScanSession)
                .filter(ScanSession.session_uuid == payload.scan_session_uuid)
                .first()
            )
            if scan_session:
                scan_session.book_id = book.id

        for idx, img in enumerate(payload.images):
            db.add(BookImage(
                book_id=book.id,
                scan_session_id=scan_session.id if scan_session else None,
                page_label=img.page_label if img.page_label in (
                    "Front Cover", "Back Cover", "Title Page", "Copyright Page", "ISBN Page", "Other"
                ) else "Other",
                sort_order=img.sort_order if img.sort_order is not None else idx,
                file_path=img.file_path,
                original_filename=img.original_filename,
                ocr_text=img.ocr_text,
                ocr_confidence=img.ocr_confidence,
                ocr_status=img.ocr_status if img.ocr_status in ("success", "failed", "pending") else "success",
            ))

        # Save metadata provenance
        for mp in payload.metadata_provenance:
            db.add(BookMetadata(
                book_id=book.id,
                field_name=mp.field_name,
                field_value=mp.field_value,
                confidence=mp.confidence,
                source_page=mp.source_page,
                extraction_source=mp.extraction_source if mp.extraction_source in ("OCR", "OpenLibrary", "Manual") else "Manual",
            ))

        # Record chronological registration history
        db.add(RegistrationHistory(
            book_id=book.id,
            book_code=book.book_code,
            book_title=book.title,
            action_type="REGISTERED",
            copies_count=payload.copies_count,
            accession_numbers=", ".join(accession_list),
            registered_by=current_user.id,
            registered_by_name=current_user.full_name,
            notes=f"Initial registration ({payload.copies_count} physical {'copy' if payload.copies_count == 1 else 'copies'})",
        ))

        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Database transaction failed: {exc}")

    created = (
        db.query(Book)
        .options(
            joinedload(Book.copies),
            joinedload(Book.images),
            joinedload(Book.metadata_fields),
            joinedload(Book.history),
            joinedload(Book.department_rel),
            joinedload(Book.registrar),
        )
        .filter(Book.id == book.id)
        .first()
    )
    return serialize_book(created, include_details=True)


@router.get("/books/{book_id}")
def get_book(
    book_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    book = (
        db.query(Book)
        .options(
            joinedload(Book.copies),
            joinedload(Book.images),
            joinedload(Book.metadata_fields),
            joinedload(Book.history),
            joinedload(Book.department_rel),
            joinedload(Book.registrar),
        )
        .filter(Book.id == book_id, Book.is_deleted == 0)
        .first()
    )
    if not book:
        raise HTTPException(status_code=404, detail="Book record not found.")
    return serialize_book(book, include_details=True)


@router.put("/books/{book_id}")
def update_book(
    book_id: int,
    payload: BookUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("Administrator", "Librarian")),
):
    book = db.query(Book).filter(Book.id == book_id, Book.is_deleted == 0).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book record not found.")

    if payload.title is not None:
        if not payload.title.strip():
            raise HTTPException(status_code=400, detail="Book title cannot be empty.")
        book.title = payload.title.strip()
    if payload.subtitle is not None:
        book.subtitle = payload.subtitle.strip()
    if payload.author is not None:
        book.author_text = payload.author.strip()
        auth_obj = get_or_create_author(db, payload.author)
        book.author_id = auth_obj.id if auth_obj else None
    if payload.editor is not None:
        book.editor = payload.editor.strip()
    if payload.publisher is not None:
        book.publisher_text = payload.publisher.strip()
        pub_obj = get_or_create_publisher(db, payload.publisher, payload.country or book.country)
        book.publisher_id = pub_obj.id if pub_obj else None
    if payload.publication_year is not None:
        book.publication_year = payload.publication_year.strip()[:10]
    if payload.copyright_year is not None:
        book.copyright_year = payload.copyright_year.strip()[:10]
    if payload.edition is not None:
        book.edition = payload.edition.strip()[:100]
    if payload.isbn_10 is not None:
        book.isbn_10 = clean_isbn(payload.isbn_10)[:20]
    if payload.isbn_13 is not None:
        book.isbn_13 = clean_isbn(payload.isbn_13)[:20]
    if payload.isbn is not None:
        book.isbn = clean_isbn(payload.isbn)[:30]
    if payload.price is not None:
        book.price = payload.price.strip()[:50]
        book.price_numeric = parse_price_numeric(payload.price)
    if payload.subject is not None:
        book.subject = payload.subject.strip()[:200]
    if payload.department is not None:
        dept_obj = get_or_create_department(db, payload.department)
        book.department_id = dept_obj.id if dept_obj else None
    if payload.language is not None:
        book.language = payload.language.strip()[:80]
    if payload.pages is not None:
        book.pages = payload.pages.strip()[:30]
    if payload.country is not None:
        book.country = payload.country.strip()[:100]
    if payload.notes is not None:
        book.notes = payload.notes.strip()

    db.add(RegistrationHistory(
        book_id=book.id,
        book_code=book.book_code,
        book_title=book.title,
        action_type="UPDATED",
        copies_count=len(book.copies),
        accession_numbers=", ".join(c.accession_number for c in book.copies),
        registered_by=current_user.id,
        registered_by_name=current_user.full_name,
        notes="Metadata updated",
    ))

    db.commit()
    return get_book(book_id, db, current_user)


@router.post("/books/{book_id}/copies", status_code=201)
def add_physical_copies(
    book_id: int,
    payload: AddCopiesRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("Administrator", "Librarian")),
):
    book = db.query(Book).filter(Book.id == book_id, Book.is_deleted == 0).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book record not found.")

    existing_count = len(book.copies)
    new_accessions = []
    try:
        for i in range(1, payload.copies_count + 1):
            acc = generate_next_accession_number(db)
            qr_data = json.dumps({
                "book_id": book.book_code,
                "accession_number": acc,
                "title": book.title[:120],
            })
            copy_rec = BookCopy(
                book_id=book.id,
                accession_number=acc,
                copy_number=existing_count + i,
                shelf_location=payload.shelf_location.strip() or "Main Stack",
                condition_status=payload.condition_status if payload.condition_status in ("New", "Good", "Fair", "Damaged", "Lost") else "New",
                availability_status="Available",
                qr_payload=qr_data,
                registered_by=current_user.id,
            )
            db.add(copy_rec)
            db.flush()
            new_accessions.append(acc)

        db.add(RegistrationHistory(
            book_id=book.id,
            book_code=book.book_code,
            book_title=book.title,
            action_type="COPY_ADDED",
            copies_count=payload.copies_count,
            accession_numbers=", ".join(new_accessions),
            registered_by=current_user.id,
            registered_by_name=current_user.full_name,
            notes=payload.notes or f"Added {payload.copies_count} additional physical copy/copies",
        ))
        db.commit()
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Could not add copies: {exc}")

    return {
        "message": f"Added {len(new_accessions)} physical copy/copies.",
        "accession_numbers": new_accessions,
        "book": get_book(book_id, db, current_user),
    }


@router.patch("/copies/{copy_id}/status")
def update_copy_status(
    copy_id: int,
    payload: CopyStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("Administrator", "Librarian")),
):
    allowed = {"Available", "Issued", "Reserved", "Maintenance"}
    if payload.availability_status not in allowed:
        raise HTTPException(status_code=400, detail=f"Status must be one of: {', '.join(sorted(allowed))}")

    copy = db.query(BookCopy).filter(BookCopy.id == copy_id).first()
    if not copy or not copy.book or copy.book.is_deleted:
        raise HTTPException(status_code=404, detail="Physical book copy not found.")

    if payload.availability_status == "Issued" and not payload.issued_to.strip():
        raise HTTPException(status_code=400, detail="Please enter the borrower's name or ID when issuing a book.")

    copy.availability_status = payload.availability_status
    copy.issued_to = payload.issued_to.strip()[:150] if payload.availability_status in ("Issued", "Reserved") else ""

    note_text = payload.notes.strip()
    if not note_text:
        if payload.availability_status == "Issued":
            note_text = f"Copy {copy.accession_number} issued to {copy.issued_to} (marked Unavailable)"
        elif payload.availability_status == "Available":
            note_text = f"Copy {copy.accession_number} returned (marked Available)"
        else:
            note_text = f"Copy {copy.accession_number} marked {payload.availability_status}"

    db.add(RegistrationHistory(
        book_id=copy.book.id,
        book_code=copy.book.book_code,
        book_title=copy.book.title,
        action_type="UPDATED",
        copies_count=1,
        accession_numbers=copy.accession_number,
        registered_by=current_user.id,
        registered_by_name=current_user.full_name,
        notes=note_text[:500],
    ))
    db.commit()
    return {
        "message": note_text,
        "book": get_book(copy.book.id, db, current_user),
    }


@router.delete("/books/{book_id}")
def delete_book(
    book_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles("Administrator", "Librarian")),
):
    book = db.query(Book).filter(Book.id == book_id, Book.is_deleted == 0).first()
    if not book:
        raise HTTPException(status_code=404, detail="Book record not found.")

    # Safe soft-delete policy preserves audit & accession history
    book.is_deleted = 1
    db.add(RegistrationHistory(
        book_id=book.id,
        book_code=book.book_code,
        book_title=book.title,
        action_type="DELETED",
        copies_count=len(book.copies),
        accession_numbers=", ".join(c.accession_number for c in book.copies),
        registered_by=current_user.id,
        registered_by_name=current_user.full_name,
        notes="Book archived / soft-deleted from active catalog",
    ))
    db.commit()
    return {"message": f"Book {book.book_code} removed from active catalog."}

from datetime import datetime
from decimal import Decimal
from sqlalchemy import (
    String, Integer, DateTime, Text, ForeignKey, Numeric, Enum as SAEnum, SmallInteger
)
from sqlalchemy.dialects.mysql import LONGTEXT
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.sql import func
from ..database import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    username: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(180), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(
        SAEnum("Administrator", "Librarian", "Viewer", name="user_role_enum"),
        nullable=False,
        default="Librarian",
    )
    is_active: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now(), nullable=False
    )


class Department(Base):
    __tablename__ = "departments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(150), unique=True, nullable=False)
    code: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)

    books: Mapped[list["Book"]] = relationship("Book", back_populates="department_rel")


class Author(Base):
    __tablename__ = "authors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    normalized_name: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)

    books: Mapped[list["Book"]] = relationship("Book", back_populates="author_rel")


class Publisher(Base):
    __tablename__ = "publishers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    country: Mapped[str] = mapped_column(String(100), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)

    books: Mapped[list["Book"]] = relationship("Book", back_populates="publisher_rel")


class Book(Base):
    __tablename__ = "books"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    book_code: Mapped[str] = mapped_column(String(30), unique=True, index=True, nullable=False)
    title: Mapped[str] = mapped_column(String(500), nullable=False)
    subtitle: Mapped[str] = mapped_column(String(500), default="")
    author_text: Mapped[str] = mapped_column(String(500), default="")
    editor: Mapped[str] = mapped_column(String(300), default="")
    publisher_text: Mapped[str] = mapped_column(String(300), default="")
    publication_year: Mapped[str] = mapped_column(String(10), default="", index=True)
    copyright_year: Mapped[str] = mapped_column(String(10), default="")
    edition: Mapped[str] = mapped_column(String(100), default="")
    isbn_10: Mapped[str] = mapped_column(String(20), default="", index=True)
    isbn_13: Mapped[str] = mapped_column(String(20), default="", index=True)
    isbn: Mapped[str] = mapped_column(String(30), default="", index=True)
    price: Mapped[str] = mapped_column(String(50), default="")
    price_numeric: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    subject: Mapped[str] = mapped_column(String(200), default="")
    department_id: Mapped[int | None] = mapped_column(ForeignKey("departments.id", ondelete="SET NULL"), nullable=True)
    author_id: Mapped[int | None] = mapped_column(ForeignKey("authors.id", ondelete="SET NULL"), nullable=True)
    publisher_id: Mapped[int | None] = mapped_column(ForeignKey("publishers.id", ondelete="SET NULL"), nullable=True)
    language: Mapped[str] = mapped_column(String(80), default="English")
    pages: Mapped[str] = mapped_column(String(30), default="")
    country: Mapped[str] = mapped_column(String(100), default="")
    notes: Mapped[str] = mapped_column(Text, default="")
    cover_image_path: Mapped[str] = mapped_column(String(500), default="")
    ocr_text: Mapped[str] = mapped_column(LONGTEXT, default="")
    registered_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    is_deleted: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False, index=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now(), nullable=False
    )

    department_rel: Mapped[Department | None] = relationship("Department", back_populates="books")
    author_rel: Mapped[Author | None] = relationship("Author", back_populates="books")
    publisher_rel: Mapped[Publisher | None] = relationship("Publisher", back_populates="books")
    registrar: Mapped[User | None] = relationship("User")
    copies: Mapped[list["BookCopy"]] = relationship("BookCopy", back_populates="book", cascade="all, delete-orphan")
    images: Mapped[list["BookImage"]] = relationship("BookImage", back_populates="book", cascade="all, delete-orphan")
    metadata_fields: Mapped[list["BookMetadata"]] = relationship(
        "BookMetadata", back_populates="book", cascade="all, delete-orphan"
    )
    history: Mapped[list["RegistrationHistory"]] = relationship(
        "RegistrationHistory", back_populates="book", cascade="all, delete-orphan"
    )


class BookCopy(Base):
    __tablename__ = "book_copies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id", ondelete="CASCADE"), nullable=False, index=True)
    accession_number: Mapped[str] = mapped_column(String(40), unique=True, nullable=False, index=True)
    copy_number: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    shelf_location: Mapped[str] = mapped_column(String(100), default="Main Stack")
    condition_status: Mapped[str] = mapped_column(
        SAEnum("New", "Good", "Fair", "Damaged", "Lost", name="copy_condition_enum"),
        nullable=False,
        default="New",
    )
    availability_status: Mapped[str] = mapped_column(
        SAEnum("Available", "Issued", "Reserved", "Maintenance", name="copy_avail_enum"),
        nullable=False,
        default="Available",
    )
    issued_to: Mapped[str] = mapped_column(String(150), default="")
    qr_payload: Mapped[str] = mapped_column(String(500), default="")
    registered_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)

    book: Mapped[Book] = relationship("Book", back_populates="copies")


class ScanSession(Base):
    __tablename__ = "scan_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    session_uuid: Mapped[str] = mapped_column(String(64), unique=True, nullable=False)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    book_id: Mapped[int | None] = mapped_column(ForeignKey("books.id", ondelete="SET NULL"), nullable=True)
    image_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    ocr_engine: Mapped[str] = mapped_column(String(60), nullable=False, default="rapidocr")
    ocr_status: Mapped[str] = mapped_column(
        SAEnum("processing", "completed", "partial", "failed", name="scan_status_enum"),
        nullable=False,
        default="completed",
    )
    duplicate_detected: Mapped[int] = mapped_column(SmallInteger, nullable=False, default=0, index=True)
    duplicate_book_id: Mapped[int | None] = mapped_column(ForeignKey("books.id", ondelete="SET NULL"), nullable=True)
    combined_ocr_text: Mapped[str] = mapped_column(LONGTEXT, default="")
    extracted_json: Mapped[str] = mapped_column(LONGTEXT, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False, index=True)


class BookImage(Base):
    __tablename__ = "book_images"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    book_id: Mapped[int | None] = mapped_column(ForeignKey("books.id", ondelete="CASCADE"), nullable=True, index=True)
    scan_session_id: Mapped[int | None] = mapped_column(
        ForeignKey("scan_sessions.id", ondelete="SET NULL"), nullable=True
    )
    page_label: Mapped[str] = mapped_column(
        SAEnum(
            "Front Cover", "Back Cover", "Title Page", "Copyright Page", "ISBN Page", "Other",
            name="page_label_enum",
        ),
        nullable=False,
        default="Other",
    )
    sort_order: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    file_path: Mapped[str] = mapped_column(String(500), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), default="")
    ocr_text: Mapped[str] = mapped_column(LONGTEXT, default="")
    ocr_confidence: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
    ocr_status: Mapped[str] = mapped_column(
        SAEnum("success", "failed", "pending", name="image_ocr_status_enum"),
        nullable=False,
        default="success",
    )
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False)

    book: Mapped[Book | None] = relationship("Book", back_populates="images")


class BookMetadata(Base):
    __tablename__ = "book_metadata"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id", ondelete="CASCADE"), nullable=False, index=True)
    field_name: Mapped[str] = mapped_column(String(80), nullable=False, index=True)
    field_value: Mapped[str] = mapped_column(Text, default="")
    confidence: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
    source_page: Mapped[str] = mapped_column(String(80), default="Manual")
    extraction_source: Mapped[str] = mapped_column(
        SAEnum("OCR", "OpenLibrary", "Manual", name="meta_source_enum"),
        nullable=False,
        default="Manual",
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, server_default=func.now(), onupdate=func.now(), nullable=False
    )

    book: Mapped[Book] = relationship("Book", back_populates="metadata_fields")


class RegistrationHistory(Base):
    __tablename__ = "registration_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    book_id: Mapped[int] = mapped_column(ForeignKey("books.id", ondelete="CASCADE"), nullable=False, index=True)
    book_code: Mapped[str] = mapped_column(String(30), nullable=False)
    book_title: Mapped[str] = mapped_column(String(500), nullable=False)
    action_type: Mapped[str] = mapped_column(
        SAEnum("REGISTERED", "COPY_ADDED", "UPDATED", "DELETED", name="reg_action_enum"),
        nullable=False,
        default="REGISTERED",
    )
    copies_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    accession_numbers: Mapped[str] = mapped_column(Text, default="")
    registered_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    registered_by_name: Mapped[str] = mapped_column(String(150), nullable=False, default="System")
    notes: Mapped[str] = mapped_column(String(500), default="")
    registered_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now(), nullable=False, index=True)

    book: Mapped[Book] = relationship("Book", back_populates="history")

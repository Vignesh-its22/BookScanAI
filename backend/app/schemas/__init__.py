from pydantic import BaseModel, Field, ConfigDict


class LoginRequest(BaseModel):
    username: str
    password: str


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=80)
    full_name: str = Field(min_length=2, max_length=150)
    email: str = Field(min_length=5, max_length=180)
    password: str = Field(min_length=6, max_length=128)
    role: str = "Librarian"


class UserUpdate(BaseModel):
    full_name: str | None = None
    email: str | None = None
    role: str | None = None
    is_active: int | None = None
    password: str | None = None


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    full_name: str
    email: str
    role: str
    is_active: int
    created_at: str | None = None


class ScannedImageIn(BaseModel):
    file_path: str
    original_filename: str = ""
    page_label: str = "Other"
    sort_order: int = 0
    ocr_text: str = ""
    ocr_confidence: float | None = None
    ocr_status: str = "success"


class MetadataProvenanceIn(BaseModel):
    field_name: str
    field_value: str = ""
    confidence: float | None = None
    source_page: str = "Manual"
    extraction_source: str = "Manual"


class BookCreate(BaseModel):
    title: str = Field(min_length=1, max_length=500)
    subtitle: str = ""
    author: str = ""
    editor: str = ""
    publisher: str = ""
    publication_year: str = ""
    copyright_year: str = ""
    edition: str = ""
    isbn_10: str = ""
    isbn_13: str = ""
    isbn: str = ""
    price: str = ""
    subject: str = ""
    department: str = ""
    language: str = "English"
    pages: str = ""
    country: str = ""
    notes: str = ""
    copies_count: int = Field(default=1, ge=1, le=500)
    shelf_location: str = "Main Stack"
    scan_session_uuid: str = ""
    ocr_text: str = ""
    images: list[ScannedImageIn] = []
    metadata_provenance: list[MetadataProvenanceIn] = []


class BookUpdate(BaseModel):
    title: str | None = None
    subtitle: str | None = None
    author: str | None = None
    editor: str | None = None
    publisher: str | None = None
    publication_year: str | None = None
    copyright_year: str | None = None
    edition: str | None = None
    isbn_10: str | None = None
    isbn_13: str | None = None
    isbn: str | None = None
    price: str | None = None
    subject: str | None = None
    department: str | None = None
    language: str | None = None
    pages: str | None = None
    country: str | None = None
    notes: str | None = None


class AddCopiesRequest(BaseModel):
    copies_count: int = Field(default=1, ge=1, le=200)
    shelf_location: str = "Main Stack"
    condition_status: str = "New"
    notes: str = ""


class CopyStatusUpdate(BaseModel):
    availability_status: str = Field(description="Available | Issued | Reserved | Maintenance")
    issued_to: str = ""
    notes: str = ""

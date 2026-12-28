from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .core.config import CORS_ORIGINS, UPLOAD_DIR
from .core.security import hash_password
from .database import Base, engine, SessionLocal
from .models import User, Department
from .routers import auth, scan, books, dashboard, history, qrcode_router, reports


def _seed_defaults():
    db = SessionLocal()
    try:
        if db.query(User).count() == 0:
            db.add_all([
                User(
                    username="admin",
                    full_name="Library Administrator",
                    email="admin@college.edu",
                    password_hash=hash_password("Admin@123"),
                    role="Administrator",
                    is_active=1,
                ),
                User(
                    username="librarian",
                    full_name="Chief Librarian",
                    email="librarian@college.edu",
                    password_hash=hash_password("Librarian@123"),
                    role="Librarian",
                    is_active=1,
                ),
                User(
                    username="viewer",
                    full_name="Faculty Viewer",
                    email="viewer@college.edu",
                    password_hash=hash_password("Viewer@123"),
                    role="Viewer",
                    is_active=1,
                ),
            ])

        default_depts = [
            ("Computer Science & Engineering", "CSE"),
            ("Electronics & Communication", "ECE"),
            ("Mechanical Engineering", "MECH"),
            ("Civil Engineering", "CIVIL"),
            ("Mathematics", "MATH"),
            ("Physics", "PHY"),
            ("Chemistry", "CHEM"),
            ("Management & Commerce", "MGMT"),
            ("Humanities & Social Sciences", "HSS"),
        ]
        for name, code in default_depts:
            if not db.query(Department).filter(Department.name == name).first():
                db.add(Department(name=name, code=code))

        db.commit()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    _seed_defaults()
    yield


app = FastAPI(
    title="BookScan AI — Smart College Library API",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_origin_regex=r"^https?://(.*:(5173|4173)|.*\.(vercel\.app|onrender\.com|app\.github\.dev|github\.io))$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")

app.include_router(auth.router)
app.include_router(scan.router)
app.include_router(books.router)
app.include_router(dashboard.router)
app.include_router(history.router)
app.include_router(qrcode_router.router)
app.include_router(reports.router)


@app.get("/")
def root():
    return {
        "name": "BookScan AI API",
        "version": "2.0.0",
        "status": "running",
    }

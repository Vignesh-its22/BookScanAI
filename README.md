# BOOKSCAN AI — Intelligent Book Recognition & Smart College Library Management System

A full-stack, AI-assisted college library management platform built with **React + Vite**, **FastAPI**, **OpenCV + RapidOCR / Tesseract OCR**, and **MySQL 8 + SQLAlchemy ORM**.

## Architecture & Project Structure

```text
BookScanAI/
├── frontend/                  # React + Vite + React Router + Recharts + Lucide
│   └── src/
│       ├── components/        # ConfirmModal, QRModal
│       ├── hooks/             # useAuth (JWT + RBAC)
│       ├── layouts/           # AppLayout (Navy-blue responsive sidebar & topbar)
│       ├── pages/             # Dashboard, Scanner, Library, BookDetails, History, QRLabels, Reports, Users, Login
│       └── services/          # Axios API client
├── backend/                   # FastAPI REST API
│   ├── app/
│   │   ├── core/              # Config, JWT & bcrypt security, RBAC guards
│   │   ├── models/            # 10 SQLAlchemy ORM models
│   │   ├── schemas/           # Pydantic v2 validation schemas
│   │   ├── services/          # OpenCV preprocessing, RapidOCR/Tesseract, Metadata & ISBN extractor, Book service
│   │   ├── routers/           # auth, scan, books, dashboard, history, qrcode_router, reports
│   │   ├── database.py
│   │   └── main.py
│   ├── uploads/               # Stored scanned book page images
│   └── requirements.txt
├── database/
│   └── schema.sql             # Complete MySQL 8 schema (10 relational tables)
└── .env.example
```

## Prerequisites
- **Python 3.11+**
- **Node.js 18+**
- **MySQL 8.0+**
- Optional: **Tesseract OCR** (RapidOCR ONNXRuntime is bundled via `requirements.txt` and works out-of-the-box on Windows without external binaries; Tesseract is used automatically as a fallback if present on `PATH`).

## 1. MySQL Database Setup
Run the schema script in MySQL 8:
```sql
SOURCE database/schema.sql;
```
Or via CLI:
```powershell
mysql -u root -p < database/schema.sql
```

## 2. Backend Setup
```powershell
cd backend
pip install -r requirements.txt
copy .env.example .env
# Edit backend/.env with your MySQL username, password, and SECRET_KEY
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```
Interactive API docs: `http://127.0.0.1:8000/docs`

### Default Seeded Accounts (Created Automatically on First Startup)
| Role | Username | Password |
|---|---|---|
| Administrator | `admin` | `Admin@123` |
| Librarian | `librarian` | `Librarian@123` |
| Viewer | `viewer` | `Viewer@123` |

## 3. Frontend Setup
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

## Core API Endpoints
- `POST /api/auth/login`, `GET /api/auth/me`, `GET/POST/PUT/DELETE /api/users`
- `POST /api/scan`, `POST /api/scan/rescan`
- `GET/POST /api/books`, `GET/PUT/DELETE /api/books/{id}`, `POST /api/books/{id}/copies`, `GET /api/books/lookup-qr`
- `GET /api/dashboard`
- `GET /api/history`
- `GET /api/copies`, `GET /api/copies/{copy_id}/qr`
- `GET /api/reports/{report_type}?export=json|xlsx|pdf|csv`

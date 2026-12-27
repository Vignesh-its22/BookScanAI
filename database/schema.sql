-- BOOKSCAN AI — Smart College Library Management System
-- MySQL 8.0+ Relational Database Schema

CREATE DATABASE IF NOT EXISTS bookscan_ai
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE bookscan_ai;

-- 1. Users & Role-Based Access Control
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(80) NOT NULL UNIQUE,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(180) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('Administrator', 'Librarian', 'Viewer') NOT NULL DEFAULT 'Librarian',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_users_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. College Departments
CREATE TABLE IF NOT EXISTS departments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(150) NOT NULL UNIQUE,
  code VARCHAR(20) NOT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Authors
CREATE TABLE IF NOT EXISTS authors (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL UNIQUE,
  normalized_name VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_authors_norm (normalized_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Publishers
CREATE TABLE IF NOT EXISTS publishers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(255) NOT NULL UNIQUE,
  country VARCHAR(100) DEFAULT '',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Books (Master Bibliographic Record)
CREATE TABLE IF NOT EXISTS books (
  id INT AUTO_INCREMENT PRIMARY KEY,
  book_code VARCHAR(30) NOT NULL UNIQUE,
  title VARCHAR(500) NOT NULL,
  subtitle VARCHAR(500) DEFAULT '',
  author_text VARCHAR(500) DEFAULT '',
  editor VARCHAR(300) DEFAULT '',
  publisher_text VARCHAR(300) DEFAULT '',
  publication_year VARCHAR(10) DEFAULT '',
  copyright_year VARCHAR(10) DEFAULT '',
  edition VARCHAR(100) DEFAULT '',
  isbn_10 VARCHAR(20) DEFAULT '',
  isbn_13 VARCHAR(20) DEFAULT '',
  isbn VARCHAR(30) DEFAULT '',
  price VARCHAR(50) DEFAULT '',
  price_numeric DECIMAL(10,2) DEFAULT NULL,
  subject VARCHAR(200) DEFAULT '',
  department_id INT DEFAULT NULL,
  author_id INT DEFAULT NULL,
  publisher_id INT DEFAULT NULL,
  language VARCHAR(80) DEFAULT 'English',
  pages VARCHAR(30) DEFAULT '',
  country VARCHAR(100) DEFAULT '',
  notes TEXT,
  cover_image_path VARCHAR(500) DEFAULT '',
  ocr_text LONGTEXT,
  registered_by INT DEFAULT NULL,
  is_deleted TINYINT(1) NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_books_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL,
  CONSTRAINT fk_books_author FOREIGN KEY (author_id) REFERENCES authors(id) ON DELETE SET NULL,
  CONSTRAINT fk_books_publisher FOREIGN KEY (publisher_id) REFERENCES publishers(id) ON DELETE SET NULL,
  CONSTRAINT fk_books_user FOREIGN KEY (registered_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_books_title (title(191)),
  INDEX idx_books_isbn (isbn),
  INDEX idx_books_isbn13 (isbn_13),
  INDEX idx_books_isbn10 (isbn_10),
  INDEX idx_books_created (created_at),
  INDEX idx_books_year (publication_year),
  INDEX idx_books_deleted (is_deleted)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Physical Book Copies (Each physical copy has a unique Accession Number)
CREATE TABLE IF NOT EXISTS book_copies (
  id INT AUTO_INCREMENT PRIMARY KEY,
  book_id INT NOT NULL,
  accession_number VARCHAR(40) NOT NULL UNIQUE,
  copy_number INT NOT NULL DEFAULT 1,
  shelf_location VARCHAR(100) DEFAULT 'Main Stack',
  condition_status ENUM('New', 'Good', 'Fair', 'Damaged', 'Lost') NOT NULL DEFAULT 'New',
  availability_status ENUM('Available', 'Issued', 'Reserved', 'Maintenance') NOT NULL DEFAULT 'Available',
  issued_to VARCHAR(150) DEFAULT '',
  qr_payload VARCHAR(500) DEFAULT '',
  registered_by INT DEFAULT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_copies_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  CONSTRAINT fk_copies_user FOREIGN KEY (registered_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_copies_book (book_id),
  INDEX idx_copies_accession (accession_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Scan Sessions (Tracks multi-page OCR runs & duplicate alerts)
CREATE TABLE IF NOT EXISTS scan_sessions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  session_uuid VARCHAR(64) NOT NULL UNIQUE,
  user_id INT DEFAULT NULL,
  book_id INT DEFAULT NULL,
  image_count INT NOT NULL DEFAULT 0,
  ocr_engine VARCHAR(60) NOT NULL DEFAULT 'rapidocr',
  ocr_status ENUM('processing', 'completed', 'partial', 'failed') NOT NULL DEFAULT 'completed',
  duplicate_detected TINYINT(1) NOT NULL DEFAULT 0,
  duplicate_book_id INT DEFAULT NULL,
  combined_ocr_text LONGTEXT,
  extracted_json LONGTEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_scan_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT fk_scan_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE SET NULL,
  CONSTRAINT fk_scan_dup_book FOREIGN KEY (duplicate_book_id) REFERENCES books(id) ON DELETE SET NULL,
  INDEX idx_scan_created (created_at),
  INDEX idx_scan_dup (duplicate_detected)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Book Images (Stores every scanned/uploaded page with page label & OCR output)
CREATE TABLE IF NOT EXISTS book_images (
  id INT AUTO_INCREMENT PRIMARY KEY,
  book_id INT DEFAULT NULL,
  scan_session_id INT DEFAULT NULL,
  page_label ENUM('Front Cover', 'Back Cover', 'Title Page', 'Copyright Page', 'ISBN Page', 'Other') NOT NULL DEFAULT 'Other',
  sort_order INT NOT NULL DEFAULT 0,
  file_path VARCHAR(500) NOT NULL,
  original_filename VARCHAR(255) DEFAULT '',
  ocr_text LONGTEXT,
  ocr_confidence DECIMAL(5,2) DEFAULT NULL,
  ocr_status ENUM('success', 'failed', 'pending') NOT NULL DEFAULT 'success',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_images_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  CONSTRAINT fk_images_session FOREIGN KEY (scan_session_id) REFERENCES scan_sessions(id) ON DELETE SET NULL,
  INDEX idx_images_book (book_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Book Metadata Provenance (Tracks extraction confidence & source page per field)
CREATE TABLE IF NOT EXISTS book_metadata (
  id INT AUTO_INCREMENT PRIMARY KEY,
  book_id INT NOT NULL,
  field_name VARCHAR(80) NOT NULL,
  field_value TEXT,
  confidence DECIMAL(5,2) DEFAULT NULL,
  source_page VARCHAR(80) DEFAULT 'Manual',
  extraction_source ENUM('OCR', 'OpenLibrary', 'Manual') NOT NULL DEFAULT 'Manual',
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_meta_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  INDEX idx_meta_book (book_id),
  INDEX idx_meta_field (field_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Registration History (Chronological Audit Log)
CREATE TABLE IF NOT EXISTS registration_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  book_id INT NOT NULL,
  book_code VARCHAR(30) NOT NULL,
  book_title VARCHAR(500) NOT NULL,
  action_type ENUM('REGISTERED', 'COPY_ADDED', 'UPDATED', 'DELETED') NOT NULL DEFAULT 'REGISTERED',
  copies_count INT NOT NULL DEFAULT 1,
  accession_numbers TEXT,
  registered_by INT DEFAULT NULL,
  registered_by_name VARCHAR(150) NOT NULL DEFAULT 'System',
  notes VARCHAR(500) DEFAULT '',
  registered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_history_book FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE,
  CONSTRAINT fk_history_user FOREIGN KEY (registered_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_history_date (registered_at),
  INDEX idx_history_book (book_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

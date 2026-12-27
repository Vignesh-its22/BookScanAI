import re
import requests

PUBLISHER_KEYWORDS = (
    "press", "publications", "publishers", "publishing", "books", "house",
    "mcgraw", "pearson", "springer", "wiley", "o'reilly", "oreilly", "oxford",
    "cambridge", "prentice", "hall", "elsevier", "packt", "apress", "manning",
    "scholastic", "penguin", "harpercollins", "macmillan", "cengage", "s. chand",
    "phi learning", "tata mcgraw", "jaico", "himalaya", "kalyani", "laxmi",
    "dhanpat rai", "khanna", "arihant", "tmh", "mit press", "addison-wesley",
    "pvt. ltd", "pvt ltd", "limited", "inc.", "llc"
)

SUBJECT_KEYWORDS = {
    "Computer Science": ["machine learning", "artificial intelligence", "data structures", "algorithms", "python", "java", "programming", "database", "operating system", "computer", "software", "cloud", "network", "cyber", "deep learning", "web development", "compiler"],
    "Mathematics": ["calculus", "linear algebra", "probability", "statistics", "discrete mathematics", "differential equations", "mathematics", "numerical methods"],
    "Physics": ["quantum", "mechanics", "thermodynamics", "electromagnetism", "optics", "physics", "relativity"],
    "Chemistry": ["organic chemistry", "inorganic chemistry", "physical chemistry", "analytical chemistry", "chemistry"],
    "Electronics & ECE": ["microprocessor", "digital electronics", "vlsi", "signals and systems", "control systems", "communication", "semiconductor", "embedded"],
    "Mechanical Engineering": ["fluid mechanics", "strength of materials", "machine design", "heat transfer", "manufacturing", "thermodynamics"],
    "Civil Engineering": ["structural analysis", "surveying", "concrete", "geotechnical", "hydraulics", "transportation"],
    "Commerce & Management": ["accounting", "financial management", "marketing", "economics", "business", "management", "human resource", "auditing"],
    "Literature & Humanities": ["literature", "history", "philosophy", "sociology", "psychology", "political science", "english grammar"],
    "Biology & Biotechnology": ["biology", "genetics", "microbiology", "biochemistry", "biotechnology", "anatomy", "botany", "zoology"],
}

DEPARTMENT_MAP = {
    "Computer Science": "Computer Science & Engineering",
    "Mathematics": "Mathematics",
    "Physics": "Physics",
    "Chemistry": "Chemistry",
    "Electronics & ECE": "Electronics & Communication",
    "Mechanical Engineering": "Mechanical Engineering",
    "Civil Engineering": "Civil Engineering",
    "Commerce & Management": "Management & Commerce",
    "Literature & Humanities": "Humanities & Social Sciences",
    "Biology & Biotechnology": "Biotechnology & Life Sciences",
}


def clean_isbn(raw: str) -> str:
    return re.sub(r"[^0-9Xx]", "", raw or "").upper()


def is_valid_isbn10(isbn: str) -> bool:
    s = clean_isbn(isbn)
    if len(s) != 10:
        return False
    total = 0
    for i, ch in enumerate(s):
        if i == 9 and ch == "X":
            val = 10
        elif ch.isdigit():
            val = int(ch)
        else:
            return False
        total += val * (10 - i)
    return total % 11 == 0


def is_valid_isbn13(isbn: str) -> bool:
    s = clean_isbn(isbn)
    if len(s) != 13 or not s.isdigit():
        return False
    total = sum(int(ch) * (1 if i % 2 == 0 else 3) for i, ch in enumerate(s))
    return total % 10 == 0


def isbn10_to_13(isbn10: str) -> str:
    s = clean_isbn(isbn10)
    if len(s) != 10:
        return ""
    core = "978" + s[:9]
    total = sum(int(ch) * (1 if i % 2 == 0 else 3) for i, ch in enumerate(core))
    check = (10 - (total % 10)) % 10
    return core + str(check)


def extract_isbns_from_text(text: str) -> tuple[str, str, bool]:
    """
    Find ISBN-13 and ISBN-10 candidates, validate checksums, and return (isbn_10, isbn_13, valid).
    """
    candidates = re.findall(
        r"(?:ISBN(?:-1[03])?\s*[:#\-]?\s*)?((?:97[89][\s\-]?)?(?:\d[\s\-]?){9,12}[\dXx])",
        text,
        flags=re.IGNORECASE,
    )
    found_13 = ""
    found_10 = ""
    for raw in candidates:
        cleaned = clean_isbn(raw)
        if len(cleaned) == 13 and is_valid_isbn13(cleaned) and not found_13:
            found_13 = cleaned
        elif len(cleaned) == 10 and is_valid_isbn10(cleaned) and not found_10:
            found_10 = cleaned

    if found_10 and not found_13:
        found_13 = isbn10_to_13(found_10)

    is_valid = bool(found_13 or found_10)
    return found_10, found_13, is_valid


def lookup_open_library(isbn: str) -> dict | None:
    """
    Query Open Library API by ISBN with a short timeout.
    Returns normalized metadata dict or None if unavailable/not found.
    """
    clean = clean_isbn(isbn)
    if not clean:
        return None
    try:
        url = f"https://openlibrary.org/api/books?bibkeys=ISBN:{clean}&format=json&jscmd=data"
        resp = requests.get(url, timeout=3.5)
        if resp.status_code != 200:
            return None
        data = resp.json()
        entry = data.get(f"ISBN:{clean}")
        if not entry:
            return None
        authors = ", ".join(a.get("name", "") for a in entry.get("authors", []) if a.get("name"))
        publishers = ", ".join(p.get("name", "") for p in entry.get("publishers", []) if p.get("name"))
        subjects = ", ".join(s.get("name", "") for s in entry.get("subjects", [])[:3] if s.get("name"))
        pub_date = str(entry.get("publish_date", ""))
        year_m = re.search(r"\b(19\d{2}|20\d{2})\b", pub_date)
        return {
            "title": entry.get("title", ""),
            "subtitle": entry.get("subtitle", ""),
            "author": authors,
            "publisher": publishers,
            "publication_year": year_m.group(1) if year_m else "",
            "pages": str(entry.get("number_of_pages", "")) if entry.get("number_of_pages") else "",
            "subject": subjects,
        }
    except Exception:
        return None


def _is_publisher_line(line: str) -> bool:
    low = line.lower()
    return any(kw in low for kw in PUBLISHER_KEYWORDS)


def extract_metadata_from_pages(pages: list[dict]) -> dict:
    """
    pages: list of {"page_label": str, "text": str, "confidence": float}
    Combines information across all scanned pages while respecting page roles
    and tracking per-field confidence + source_page.
    """
    fields = {
        "title": "",
        "subtitle": "",
        "author": "",
        "editor": "",
        "publisher": "",
        "publication_year": "",
        "copyright_year": "",
        "edition": "",
        "isbn_10": "",
        "isbn_13": "",
        "isbn": "",
        "price": "",
        "subject": "",
        "department": "",
        "language": "English",
        "pages": "",
        "country": "",
    }
    provenance = {}

    def set_field(name: str, value: str, conf: float, source_page: str, source: str = "OCR"):
        val = (value or "").strip()
        if not val:
            return
        existing = provenance.get(name)
        if not existing or conf > existing["confidence"]:
            fields[name] = val
            provenance[name] = {
                "field_name": name,
                "field_value": val,
                "confidence": round(min(max(conf, 0.0), 100.0), 1),
                "source_page": source_page,
                "extraction_source": source,
            }

    # Priority ordering so Copyright/ISBN pages take precedence for bibliographic IDs,
    # and Front Cover/Title Page take precedence for Title/Author.
    all_lines_tagged = []
    for p in pages:
        label = p.get("page_label") or "Other"
        text = p.get("text") or ""
        base_conf = float(p.get("confidence") or 75.0)
        lines = [re.sub(r"\s+", " ", ln).strip(" -|•·") for ln in text.splitlines()]
        lines = [ln for ln in lines if len(ln) >= 2]
        for idx, ln in enumerate(lines):
            all_lines_tagged.append((label, ln, idx, base_conf, text))

    # 1. ISBN-10 & ISBN-13 across all pages (prioritize ISBN Page & Copyright Page)
    for p in sorted(pages, key=lambda x: 0 if x.get("page_label") in ("ISBN Page", "Copyright Page", "Back Cover") else 1):
        label = p.get("page_label") or "Other"
        text = p.get("text") or ""
        base_conf = float(p.get("confidence") or 80.0)
        i10, i13, valid = extract_isbns_from_text(text)
        if i10 and not fields["isbn_10"]:
            set_field("isbn_10", i10, 96.0 if valid else base_conf, label)
        if i13 and not fields["isbn_13"]:
            set_field("isbn_13", i13, 98.0 if valid else base_conf, label)

    fields["isbn"] = fields["isbn_13"] or fields["isbn_10"]
    if fields["isbn"]:
        provenance["isbn"] = provenance.get("isbn_13") or provenance.get("isbn_10")

    # 2. Copyright Year vs Publication Year
    for label, ln, idx, base_conf, full_text in all_lines_tagged:
        c_match = re.search(r"(?:copyright|©|\(c\))\s*(?:by\s+)?(?:.*?\s+)?(19\d{2}|20\d{2})\b", ln, re.I)
        if c_match:
            set_field("copyright_year", c_match.group(1), min(base_conf + 8, 95.0), label)

        p_match = re.search(
            r"(?:published|reprinted|printing|impression|publication\s+year|year)\s*[:\-]?\s*(?:in\s+)?(19\d{2}|20\d{2})\b",
            ln,
            re.I,
        )
        if p_match:
            set_field("publication_year", p_match.group(1), min(base_conf + 6, 94.0), label)

    if not fields["publication_year"]:
        # Fallback: look for standalone year on Copyright Page or Title Page (not copyright line)
        for label, ln, idx, base_conf, _ in all_lines_tagged:
            if label in ("Copyright Page", "Title Page", "Back Cover"):
                y_match = re.search(r"\b(19[6-9]\d|20[0-2]\d)\b", ln)
                if y_match and not re.search(r"copyright|©|\(c\)", ln, re.I):
                    set_field("publication_year", y_match.group(1), base_conf * 0.85, label)
                    break

    # 3. Edition
    for label, ln, idx, base_conf, _ in all_lines_tagged:
        ed_match = re.search(
            r"\b((?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|\d+(?:st|nd|rd|th)|revised|international|indian|student)\s+edition)\b",
            ln,
            re.I,
        )
        if ed_match:
            set_field("edition", ed_match.group(1).title(), min(base_conf + 5, 93.0), label)

    # 4. Printed Price
    for label, ln, idx, base_conf, _ in all_lines_tagged:
        price_match = re.search(
            r"(?:Price\s*[:\-]?\s*)?(?:₹|Rs\.?|INR|USD|\$|£|€)\s*[\d,]+(?:\.\d{1,2})?",
            ln,
            re.I,
        )
        if price_match:
            cleaned_price = re.sub(r"^Price\s*[:\-]?\s*", "", price_match.group(0), flags=re.I).strip()
            set_field("price", cleaned_price, min(base_conf + 5, 94.0), label)

    # 5. Editor
    for label, ln, idx, base_conf, _ in all_lines_tagged:
        ed_by = re.search(r"(?:edited by|editor[s]?)\s*[:\-]\s*(.+)$", ln, re.I)
        if ed_by:
            cand = ed_by.group(1).strip(" ,.;")
            if 3 <= len(cand) <= 120 and not _is_publisher_line(cand):
                set_field("editor", cand, base_conf * 0.9, label)

    # 6. Publisher (avoid confusing with author)
    for label, ln, idx, base_conf, _ in all_lines_tagged:
        pub_label = re.search(r"(?:published\s+by|publisher[s]?)\s*[:.\-]\s*(.+)$", ln, re.I)
        if pub_label:
            cand = pub_label.group(1).strip(" ,.;")
            if 2 <= len(cand) <= 150:
                set_field("publisher", cand, min(base_conf + 5, 94.0), label)
                continue
        if _is_publisher_line(ln) and len(ln) <= 120 and not re.search(r"^(by|author)\s*[:.\-]", ln, re.I):
            set_field("publisher", ln, base_conf * 0.88, label)

    # 7. Author (avoid confusing with publisher)
    for label, ln, idx, base_conf, _ in all_lines_tagged:
        auth_m = re.search(r"^(?:by|author[s]?)\s*[:.\-]?\s+(.+)$", ln, re.I)
        if auth_m:
            cand = auth_m.group(1).strip(" ,.;")
            if 3 <= len(cand) <= 120 and not _is_publisher_line(cand) and not re.search(r"\b(isbn|edition|price|copyright)\b", cand, re.I):
                set_field("author", cand, min(base_conf + 4, 92.0), label)
                break

    # 8. Title & Subtitle (prioritize Front Cover and Title Page)
    ignored_title_re = re.compile(
        r"\b(isbn|published by|publisher|edition|copyright|price|www\.|http|printed in|all rights reserved|reprinted|library of congress)\b",
        re.I,
    )
    cover_or_title_pages = [p for p in pages if p.get("page_label") in ("Front Cover", "Title Page")]
    candidate_pages = cover_or_title_pages or pages
    for p in candidate_pages:
        label = p.get("page_label") or "Other"
        base_conf = float(p.get("confidence") or 78.0)
        lines = [re.sub(r"\s+", " ", ln).strip(" -|•·") for ln in (p.get("text") or "").splitlines()]
        lines = [ln for ln in lines if len(ln) >= 4]
        for idx, ln in enumerate(lines):
            if ignored_title_re.search(ln) or _is_publisher_line(ln):
                continue
            if re.search(r"^(by|author|editor)\s*[:\-]", ln, re.I):
                continue
            if fields["author"] and ln.lower() == fields["author"].lower():
                continue
            if re.fullmatch(r"[\d\W]+", ln):
                continue
            set_field("title", ln, base_conf * 0.9, label)
            # Check next line for subtitle
            if idx + 1 < len(lines):
                nxt = lines[idx + 1]
                if (
                    4 <= len(nxt) <= 120
                    and not ignored_title_re.search(nxt)
                    and not _is_publisher_line(nxt)
                    and not re.search(r"^(by|author)\s*[:\-]", nxt, re.I)
                    and (not fields["author"] or nxt.lower() != fields["author"].lower())
                ):
                    set_field("subtitle", nxt, base_conf * 0.72, label)
            break
        if fields["title"]:
            break

    # 9. Pages & Country
    for label, ln, idx, base_conf, _ in all_lines_tagged:
        pg_m = re.search(r"\b(\d{2,4})\s+pages\b", ln, re.I)
        if pg_m:
            set_field("pages", pg_m.group(1), base_conf * 0.85, label)
        ctry_m = re.search(r"printed\s+in\s+([A-Za-z\s]{3,35})", ln, re.I)
        if ctry_m:
            set_field("country", ctry_m.group(1).strip(" .,"), base_conf * 0.88, label)

    # 10. Subject & Department inference from combined text
    combined_lower = " ".join(p.get("text", "") for p in pages).lower() + " " + fields["title"].lower()
    for subj, kws in SUBJECT_KEYWORDS.items():
        if any(kw in combined_lower for kw in kws):
            set_field("subject", subj, 78.0, "Combined Pages")
            set_field("department", DEPARTMENT_MAP.get(subj, subj), 74.0, "Combined Pages")
            break

    # 11. Optional Open Library ISBN enrichment (never blocks if offline/failed)
    open_lib_used = False
    lookup_isbn = fields["isbn_13"] or fields["isbn_10"]
    if lookup_isbn:
        ol = lookup_open_library(lookup_isbn)
        if ol:
            open_lib_used = True
            for key in ("title", "subtitle", "author", "publisher", "publication_year", "pages", "subject"):
                if ol.get(key) and not fields.get(key):
                    set_field(key, ol[key], 90.0, "Open Library ISBN Lookup", source="OpenLibrary")

    # Build provenance list for all 16 fields
    all_field_names = [
        "title", "subtitle", "author", "editor", "publisher", "publication_year",
        "edition", "isbn_10", "isbn_13", "price", "subject", "department",
        "language", "pages", "country", "copyright_year",
    ]
    provenance_list = []
    for fname in all_field_names:
        if fname in provenance:
            provenance_list.append(provenance[fname])
        elif fields.get(fname):
            provenance_list.append({
                "field_name": fname,
                "field_value": fields[fname],
                "confidence": 70.0 if fname == "language" else 0.0,
                "source_page": "Default" if fname == "language" else "Not Detected",
                "extraction_source": "OCR",
            })
        else:
            provenance_list.append({
                "field_name": fname,
                "field_value": "",
                "confidence": 0.0,
                "source_page": "Not Detected",
                "extraction_source": "OCR",
            })

    return {
        "fields": fields,
        "provenance": provenance_list,
        "isbn_valid": bool(fields["isbn_13"] or fields["isbn_10"]),
        "open_library_enriched": open_lib_used,
    }

import shutil
import numpy as np
import cv2
from PIL import Image, ImageOps

_rapid_ocr_instance = None
_rapid_ocr_error = None


def _get_rapid_ocr():
    global _rapid_ocr_instance, _rapid_ocr_error
    if _rapid_ocr_instance is not None or _rapid_ocr_error is not None:
        return _rapid_ocr_instance, _rapid_ocr_error
    try:
        from rapidocr_onnxruntime import RapidOCR
        _rapid_ocr_instance = RapidOCR()
        return _rapid_ocr_instance, None
    except Exception as exc:
        _rapid_ocr_error = str(exc)
        return None, _rapid_ocr_error


def preprocess_image_for_ocr(image_path: str) -> tuple[np.ndarray, dict]:
    """
    Load image, fix EXIF orientation, upscale if small, denoise,
    enhance contrast (CLAHE), and sharpen for cleaner OCR.
    """
    pil_img = Image.open(image_path)
    pil_img = ImageOps.exif_transpose(pil_img).convert("RGB")
    img = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)

    h, w = img.shape[:2]
    # Upscale low-res book photos for better character recognition
    if max(h, w) < 1200:
        scale = 1200.0 / max(h, w)
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_CUBIC)
    elif max(h, w) > 2600:
        scale = 2600.0 / max(h, w)
        img = cv2.resize(img, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)

    # Convert to LAB and apply CLAHE on L-channel for uneven lighting
    lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
    l_enhanced = clahe.apply(l_ch)
    enhanced = cv2.cvtColor(cv2.merge((l_enhanced, a_ch, b_ch)), cv2.COLOR_LAB2BGR)

    # Mild unsharp mask sharpening
    gaussian = cv2.GaussianBlur(enhanced, (0, 0), 1.5)
    sharpened = cv2.addWeighted(enhanced, 1.35, gaussian, -0.35, 0)

    info = {"width": int(sharpened.shape[1]), "height": int(sharpened.shape[0])}
    return sharpened, info


def run_ocr_on_image(image_path: str) -> dict:
    """
    Run OCR on a single preprocessed image.
    Returns dict with keys: text, confidence, engine, status, error.
    """
    try:
        processed_bgr, info = preprocess_image_for_ocr(image_path)
    except Exception as exc:
        return {
            "text": "",
            "confidence": 0.0,
            "engine": "none",
            "status": "failed",
            "error": f"Image preprocessing failed: {exc}",
        }

    # 1. Primary: RapidOCR (ONNXRuntime, reliable on Windows without external binaries)
    ocr_engine, init_err = _get_rapid_ocr()
    if ocr_engine is not None:
        try:
            result, _ = ocr_engine(processed_bgr)
            if not result:
                return {
                    "text": "",
                    "confidence": 0.0,
                    "engine": "rapidocr",
                    "status": "success",
                    "error": None,
                    "dimensions": info,
                }
            lines = []
            confs = []
            for item in result:
                if len(item) >= 3:
                    text_val = str(item[1]).strip()
                    conf_val = float(item[2])
                    if text_val:
                        lines.append(text_val)
                        confs.append(conf_val * 100.0 if conf_val <= 1.0 else conf_val)
            avg_conf = round(sum(confs) / len(confs), 2) if confs else 0.0
            return {
                "text": "\n".join(lines),
                "confidence": avg_conf,
                "engine": "rapidocr",
                "status": "success",
                "error": None,
                "dimensions": info,
            }
        except Exception as exc:
            rapid_err = str(exc)
    else:
        rapid_err = init_err or "RapidOCR unavailable"

    # 2. Fallback: Tesseract OCR (if installed in PATH)
    if shutil.which("tesseract"):
        try:
            import pytesseract
            gray = cv2.cvtColor(processed_bgr, cv2.COLOR_BGR2GRAY)
            data = pytesseract.image_to_data(
                gray, config="--oem 3 --psm 6", output_type=pytesseract.Output.DICT
            )
            words = []
            confs = []
            for txt, conf in zip(data.get("text", []), data.get("conf", [])):
                t = str(txt).strip()
                try:
                    c = float(conf)
                except ValueError:
                    c = -1.0
                if t and c >= 0:
                    words.append(t)
                    confs.append(c)
            raw_text = pytesseract.image_to_string(gray, config="--oem 3 --psm 6").strip()
            avg_conf = round(sum(confs) / len(confs), 2) if confs else 0.0
            return {
                "text": raw_text,
                "confidence": avg_conf,
                "engine": "tesseract",
                "status": "success",
                "error": None,
                "dimensions": info,
            }
        except Exception as exc:
            return {
                "text": "",
                "confidence": 0.0,
                "engine": "tesseract",
                "status": "failed",
                "error": f"OCR failed (RapidOCR: {rapid_err}; Tesseract: {exc})",
            }

    return {
        "text": "",
        "confidence": 0.0,
        "engine": "none",
        "status": "failed",
        "error": f"No working OCR engine available ({rapid_err})",
    }

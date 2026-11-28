"""OCR cục bộ (Tesseract) — đối chứng với vision LLM khi đánh giá (đề xuất mục 8.3: CER, trích xuất bảng).

Tesseract là tuỳ chọn: Docker đã cài sẵn (tesseract-ocr-vie); máy không có thì available() = False.
"""
import csv
import io
import shutil
import subprocess
from bisect import bisect_right
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps

from ..config import get_settings


Rule = tuple[int, int]


def tesseract() -> str | None:
    s = get_settings().tesseract_path
    return s if s and Path(s).exists() else shutil.which("tesseract")


def available() -> bool:
    return tesseract() is not None


def ocr(image: Path, lang: str = "vie+eng", timeout: float = 60) -> str:
    return recognize(image, lang, timeout)[0]


def _rules(profile: bytes) -> list[Rule]:
    # At least about two thirds of the projection must have a local contrast edge.
    spans: list[Rule] = []
    for position, coverage in enumerate(profile):
        if coverage < 165:
            continue
        if spans and position - spans[-1][1] <= 3:
            spans[-1] = (spans[-1][0], position)
        else:
            spans.append((position, position))
    return [(start, end) for start, end in spans if end - start <= 8]


def _grid(mask: Image.Image, rotated: bool) -> tuple[list[Rule], list[Rule]] | None:
    width, height = mask.size
    horizontal = mask.resize((1, height), Image.Resampling.BOX).tobytes()
    rows = _rules(horizontal)
    if rotated:
        # Ignore near-full-width edges introduced by the borders of a rotated page.
        rows = [(start, end) for start, end in rows if max(horizontal[start:end + 1]) < 231]
    if len(rows) < 3 or any(b[0] - a[1] < 14 for a, b in zip(rows, rows[1:])):
        return None

    strip = mask.crop((0, rows[0][0], width, rows[-1][1] + 1))
    cols = _rules(strip.resize((width, 1), Image.Resampling.BOX).tobytes())
    if rotated:
        middle = sum(rows[len(rows) // 2]) // 2
        rule = mask.crop((0, middle, width, middle + 1)).tobytes()
        connected = []
        for start, end in cols:
            left = sum(value >= 128 for value in rule[max(0, start - 9):start])
            right = sum(value >= 128 for value in rule[end + 1:end + 10])
            if min(left, right) >= 4 or max(left, right) >= 7:
                connected.append((start, end))
        cols = connected
    if len(cols) < 3 or any(b[0] - a[1] < 14 for a, b in zip(cols, cols[1:])):
        return None
    return cols, rows


def _prepare_grid(image: Image.Image) -> tuple[bytes, list[float], list[float]] | None:
    contrast = ImageOps.autocontrast(image, cutoff=0.5)
    mask = ImageChops.subtract(contrast.filter(ImageFilter.MaxFilter(11)), contrast)
    mask = mask.point(lambda value: 255 if value >= 27 else 0)
    # Score both axes before calling OCR. Small tilts are common in photographed tables.
    angles = [0] + [angle for step in range(1, 8) for angle in (step, -step)]
    for angle in angles:
        candidate = mask.rotate(angle, Image.Resampling.BILINEAR) if angle else mask
        grid = _grid(candidate, rotated=bool(angle))
        if grid is not None:
            break
    else:
        return None

    cols, rows = grid
    if angle:
        contrast = contrast.rotate(angle, Image.Resampling.BICUBIC, fillcolor=contrast.getpixel((0, 0)))
    draw = ImageDraw.Draw(contrast)
    for start, end in rows:
        draw.rectangle((cols[0][0] - 2, start - 1, cols[-1][1] + 2, end + 1), fill=255)
    for start, end in cols:
        draw.rectangle((start - 1, rows[0][0] - 2, end + 1, rows[-1][1] + 2), fill=255)
    buffer = io.BytesIO()
    contrast.save(buffer, "PNG")
    return buffer.getvalue(), [(a + b) / 2 for a, b in cols], [(a + b) / 2 for a, b in rows]


def _read_grid(tsv: str, cols: list[float], rows: list[float]) -> tuple[str, list[list[str]]]:
    table = [[[] for _ in cols[1:]] for _ in rows[1:]]
    lines: dict[tuple[str, str, str], list[str]] = {}
    for word in csv.DictReader(io.StringIO(tsv), delimiter="\t", quoting=csv.QUOTE_NONE):
        text = (word.get("text") or "").strip()
        if word.get("level") != "5" or not text:
            continue
        line = (word["block_num"], word["par_num"], word["line_num"])
        lines.setdefault(line, []).append(text)
        x = int(word["left"]) + int(word["width"]) / 2
        y = int(word["top"]) + int(word["height"]) / 2
        col = bisect_right(cols, x) - 1
        row = bisect_right(rows, y) - 1
        if 0 <= row < len(rows) - 1 and 0 <= col < len(cols) - 1:
            table[row][col].append(text)
    return "\n".join(" ".join(words) for words in lines.values()), [
        [" ".join(words) for words in row] for row in table
    ]


def recognize(image: Path, lang: str = "vie+eng", timeout: float = 60) -> tuple[str, list[list[str]] | None]:
    """Read text and, when detected, the cells inside a ruled grid."""
    exe = tesseract()
    if exe is None:
        raise RuntimeError("Máy chủ chưa cài Tesseract OCR")
    try:
        with Image.open(image) as src:
            grid = _prepare_grid(src.convert("L")) if src.width * src.height <= 2048 ** 2 else None
    except (OSError, Image.DecompressionBombError) as exc:
        raise RuntimeError("Không đọc được ảnh") from exc

    command = [exe, "stdin" if grid else str(image), "stdout", "-l", lang, "--psm", "6"]
    if grid:
        command.append("tsv")
    result = subprocess.run(command, input=grid[0] if grid else None, capture_output=True, timeout=timeout)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.decode("utf-8", "ignore")[:300])
    output = result.stdout.decode("utf-8", "ignore")
    if grid:
        return _read_grid(output, grid[1], grid[2])
    return output.strip(), None


def _levenshtein(a: str, b: str) -> int:
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1]


def cer(reference: str, hypothesis: str) -> float:
    """Tỉ lệ lỗi ký tự (Character Error Rate) = khoảng cách sửa / độ dài bản chuẩn. Bỏ qua khác biệt khoảng trắng."""
    ref, hyp = " ".join(reference.split()), " ".join(hypothesis.split())
    return _levenshtein(ref, hyp) / max(len(ref), 1)


def table_cell_accuracy(reference: list[list[str]], predicted: list[list[str]]) -> float:
    """Tỉ lệ ô đúng giá trị và đúng vị trí so với bảng chuẩn."""
    total = sum(len(r) for r in reference)
    ok = sum(1 for i, row in enumerate(reference) for j, v in enumerate(row)
             if i < len(predicted) and j < len(predicted[i]) and str(predicted[i][j]).strip() == str(v).strip())
    return ok / max(total, 1)


_DIGITS = {"không": 0, "một": 1, "mốt": 1, "hai": 2, "ba": 3, "bốn": 4, "tư": 4, "năm": 5, "lăm": 5, "sáu": 6,
           "bảy": 7, "tám": 8, "chín": 9}


def _number_words(words: list[str]) -> list[str]:
    """"mười hai" → "12", "hai mươi lăm" → "25", "bốn" → "4": nhận dạng giọng nói viết số bằng chữ hay chữ số đều được."""
    out, i = [], 0
    while i < len(words):
        w = words[i]
        nxt = words[i + 1] if i + 1 < len(words) else ""
        if w == "mười":
            unit = _DIGITS.get(nxt)
            out.append(str(10 + unit) if unit is not None and unit else "10")
            i += 2 if unit else 1
        elif w in _DIGITS and nxt in ("mươi", "chục"):
            third = words[i + 2] if i + 2 < len(words) else ""
            unit = _DIGITS.get(third)
            out.append(str(_DIGITS[w] * 10 + (unit or 0)))
            i += 3 if unit else 2
        elif w in _DIGITS and w != "năm":  # "năm" còn nghĩa là "năm (2026)": để như chữ
            out.append(str(_DIGITS[w]))
            i += 1
        else:
            out.append(w)
            i += 1
    return out


def _words(text: str) -> list[str]:
    import re
    import unicodedata
    text = unicodedata.normalize("NFC", text.lower())
    # "15 tháng 01 năm 2026" ≡ "15/01/2026"
    text = re.sub(r"(\d{1,2}) tháng (\d{1,2}) năm (\d{4})", r"\1/\2/\3", text)
    words = [w.strip(".,:;!?-") for w in re.findall(r"[\w./:%-]+", text)]  # dấu câu cuối từ không tính là lỗi
    return _number_words([w for w in words if w])


def wer(reference: str, hypothesis: str) -> float:
    """Tỉ lệ lỗi từ (Word Error Rate) cho nhận dạng giọng nói: bỏ hoa/thường và dấu câu, giữ số như 15/01/2026."""
    ref, hyp = _words(reference), _words(hypothesis)
    prev = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, 1):
        cur = [i]
        for j, h in enumerate(hyp, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (r != h)))
        prev = cur
    return prev[-1] / max(len(ref), 1)

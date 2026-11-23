import json
import subprocess
from pathlib import Path

import pytest

from app.media import ocr
from app.tools.registry import REGISTRY, ToolCtx


DATA = Path(__file__).resolve().parents[1] / "eval" / "ocr_dataset"


@pytest.fixture(scope="module", autouse=True)
def tesseract_languages():
    executable = ocr.tesseract()
    if not executable:
        pytest.skip("Tesseract is unavailable")
    languages = subprocess.check_output([executable, "--list-langs"], text=True).splitlines()
    if not {"eng", "vie"}.issubset(languages):
        pytest.skip("Tesseract needs its English and Vietnamese data")


def test_ocr_reads_clear_spreadsheet_rows():
    text = ocr.ocr(DATA / "bang-tinh-01-ro-net.jpg")
    assert "NV04 Võ Thị Mai Kế toán 14.000.000" in " ".join(text.split())


def test_ocr_tool_returns_invoice_cells_in_reading_order():
    tool = REGISTRY["ocr_image"]
    result = tool.handler(tool.args_model(image="hoa-don-01-ro-net.jpg"), ToolCtx(None, None, assets_dir=DATA))
    assert result["available"] is True
    assert result["table"][0] == ["Sản phẩm", "SL", "Đơn giá", "Thành tiền"]
    assert result["table"][1] == ["Nồi chiên không dầu", "1", "490.000", "490.000"]
    assert "Tổng cộng: 25.640.000 đồng" in result["text"]


def test_ocr_keeps_plain_vietnamese_document_text():
    image = "cong-van-01-ro-net.jpg"
    labels = json.loads((DATA / "labels.json").read_text(encoding="utf-8"))
    reference = next(label["text"] for label in labels if label["file"] == image)
    tool = REGISTRY["ocr_image"]
    result = tool.handler(tool.args_model(image=image), ToolCtx(None, None, assets_dir=DATA))
    assert ocr.cer(reference, result["text"]) <= 0.05
    assert "table" not in result

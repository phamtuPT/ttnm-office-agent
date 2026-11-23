"""Tool Excel (openpyxl). TV2 mở rộng: sắp xếp, lọc, thanh sai số, định dạng từ khoá, ...

openpyxl không tính công thức; giá trị công thức chỉ có sau khi mở bằng Excel/LibreOffice.
TODO(TV1/TV2): tính lại bằng LibreOffice headless và trả lỗi #REF!/#NAME? cho LLM.
"""
from copy import copy

import openpyxl
from openpyxl.chart import BarChart, LineChart, PieChart, Reference
from openpyxl.chart.data_source import NumDataSource, NumRef
from openpyxl.chart.error_bar import ErrorBars
from openpyxl.formatting.rule import CellIsRule
from openpyxl.styles import Font, PatternFill
from openpyxl.utils.cell import coordinate_to_tuple, range_boundaries
from pydantic import BaseModel, Field
from typing import Literal

from .registry import ToolCtx, ToolError, tool
from .xlsx_util import chart_info, check_formula

MAX_READ_CELLS = 500
MAX_WRITE_CELLS = 500
# Bảng màu Okabe–Ito: phân biệt được với người mù màu
CHART_COLORS = ["0072B2", "E69F00", "009E73", "D55E00", "CC79A7", "56B4E9", "F0E442", "000000"]

FILE = Field(description="Tên tệp .xlsx trong phiên")
SHEET = Field(description="Tên sheet")
Value = str | float | bool | None


def _load(ctx: ToolCtx):
    return openpyxl.load_workbook(ctx.path, rich_text=True)


def _sheet(wb, name: str):
    if name not in wb.sheetnames:
        raise ToolError(f"Không có sheet '{name}'. Các sheet hiện có: {wb.sheetnames}")
    return wb[name]


def _bounds(rng: str) -> tuple[int, int, int, int]:
    try:
        return range_boundaries(rng)
    except (ValueError, TypeError):
        raise ToolError(f"Vùng ô không hợp lệ: {rng}")


def _val(v):
    return v if v is None or isinstance(v, (int, float, str, bool)) else str(v)


def _check_selection(ctx: ToolCtx, sheet: str, refs: list[str]) -> None:
    sel = ctx.selection
    if not sel or not sel.range:
        return
    if sel.sheet and sel.sheet != sheet:
        raise ToolError(f"Người dùng chỉ cho phép sửa sheet '{sel.sheet}', vùng {sel.range}")
    min_c, min_r, max_c, max_r = range_boundaries(sel.range)
    outside = [r for r in refs
               if not (min_r <= coordinate_to_tuple(r)[0] <= max_r and min_c <= coordinate_to_tuple(r)[1] <= max_c)]
    if outside:
        raise ToolError(f"Các ô {outside[:10]} nằm ngoài vùng người dùng chọn ({sel.range})")


def _range_refs(rng: str) -> list[str]:
    min_c, min_r, max_c, max_r = _bounds(rng)
    return [openpyxl.utils.get_column_letter(c) + str(r)
            for r in range(min_r, max_r + 1) for c in range(min_c, max_c + 1)]


# ---------- Đọc ----------

class InspectArgs(BaseModel):
    file: str = FILE


@tool("excel_inspect", "Xem cấu trúc workbook: danh sách sheet, kích thước dữ liệu, số biểu đồ và 6 dòng đầu "
      "(công thức hiển thị dạng '=...'). Luôn gọi trước khi đọc chi tiết hoặc sửa.", InspectArgs, kind="xlsx")
def excel_inspect(args: InspectArgs, ctx: ToolCtx) -> dict:
    wb = _load(ctx)
    sheets = []
    for ws in wb.worksheets:
        rows = [[_val(v) for v in row]
                for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 6), values_only=True)]
        sheets.append({"name": ws.title, "dimensions": ws.dimensions, "max_row": ws.max_row,
                       "max_column": ws.max_column, "charts": chart_info(ws),
                       "filter": ws.auto_filter.ref, "first_rows": rows})
    return {"sheets": sheets}


class ReadRangeArgs(BaseModel):
    file: str = FILE
    sheet: str = SHEET
    range: str = Field(description=f"Vùng ô dạng A1:D20, tối đa {MAX_READ_CELLS} ô")


@tool("excel_read_range", "Đọc giá trị/công thức của một vùng ô.", ReadRangeArgs, kind="xlsx")
def excel_read_range(args: ReadRangeArgs, ctx: ToolCtx) -> dict:
    ws = _sheet(_load(ctx), args.sheet)
    min_c, min_r, max_c, max_r = _bounds(args.range)
    if (max_c - min_c + 1) * (max_r - min_r + 1) > MAX_READ_CELLS:
        raise ToolError(f"Vùng quá lớn, hãy đọc tối đa {MAX_READ_CELLS} ô mỗi lần")
    rows = [[_val(v) for v in row]
            for row in ws.iter_rows(min_row=min_r, max_row=max_r, min_col=min_c, max_col=max_c, values_only=True)]
    return {"sheet": args.sheet, "range": args.range, "rows": rows}



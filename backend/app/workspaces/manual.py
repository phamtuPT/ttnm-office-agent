"""Narrow Office mutations for the local, manual editing UI."""
from copy import deepcopy
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from typing import Literal
from zipfile import ZipFile

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Inches, Pt
from docx.text.run import Run
from openpyxl import load_workbook
from openpyxl.utils.cell import range_boundaries
from pptx import Presentation
from pptx.enum.shapes import PP_PLACEHOLDER
from pydantic import BaseModel, ConfigDict, Field

from ..tools.word import para_markup
from ..tools.excel import typed_cell_value
from ..tools.pptx import _move_slide, find_layout
from ..tools.registry import REGISTRY, ToolCtx, ToolError


class Edit(BaseModel):
    model_config = ConfigDict(extra="forbid")
    op: Literal["xlsx.format_range", "xlsx.add_sheet", "docx.add_paragraph", "docx.replace_text", "docx.join_previous",
                "docx.format_text", "docx.format_paragraph", "docx.set_margin", "pptx.update_placeholder",
                "pptx.update_notes", "pptx.add_text", "pptx.format_text", "pptx.add_slide", "pptx.move_slide", "pptx.delete_slide"]
    text: str = Field(default="", max_length=32767)
    cell_value: str | None = Field(default=None, max_length=32767)
    name: str = Field(default="", max_length=31)
    sheet: str = Field(default="", max_length=31)
    range: str = Field(default="", max_length=32)
    bold: bool | None = None
    italic: bool | None = None
    toggle_font: Literal["bold", "italic"] | None = None
    underline: bool | None = None
    fill_color: str | None = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    number_format: Literal["0.00", "0.00%", "yyyy-mm-dd", "General", "@"] | None = None
    paragraph: int | None = Field(default=None, ge=0)
    start: int = Field(default=0, ge=0)
    end: int = Field(default=0, ge=0)
    align: Literal["left", "center", "right", "justify"] | None = None
    style: Literal["Normal", "Heading 1", "Heading 2"] | None = None
    font_family: str | None = Field(default=None, min_length=1, max_length=80, pattern=r"^[^\x00-\x1f]+$")
    font_size: float | None = Field(default=None, ge=1, le=1638, multiple_of=0.5)
    side: Literal["top", "bottom", "left", "right"] | None = None
    inches: float | None = Field(default=None, ge=0, le=22)
    slide_id: int | None = Field(default=None, ge=1)
    shape_id: int | None = Field(default=None, ge=1)
    layout: Literal["blank", "title_content"] = "title_content"
    direction: Literal[-1, 1] | None = None


def ensure_writable_package(data):
    with ZipFile(BytesIO(data)) as archive:
        names = {name.lower(): name for name in archive.namelist()}
        if any(name.startswith("_xmlsignatures/") for name in names):
            raise ToolError("Tệp có chữ ký số, chỉ hỗ trợ xem")
        if any(name.startswith(("xl/slicers/", "xl/slicercaches/", "xl/activex/")) for name in names):
            raise ToolError("Bảng tính chứa thành phần chưa hỗ trợ lưu an toàn")
        if any(name.startswith("xl/drawings/drawing") and name.endswith(".xml")
               and any(mark in archive.read(names[name]) for mark in (b":sp>", b":sp ", b":grpSp", b":cxnSp"))
               for name in names):
            raise ToolError("Bảng tính chứa hình vẽ chưa hỗ trợ lưu an toàn")


def workbook_styles(data):
    book = load_workbook(BytesIO(data))
    try:
        styles = {}
        for sheet in book.worksheets:
            cells = {}
            for cell in sheet._cells.values():
                if cell.row > 300 or cell.column > 40 or not cell.has_style:
                    continue
                color = cell.fill.fgColor
                fill = "#" + color.rgb[-6:].lower() if cell.fill.patternType == "solid" and color.type == "rgb" else None
                cells[cell.coordinate] = {"bold": cell.font.bold, "italic": cell.font.italic,
                                          "font_family": cell.font.name, "font_size": cell.font.sz,
                                          "fill": fill, "number_format": cell.number_format}
            if cells:
                styles[sheet.title] = cells
        return styles
    finally:
        book.close()


def sheet_cells(ws, bounds):
    if ws.protection.sheet:
        raise ToolError("Trang tính đang được bảo vệ")
    left, top, right, bottom = bounds
    if (not all(bounds) or left > right or top > bottom or right > 16384 or bottom > 1048576
            or (right - left + 1) * (bottom - top + 1) > 500):
        raise ToolError("Mỗi thao tác chỉ hỗ trợ tối đa 500 ô hợp lệ")
    for merged in ws.merged_cells.ranges:
        if left <= merged.max_col and right >= merged.min_col and top <= merged.max_row and bottom >= merged.min_row:
            if (left, top, right, bottom) != (merged.min_col, merged.min_row, merged.min_col, merged.min_row):
                raise ToolError("Vùng chọn cắt qua ô đã gộp")


def edit_excel(data, edit):
    wb = load_workbook(BytesIO(data))
    update = None
    try:
        if edit.op == "xlsx.add_sheet":
            if wb.security.lockStructure or not edit.name.strip() or any(c in edit.name for c in "[]:*?/\\"):
                raise ToolError("Không thể thêm trang tính với tên này")
            tool, args = "excel_add_sheet", {"sheets": [{"name": edit.name, "rows": []}]}
        else:
            if edit.sheet not in wb.sheetnames:
                raise ToolError(f"Không có trang tính '{edit.sheet}'")
            worksheet = wb[edit.sheet]
            try:
                bounds = range_boundaries(edit.range)
            except (ValueError, TypeError):
                raise ToolError(f"Vùng ô không hợp lệ: {edit.range}")
            sheet_cells(worksheet, bounds)
            options = edit.model_dump(include={"bold", "italic", "font_family", "font_size", "fill_color", "number_format"},
                                      exclude_none=True)
            left, top, right, bottom = bounds
            cells = [cell for row in worksheet.iter_rows(min_row=top, max_row=bottom,
                     min_col=left, max_col=right) for cell in row]
            if edit.toggle_font:
                options[edit.toggle_font] = not all(getattr(cell.font, edit.toggle_font) for cell in cells)
            if edit.cell_value is not None:
                if len(cells) != 1:
                    raise ToolError("Chỉ sửa nội dung của một ô mỗi lần")
                cell = cells[0]
                text = edit.cell_value
                value = text if text and cell.number_format == "@" and not text.startswith("=") else typed_cell_value(text)
                if cell.value != value:
                    update = {"file": "working.xlsx", "sheet": edit.sheet, "cells": [{"ref": cell.coordinate, "value": value}]}
            if not options:
                return data, {}
            def already_formatted(cell):
                color = cell.fill.fgColor
                current = {"bold": bool(cell.font.bold), "italic": bool(cell.font.italic),
                           "font_family": cell.font.name if not cell.font.scheme else None, "font_size": cell.font.sz,
                           "number_format": cell.number_format,
                           "fill_color": "#" + color.rgb[-6:] if cell.fill.patternType == "solid" and color.type == "rgb" else None}
                return all(current[key] == value or isinstance(value, str) and
                           str(current[key]).lower() == value.lower() for key, value in options.items())
            if update is None and all(map(already_formatted, cells)):
                return data, {}
            tool, args = "excel_format_range", {"sheet": edit.sheet, "range": edit.range, **options}
    finally:
        wb.close()
    with TemporaryDirectory(prefix="office-manual-") as tmp:
        path = Path(tmp) / "working.xlsx"
        path.write_bytes(data)
        if update:
            write = REGISTRY["excel_write_cells"]
            write.handler(write.args_model.model_validate(update), ToolCtx(path=path, selection=None))
        entry = REGISTRY[tool]
        entry.handler(entry.args_model.model_validate({"file": "working.xlsx", **args}), ToolCtx(path=path, selection=None))
        return path.read_bytes(), {}


def doc_writable(doc):
    protection = doc.settings.element.find(qn("w:documentProtection"))
    return protection is None or protection.get(qn("w:enforcement")) in ("0", "false", "off")


def plain_paragraph(p):
    if not all(node.tag in {qn("w:pPr"), qn("w:r")} for node in p._p):
        return False
    if p._p.xpath("./w:pPr/w:sectPr | ./w:pPr/w:pPrChange"):
        return False
    return all(node.tag in {qn("w:rPr"), qn("w:t"), qn("w:tab"), qn("w:br"), qn("w:cr")}
               and (node.tag != qn("w:br") or node.get(qn("w:type")) in (None, "textWrapping"))
               and not node.xpath("./w:rPrChange")
               for run in p.runs for node in run._r)


def word_parts(p, start, end, formatting, text):
    original = p.text
    if not 0 <= start <= end <= len(original):
        raise ToolError("Vùng chữ không hợp lệ")
    if formatting and start == end:
        raise ToolError("Hãy chọn vùng chữ")
    if not formatting and original[start:end] == text:
        return False
    if not p.runs:
        p.add_run(text)
        return True
    offset = 0
    inserted = False
    for run in p.runs:
        value = run.text
        limit = offset + len(value)
        if formatting and start < limit and offset < end:
            a, b = max(0, start-offset), min(len(value), end-offset)
            for part, marked in ((value[:a], False), (value[a:b], True), (value[b:], False)):
                if part:
                    el = deepcopy(run._r)
                    run._r.addprevious(el)
                    segment = Run(el, p)
                    segment.text = part
                    if marked:
                        for name, option in formatting.items():
                            setattr(segment.font, name, option)
            p._p.remove(run._r)
        elif not formatting:
            if not inserted and offset <= start <= limit:
                run.text = value[:start-offset] + text + value[max(start, end)-offset:]
                inserted = True
            elif offset < end and start < limit:
                run.text = value[max(0, end-offset):]
        offset = limit
    return True


def set_word_margin(doc, side, inches):
    if side is None or inches is None:
        raise ToolError("Hãy nhập lề trang hợp lệ")
    opposite = {"top": "bottom", "bottom": "top", "left": "right", "right": "left"}[side]
    dimension = "page_height" if side in ("top", "bottom") else "page_width"
    margin = Inches(inches)
    for section in doc.sections:
        gutter = (section.gutter or 0) if dimension == "page_width" else 0
        limit = getattr(section, dimension) or Inches(11 if dimension == "page_height" else 8.5)
        if margin + (getattr(section, f"{opposite}_margin") or 0) + gutter >= limit:
            raise ToolError("Lề quá lớn so với kích thước trang")
        setattr(section, f"{side}_margin", margin)


def has_font_edit(edit):
    return bool(edit.font_family or edit.font_size or edit.toggle_font)


def apply_font(font, edit, toggle):
    if edit.font_family:
        font.name = edit.font_family
    if edit.font_size:
        font.size = Pt(edit.font_size)
    if edit.toggle_font:
        setattr(font, edit.toggle_font, toggle)


def apply_word_font(p, edit, toggle):
    if not has_font_edit(edit):
        return
    for run in p.runs or [p.add_run()]:
        apply_font(run.font, edit, toggle)
        if edit.font_family:
            fonts = run._r.rPr.rFonts
            for script, theme in (("ascii", "asciiTheme"), ("hAnsi", "hAnsiTheme"), ("eastAsia", "eastAsiaTheme"), ("cs", "cstheme")):
                fonts.attrib.pop(qn(f"w:{theme}"), None)
                fonts.set(qn(f"w:{script}"), edit.font_family)


def _word_paragraph(doc, index):
    paras = doc.paragraphs
    if not 0 <= index < len(paras):
        raise ToolError(f"Chỉ số đoạn {index} không tồn tại")
    return paras[index]


def edit_word(data, edit):
    doc = Document(BytesIO(data))
    if not doc_writable(doc):
        raise ToolError("Tài liệu đang được bảo vệ")
    if edit.op == "docx.set_margin":
        set_word_margin(doc, edit.side, edit.inches)
    elif edit.op == "docx.add_paragraph":
        if edit.paragraph is None:
            added = doc.add_paragraph(edit.text)
        else:
            p = _word_paragraph(doc, edit.paragraph)
            if not plain_paragraph(p):
                raise ToolError("Không thể chèn sau đoạn này")
            added = doc.add_paragraph(edit.text)
            p._p.addnext(added._p)
        apply_word_font(added, edit, not paragraph_format(added).get(edit.toggle_font) if edit.toggle_font else False)
    else:
        new_paragraph = edit.op == "docx.format_paragraph" and edit.paragraph is None
        if not new_paragraph and edit.paragraph is None:
            raise ToolError("Hãy chọn đoạn văn")
        p = doc.add_paragraph() if new_paragraph else _word_paragraph(doc, edit.paragraph)
        if not plain_paragraph(p):
            raise ToolError("Đoạn này có cấu trúc chỉ hỗ trợ xem")
        toggle = not paragraph_format(p).get(edit.toggle_font) if edit.toggle_font else False
        if edit.op == "docx.join_previous":
            previous = doc.paragraphs[edit.paragraph - 1] if edit.paragraph else None
            if previous is None or p._p.getprevious() is not previous._p or not plain_paragraph(previous):
                raise ToolError("Không thể nối với đoạn trước")
            word_parts(p, edit.start, edit.end, {}, edit.text)
            if len(previous.text) + len(p.text) > 32767:
                raise ToolError("Đoạn văn sau khi nối quá dài")
            for run in p.runs:
                previous._p.append(run._r)
            p._p.getparent().remove(p._p)
            p = previous
        elif edit.op == "docx.format_paragraph":
            align = WD_ALIGN_PARAGRAPH[edit.align.upper()] if edit.align else None
            if (not new_paragraph and not has_font_edit(edit)
                    and (align is None or p.alignment == align) and (not edit.style or p.style.name == edit.style)):
                return data, {}
            if align is not None:
                p.alignment = align
            if edit.style:
                p.style = edit.style
        else:
            options = edit.model_dump(include={"bold", "italic", "underline"}, exclude_none=True)
            formatting = edit.op == "docx.format_text"
            if formatting and not options:
                return data, {}
            if not word_parts(p, edit.start, edit.end, options if formatting else {}, edit.text) and not has_font_edit(edit):
                return data, {}
        apply_word_font(p, edit, toggle)
    out = BytesIO()
    doc.save(out)
    return out.getvalue(), {}


def plain_frame(frame):
    allowed = {"{http://schemas.openxmlformats.org/drawingml/2006/main}" + tag
               for tag in ("p", "pPr", "endParaRPr", "r", "rPr", "t", "defRPr", "latin", "ea", "cs", "sym")}
    if any(el.tag not in allowed for para in frame.paragraphs for el in para._p.iter()):
        return False
    return all(len(para.runs) <= 1 for para in frame.paragraphs)


def editable_shapes(slide):
    kinds = (PP_PLACEHOLDER.TITLE, PP_PLACEHOLDER.CENTER_TITLE, PP_PLACEHOLDER.SUBTITLE,
             PP_PLACEHOLDER.BODY, PP_PLACEHOLDER.OBJECT)
    return [shape for shape in slide.shapes if (not shape.is_placeholder or shape.placeholder_format.type in kinds) and shape.has_text_frame
            and plain_frame(shape.text_frame)]


def write_frame(frame, text):
    lines = text.split("\n")
    for i, line in enumerate(lines):
        para = frame.paragraphs[i] if i < len(frame.paragraphs) else frame.add_paragraph()
        run = para.runs[0] if para.runs else para.add_run()
        if i and run._r.rPr is None:
            previous = frame.paragraphs[i-1].runs[0]._r.rPr
            if previous is not None:
                run._r.insert(0, deepcopy(previous))
        run.text = line
    for para in frame.paragraphs[len(lines):]:
        para._p.getparent().remove(para._p)


def edit_ppt(data, edit):
    deck = Presentation(BytesIO(data))
    if deck.part._element.xpath(".//*[local-name()='modifyVerifier']"):
        raise ToolError("Bản trình chiếu đang được bảo vệ")
    slides = list(deck.slides)
    pos = next((index for index, slide in enumerate(slides) if slide.slide_id == edit.slide_id), None)
    if pos is None and (edit.op != "pptx.add_slide" or edit.slide_id is not None):
        raise ToolError("Slide không còn tồn tại")
    result = {}
    if edit.op == "pptx.add_slide":
        slide = deck.slides.add_slide(find_layout(deck, edit.layout))
        target = len(slides) if pos is None else pos + 1
        _move_slide(deck, len(slides), target)
        result = {"index": target, "slide_id": slide.slide_id}
    elif edit.op == "pptx.move_slide":
        if edit.direction is None or not 0 <= pos + edit.direction < len(slides):
            raise ToolError("Không thể di chuyển slide tới vị trí này")
        _move_slide(deck, pos, pos + edit.direction)
        result = {"index": pos + edit.direction, "slide_id": edit.slide_id}
    elif edit.op == "pptx.delete_slide":
        slide = slides[pos]
        referenced = any(rel.target_part is slide.part
                         for part in deck.part.package.iter_parts() if part not in (deck.part, slide.part)
                         and (not slide.has_notes_slide or part is not slide.notes_slide.part)
                         for rel in part.rels.values() if not rel.is_external)
        if len(slides) <= 1 or referenced or deck.part._element.xpath(".//*[local-name()='sectionLst' or local-name()='custShowLst']"):
            raise ToolError("Không thể xóa slide duy nhất hoặc slide được tham chiếu")
        entries = deck.slides._sldIdLst
        item = list(entries)[pos]
        deck.part.drop_rel(item.rId)
        entries.remove(item)
        result = {"index": min(pos, len(slides)-2)}
    elif edit.op == "pptx.add_text":
        if not edit.text.strip() and not has_font_edit(edit):
            return data, {}
        shape = slides[pos].shapes.add_textbox(int(deck.slide_width * .1), int(deck.slide_height * .7),
                                              int(deck.slide_width * .8), int(deck.slide_height * .2))
        write_frame(shape.text_frame, edit.text)
        for para in shape.text_frame.paragraphs:
            apply_font(para.runs[0].font, edit, True)
    else:
        slide = slides[pos]
        if edit.op == "pptx.update_notes":
            frame = slide.notes_slide.notes_text_frame
        else:
            shape = next((shape for shape in editable_shapes(slide) if shape.shape_id == edit.shape_id), None)
            frame = shape.text_frame if shape else None
        if frame is None or not plain_frame(frame):
            raise ToolError("Nội dung này chỉ hỗ trợ xem")
        format_only = edit.op == "pptx.format_text"
        if (format_only or frame.text == edit.text) and not has_font_edit(edit):
            return data, {}
        toggle = not frame_font(frame).get(edit.toggle_font) if edit.toggle_font else False
        if not format_only and frame.text != edit.text:
            write_frame(frame, edit.text)
        if has_font_edit(edit):
            for para in frame.paragraphs:
                run = para.runs[0] if para.runs else para.add_run()
                apply_font(run.font, edit, toggle)
    out = BytesIO()
    deck.save(out)
    return out.getvalue(), result


def target(data, paragraph, slide_id):
    if paragraph is not None:
        doc = Document(BytesIO(data))
        p = _word_paragraph(doc, paragraph)
        return {"text": p.text, "editable": doc_writable(doc) and plain_paragraph(p),
                "styles": [style for style in ("Normal", "Heading 1", "Heading 2") if style in doc.styles],
                "runs": [{"text": run.text, "bold": run.bold, "italic": run.italic, "underline": run.underline}
                         for run in p.runs]}
    deck = Presentation(BytesIO(data))
    slide = next((slide for slide in deck.slides if slide.slide_id == slide_id), None)
    if slide is None:
        raise ToolError("Slide không còn tồn tại")
    notes = slide.notes_slide.notes_text_frame if slide.has_notes_slide else None
    return {"notes": notes.text if notes is not None else "", "notes_editable": notes is None or plain_frame(notes),
            "shapes": [{"id": shape.shape_id, "name": shape.name, "text": shape.text} for shape in editable_shapes(slide)]}

def font_values(font):
    return {"font_family": font.name, "font_size": font.size.pt if font.size else None,
            "bold": font.bold, "italic": font.italic}


def frame_font(frame):
    para = frame.paragraphs[0]
    fallback = font_values(para.font)
    if para.runs:
        fallback.update({key: value for key, value in font_values(para.runs[0].font).items() if value is not None})
    return fallback


def paragraph_format(p):
    align = p.alignment
    values = font_values(p.runs[0].font) if p.runs else {}
    style = p.style
    seen = set()
    while style and style.style_id not in seen:
        seen.add(style.style_id)
        if align is None:
            align = style.paragraph_format.alignment
        for key, value in font_values(style.font).items():
            if values.get(key) is None:
                values[key] = value
        style = style.base_style
    alignment = align.name.lower() if align is not None else "left"
    return {"align": alignment, **values}


def canvas(data, kind, slide_id=None):
    if kind == "docx":
        doc = Document(BytesIO(data))
        allowed = doc_writable(doc)
        section = doc.sections[0]
        margins = {side: round((getattr(section, f"{side}_margin") or Inches(0)).inches, 2)
                   for side in ("top", "bottom", "left", "right")}
        return {"items": [{"id": index, "text": p.text if plain_paragraph(p) else para_markup(p),
                           "editable": allowed and plain_paragraph(p), "style": p.style.name,
                           **paragraph_format(p)}
                          for index, p in enumerate(doc.paragraphs)],
                "add": allowed, "margins": margins, "page_width": (section.page_width or Inches(8.5)).inches}
    deck = Presentation(BytesIO(data))
    slide = next(slide for slide in deck.slides if slide.slide_id == slide_id)
    editable = {shape.shape_id for shape in editable_shapes(slide)}
    return {"items": [{"id": shape.shape_id, "text": shape.text,
                       "editable": shape.shape_id in editable, "style": shape.name,
                       **frame_font(shape.text_frame),
                       "box": [shape.left / deck.slide_width, shape.top / deck.slide_height,
                               shape.width / deck.slide_width, shape.height / deck.slide_height]}
                      for shape in slide.shapes if shape.has_text_frame],
            "aspect": deck.slide_width / deck.slide_height}

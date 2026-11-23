"""Tool Word (python-docx). TV2 mở rộng: bảng, định dạng từ khoá, tìm-thay thế, Track Changes/Comment, ..."""
import copy
import re
from datetime import datetime, timezone

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm
from docx.text.paragraph import Paragraph
from pydantic import BaseModel, Field

from . import omml
from .assets import asset_path
from .registry import ToolCtx, ToolError, tool

FILE = Field(description="Tên tệp .docx trong phiên")


def _paragraph(doc, index: int):
    paras = doc.paragraphs
    if not 0 <= index < len(paras):
        raise ToolError(f"Chỉ số đoạn {index} không tồn tại (tài liệu có {len(paras)} đoạn, đánh số từ 0)")
    return paras[index]


def _check_selection(ctx: ToolCtx, index: int) -> None:
    sel = ctx.selection
    if sel and sel.paragraphs is not None and index not in sel.paragraphs:
        raise ToolError(f"Đoạn {index} nằm ngoài các đoạn người dùng chọn {sel.paragraphs}")


class InspectArgs(BaseModel):
    file: str = FILE
    start: int = Field(0, description="Đoạn bắt đầu (từ 0)")
    limit: int = Field(100, description="Số đoạn tối đa trả về")


def para_text(p) -> str:
    """Chữ của đoạn như khi chấp nhận mọi đề xuất (gồm chữ trong <w:ins>, bỏ chữ trong <w:del>)."""
    return "".join(t.text or "" for t in p._p.xpath(".//w:t[not(ancestor::w:del)]"))


_MATH_TAGS = {qn("m:oMath"), qn("m:oMathPara")}


def _markup(el) -> str:
    out = []
    for c in el:
        if c.tag == qn("m:oMathPara"):
            out.append("$$" + omml.to_latex(c) + "$$")
        elif c.tag == qn("m:oMath"):
            out.append("$" + omml.to_latex(c) + "$")
        elif c.tag == qn("w:r"):
            out += [t.text or "" for t in c.iter(qn("w:t"))]
            out += ["\t" for _ in c.iter(qn("w:tab"))]
        elif c.tag in (qn("w:ins"), qn("w:hyperlink"), qn("w:smartTag"), qn("w:sdt"), qn("w:sdtContent"),
                       qn("w:fldSimple")):
            out.append(_markup(c))
    return "".join(out)


def para_markup(p) -> str:
    """Chữ của đoạn kèm công thức dạng LaTeX: $...$ trong dòng, $$...$$ đứng riêng (giữ nguyên khi viết lại)."""
    return _markup(p._p)


def document_equations(path) -> list[dict]:
    """Mọi công thức trong thân tài liệu theo thứ tự xuất hiện (cả trong bảng) — để giao diện vẽ lại bằng KaTeX."""
    body = Document(path).element.body
    return [{"latex": omml.to_latex(m), "display": m.getparent().tag == qn("m:oMathPara")}
            for m in body.iter(qn("m:oMath"))]


def has_equations(p) -> bool:
    return any(c.tag in _MATH_TAGS for c in p._p.iter())


def write_paragraph(p, text: str) -> None:
    """Thay toàn bộ nội dung đoạn, giữ định dạng run đầu. $...$ / $$...$$ → công thức Word thật (OMML)."""
    template = next(iter(p._p.iter(qn("w:r"))), None)
    rpr = template.find(qn("w:rPr")) if template is not None else None
    for c in list(p._p):
        if c.tag != qn("w:pPr"):
            p._p.remove(c)
    try:
        parts = omml.split_math(text)
        if len(parts) == 1 and parts[0][0] == "display":
            p._p.append(omml.latex_to_omml_para(parts[0][1]))
            return
        for kind, value in parts:
            if kind == "text":
                r = OxmlElement("w:r")
                if rpr is not None:
                    r.append(copy.deepcopy(rpr))
                t = OxmlElement("w:t")
                t.set(qn("xml:space"), "preserve")
                t.text = value
                r.append(t)
                p._p.append(r)
            else:  # công thức giữa câu luôn là công thức trong dòng
                p._p.append(omml.latex_to_omml(value))
    except omml.MathError as e:
        raise ToolError(f"{e}. Viết lại công thức LaTeX (ví dụ $\\frac{{a}}{{b}}$, $x^2$, $\\sqrt{{x}}$)")


def _pending(p) -> dict | None:
    deleted = "".join(t.text or "" for t in p._p.xpath(".//w:delText"))
    inserted = "".join(t.text or "" for t in p._p.xpath(".//w:ins//w:t"))
    return {"old": deleted[:300], "new": inserted[:300]} if deleted or inserted else None


@tool("word_inspect", "Xem dàn ý tài liệu: các đoạn văn kèm chỉ số, style và nội dung (cắt ở 300 ký tự); "
      "công thức toán hiện dạng LaTeX $...$ (trong dòng) hoặc $$...$$ (riêng dòng); "
      "đoạn có đề xuất Track Changes đang chờ duyệt có thêm pending_suggestion. Luôn gọi trước khi sửa.",
      InspectArgs, kind="docx")
def word_inspect(args: InspectArgs, ctx: ToolCtx) -> dict:
    doc = Document(ctx.path)
    paras = doc.paragraphs
    items = []
    for i, p in enumerate(paras[args.start:args.start + args.limit], start=args.start):
        item = {"index": i, "style": p.style.name, "text": para_markup(p)[:300]}
        if (pending := _pending(p)) is not None:
            item["pending_suggestion"] = pending  # đề xuất Track Changes chờ người dùng duyệt
        items.append(item)
    return {"total_paragraphs": len(paras), "tables": len(doc.tables), "comments": len(list(doc.comments)),
            "paragraphs": items}



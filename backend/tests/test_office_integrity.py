"""Regression coverage for Office metadata and failed operations through the executor."""
import asyncio
import io

import openpyxl
import pytest
from openpyxl.comments import Comment
from openpyxl.styles import Font

from app.tools.executor import ToolExecutor
from app.versioning import store


async def approve(_name, _args):
    return True


def workbook_bytes(merged=False):
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    sheet.title = "Data"
    sheet.append(["Name", "Amount"])
    sheet.append(["Zulu", 20])
    sheet.append(["Alpha", 10])
    sheet["A2"].comment = Comment("Zulu source", "Reviewer")
    sheet["A2"].hyperlink = "https://example.com/zulu"
    sheet["A2"].font = Font(bold=True)
    sheet["D2"] = "Outside selection"
    if merged:
        sheet.merge_cells("A2:A3")
    buffer = io.BytesIO()
    workbook.save(buffer)
    return buffer.getvalue()


def sort(executor, filename):
    return asyncio.run(executor.run("excel_sort_range", {
        "file": filename, "sheet": "Data", "range": "A2:B3", "by_column": "B",
    }))


def test_sort_moves_comments_hyperlinks_and_styles_with_values(db, chat):
    file = store.create_file(db, chat.id, "metadata.xlsx", workbook_bytes())
    result = sort(ToolExecutor(db, chat.id, approve), file.name)
    assert result.ok
    sheet = openpyxl.load_workbook(store.working_path(file))["Data"]
    assert [sheet["A2"].value, sheet["A3"].value] == ["Alpha", "Zulu"]
    assert sheet["A2"].comment is None
    assert sheet["A2"].hyperlink is None
    assert sheet["A3"].comment.text == "Zulu source"
    assert sheet["A3"].hyperlink.target == "https://example.com/zulu"
    assert sheet["A3"].hyperlink.ref == "A3"
    assert sheet["A3"].font.bold
    assert sheet["D2"].value == "Outside selection"
    store.undo(db, file)
    restored = openpyxl.load_workbook(store.working_path(file))["Data"]
    assert restored["A2"].comment.text == "Zulu source"
    assert restored["A2"].hyperlink.target == "https://example.com/zulu"


def test_sort_rejects_merged_ranges_without_changing_file(db, chat):
    file = store.create_file(db, chat.id, "merged.xlsx", workbook_bytes(merged=True))
    before = store.working_path(file).read_bytes()
    result = sort(ToolExecutor(db, chat.id, approve), file.name)
    assert not result.ok
    assert "gộp" in result.data["error"]
    assert store.working_path(file).read_bytes() == before


@pytest.mark.parametrize("formula", ["=FOO(B2)", "=SUM(Missing!B2:B3)"])
def test_invalid_formula_batch_preserves_original_file(db, chat, formula):
    file = store.create_file(db, chat.id, "formulas.xlsx", workbook_bytes())
    before = store.working_path(file).read_bytes()
    result = asyncio.run(ToolExecutor(db, chat.id, approve).run("excel_write_cells", {
        "file": file.name, "sheet": "Data", "cells": [
            {"ref": "B2", "value": 999}, {"ref": "B3", "value": formula},
        ],
    }))
    assert not result.ok
    assert store.working_path(file).read_bytes() == before

import hashlib
import json
from xml.etree import ElementTree
from zipfile import ZipFile

import openpyxl
import pytest
from docx import Document
from pptx import Presentation

from eval import office_samples


def test_exported_samples_are_readable_and_include_expectations(tmp_path):
    output = tmp_path / "samples"
    manifest = office_samples.export_samples(output)
    assert manifest == json.loads((output / "manifest.json").read_text(encoding="utf-8"))
    assert len(manifest["inputs"]) == 9
    fixtures = {item["id"] for item in manifest["inputs"]}
    for item in manifest["inputs"]:
        path = output / item["file"]
        assert hashlib.sha256(path.read_bytes()).hexdigest() == item["sha256"]
        with ZipFile(path) as package:
            assert package.testzip() is None
            for name in package.namelist():
                if name.endswith((".xml", ".rels")):
                    ElementTree.fromstring(package.read(name))
        readers = {".xlsx": openpyxl.load_workbook, ".docx": Document, ".pptx": Presentation}
        assert readers[path.suffix](path) is not None
    for case in manifest["cases"]:
        assert set(case.get("inputs", [])) <= fixtures
        assert case["checks"]


def test_export_refuses_to_overwrite_existing_samples(tmp_path):
    sentinel = tmp_path / "keep.txt"
    sentinel.write_text("original", encoding="utf-8")
    with pytest.raises(FileExistsError):
        office_samples.export_samples(tmp_path)
    assert sentinel.read_text(encoding="utf-8") == "original"


def test_failed_export_does_not_publish_partial_output(tmp_path, monkeypatch):
    def fail():
        raise ValueError("fixture failed")

    monkeypatch.setattr(office_samples, "make_inputs", lambda: {"broken": fail})
    output = tmp_path / "samples"
    with pytest.raises(ValueError, match="fixture failed"):
        office_samples.export_samples(output)
    assert not output.exists()
    assert list(tmp_path.iterdir()) == []

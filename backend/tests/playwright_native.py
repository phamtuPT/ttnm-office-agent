"""Start the Native backend for Playwright with a picker confined to the test fixture."""

import os
import sys
from pathlib import Path

import uvicorn

from app.workspaces import windows_fs


if __name__ == "__main__":
    root = Path(os.environ["OFFICE_PLAYWRIGHT_WORKSPACE"])
    (root / "Subfolder").mkdir(parents=True)
    (root / "ignored.txt").write_text("fixture outside the supported formats", encoding="utf-8")

    def pick() -> str | None:
        choice = root.parent / "picker.txt"
        selected = choice.read_text(encoding="utf-8") if choice.exists() else "root"
        if selected == "cancel":
            return None
        return str(root / "Subfolder" if selected == "nested" else root)

    windows_fs.pick = pick
    uvicorn.run("app.main:app", host="127.0.0.1", port=int(sys.argv[1]))

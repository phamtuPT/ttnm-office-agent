"""Managed workspace storage on POSIX/Docker when Windows NTFS companion bridge is not active.

Implements the same Root contract as windows_fs.Root and bridge.RemoteRoot so
Workspace -> Agent Permissions, atomic/versioned edits, rename, delete, and undo
work seamlessly inside Docker without requiring Start-Workspace.ps1.
"""
import hashlib
import os
import re
from pathlib import Path
from uuid import uuid4

from ..config import get_settings
from . import bridge, windows_fs

MAX_BYTES = 20 * 1024 * 1024
PREFIX = "managed:"


def enabled() -> bool:
    return get_settings().local_workspace_enabled and os.name != "nt" and not bridge.enabled()


def is_managed(root_id: str | None) -> bool:
    return bool(root_id and root_id.startswith(PREFIX))


def workspaces_dir() -> Path:
    path = get_settings().storage_dir.resolve() / "workspaces"
    path.mkdir(parents=True, exist_ok=True)
    return path


def _stat_id(path: Path) -> str:
    st = path.stat(follow_symlinks=False)
    return f"{PREFIX}{st.st_dev}:{st.st_ino}"


def _revision(file_id: str, data: bytes) -> str:
    return hashlib.sha256(file_id.encode() + b":" + data).hexdigest()


def _safe_folder_name(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "-", name.strip()).strip(". ")
    return cleaned[:80] or "Workspace"


class ManagedRoot:
    def __init__(self, path: Path):
        self.path = path
        self.id = _stat_id(path)
        self.ancestors: list[str] = []

    def close(self) -> None:
        pass

    def _walk(self, segments: list[str], *, directory: bool) -> tuple[Path, list[str]]:
        current = self.path
        ids = [self.id]
        limit = len(segments) if directory else max(len(segments) - 1, 0)
        for part in segments[:limit]:
            current = current / part
            if current.is_symlink() or not current.is_dir():
                raise FileNotFoundError("Không tìm thấy thư mục trong workspace")
            ids.append(_stat_id(current))
        if not directory and segments:
            current = current / segments[-1]
        return current, ids

    def entries(self, directory: str = "", authorize=None):
        segments = windows_fs.parts(directory, directory=True)
        folder, ids = self._walk(segments, directory=True)
        if authorize:
            authorize(ids[-1], ids[:-1])
        items = []
        with os.scandir(folder) as it:
            for item in it:
                if item.name.startswith(".office-agent-") or item.is_symlink():
                    continue
                if item.is_dir(follow_symlinks=False):
                    items.append((item.name, True))
                elif item.is_file(follow_symlinks=False):
                    items.append((item.name, False))
        return iter(items)

    def identify(self, relative: str, directory: bool = False, authorize=None, *, missing_ok: bool = False):
        segments = windows_fs.parts(relative, directory=directory)
        target, ids = self._walk(segments, directory=directory)
        if directory:
            if authorize:
                authorize(ids[-1], ids[:-1])
            return ids[-1], ids[:-1]
        if not target.exists():
            if not missing_ok:
                raise FileNotFoundError("Không tìm thấy tệp trong workspace")
            return None, ids
        if target.is_symlink() or not target.is_file():
            raise OSError("Workspace chỉ dùng tệp thường và thư mục không có liên kết")
        file_id = _stat_id(target)
        if authorize:
            authorize(file_id, ids)
        return file_id, ids

    def read(self, relative: str, authorize=None) -> tuple[bytes, str]:
        segments = windows_fs.parts(relative)
        target, ids = self._walk(segments, directory=False)
        if not target.exists():
            raise FileNotFoundError("Không tìm thấy tệp trong workspace")
        if target.is_symlink() or not target.is_file():
            raise OSError("Workspace chỉ dùng tệp thường và thư mục không có liên kết")
        file_id = _stat_id(target)
        if authorize:
            authorize(file_id, ids)
        if target.stat(follow_symlinks=False).st_size > MAX_BYTES:
            raise OSError("Tệp vượt quá 20 MB")
        data = target.read_bytes()
        return data, _revision(file_id, data)

    def create(self, relative: str, data: bytes, authorize=None) -> None:
        if len(data) > MAX_BYTES:
            raise OSError("Tệp vượt quá 20 MB")
        segments = windows_fs.parts(relative)
        target, ids = self._walk(segments, directory=False)
        if authorize:
            authorize(None, ids)
        if target.exists():
            raise FileExistsError("Tệp đã tồn tại trong workspace")
        with target.open("xb") as f:
            try:
                f.write(data)
                f.flush()
                os.fsync(f.fileno())
            except BaseException:
                target.unlink(missing_ok=True)
                raise

    def rename_file(self, relative: str, name: str) -> None:
        old_segments = windows_fs.parts(relative)
        if len(windows_fs.parts(name)) != 1:
            raise OSError("Tên tệp không hợp lệ")
        target, _ = self._walk(old_segments, directory=False)
        if not target.exists():
            raise FileNotFoundError("Không tìm thấy tệp trong workspace")
        dest = target.with_name(name)
        if dest.exists() and not (target.name.casefold() == name.casefold() and os.path.samefile(target, dest)):
            raise FileExistsError("Tệp đã tồn tại trong workspace")
        os.rename(target, dest)

    def replace(self, relative: str, data: bytes, revision: str, authorize=None, before_write=None) -> str:
        if len(data) > MAX_BYTES:
            raise OSError("Tệp vượt quá 20 MB")
        segments = windows_fs.parts(relative)
        target, ids = self._walk(segments, directory=False)
        if not target.exists():
            raise FileNotFoundError("Không tìm thấy tệp trong workspace")
        if target.is_symlink() or not target.is_file():
            raise OSError("Workspace chỉ dùng tệp thường và thư mục không có liên kết")
        file_id = _stat_id(target)
        if authorize:
            authorize(file_id, ids)
        original = target.read_bytes()
        if _revision(file_id, original) != revision:
            raise OSError("Tệp đã thay đổi, hãy thử lại")
        if original == data:
            return revision
        if before_write:
            before_write(file_id, original)
        # Ghi đè trực tiếp trên cùng inode để file_id, lịch sử và phân quyền luôn ổn định.
        with target.open("r+b") as f:
            try:
                f.seek(0)
                f.write(data)
                f.truncate()
                f.flush()
                os.fsync(f.fileno())
            except OSError:
                f.seek(0)
                f.write(original)
                f.truncate()
                f.flush()
                raise
        return _revision(file_id, data)

    def delete(self, relative: str, expected: str, authorize=None) -> None:
        segments = windows_fs.parts(relative)
        target, ids = self._walk(segments, directory=False)
        if not target.exists():
            raise FileNotFoundError("Không tìm thấy tệp trong workspace")
        file_id = _stat_id(target)
        if authorize:
            authorize(file_id, ids)
        if expected != file_id:
            raise OSError("Tệp đã thay đổi, hãy thử lại")
        target.unlink()


def create_workspace(name: str | None = None) -> ManagedRoot:
    base = workspaces_dir()
    if name and name.strip():
        stem = _safe_folder_name(name)
        candidate = base / stem
        idx = 2
        while candidate.exists():
            candidate = base / f"{stem} ({idx})"
            idx += 1
    else:
        idx = 1
        while (base / f"Workspace {idx}").exists():
            idx += 1
        candidate = base / f"Workspace {idx}"
    candidate.mkdir(parents=False, exist_ok=False)
    return ManagedRoot(candidate)


def connect(path: str | Path) -> ManagedRoot:
    base = workspaces_dir()
    target = Path(path).resolve()
    if target == base or base not in target.parents:
        raise OSError("Thư mục workspace nằm ngoài vùng lưu trữ hợp lệ")
    if target.is_symlink() or not target.is_dir():
        raise FileNotFoundError("Không tìm thấy thư mục workspace")
    return ManagedRoot(target)

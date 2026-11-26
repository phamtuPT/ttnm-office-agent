"""Local NTFS access. Every ancestor is opened without following reparse points and pinned during I/O."""
import ctypes as c
import hashlib
import os
import re
from contextlib import ExitStack, contextmanager
from ctypes import wintypes as w
from pathlib import Path
from uuid import uuid4

MAX_BYTES = 20 * 1024 * 1024
REPARSE = 0x400
DIRECTORY = 0x10
READ = 0x80000000
WRITE = 0x40000000
DELETE = 0x10000
ATTRIBUTES = 0x80


class Info(c.Structure):
    _fields_ = [("attrs", w.DWORD), ("created", w.FILETIME), ("accessed", w.FILETIME),
                ("written", w.FILETIME), ("volume", w.DWORD), ("size_hi", w.DWORD),
                ("size_lo", w.DWORD), ("links", w.DWORD), ("id_hi", w.DWORD), ("id_lo", w.DWORD)]


class FileIdDescriptor(c.Structure):
    # The Win32 identifier union is 16 bytes. NTFS FileIdType uses the first 8.
    _fields_ = [("size", w.DWORD), ("type", c.c_int), ("file_id", c.c_uint64), ("reserved", c.c_uint64)]


if os.name == "nt":
    kernel = c.WinDLL("kernel32", use_last_error=True)

    def bind(name, result, *args):
        func = getattr(kernel, name)
        func.restype, func.argtypes = result, args
        return func

    open_handle = bind("CreateFileW", w.HANDLE, w.LPCWSTR, w.DWORD, w.DWORD, c.c_void_p,
                       w.DWORD, w.DWORD, w.HANDLE)
    close_handle = bind("CloseHandle", w.BOOL, w.HANDLE)
    open_by_id = bind("OpenFileById", w.HANDLE, w.HANDLE, c.POINTER(FileIdDescriptor), w.DWORD,
                      w.DWORD, c.c_void_p, w.DWORD)
    logical_drives = bind("GetLogicalDrives", w.DWORD)
    information = bind("GetFileInformationByHandle", w.BOOL, w.HANDLE, c.POINTER(Info))
    final_name = bind("GetFinalPathNameByHandleW", w.DWORD, w.HANDLE, w.LPWSTR, w.DWORD, w.DWORD)
    set_information = bind("SetFileInformationByHandle", w.BOOL, w.HANDLE, c.c_int, c.c_void_p, w.DWORD)
    read_file = bind("ReadFile", w.BOOL, w.HANDLE, c.c_void_p, w.DWORD, c.POINTER(w.DWORD), c.c_void_p)
    write_file = bind("WriteFile", w.BOOL, w.HANDLE, c.c_void_p, w.DWORD, c.POINTER(w.DWORD), c.c_void_p)
    flush = bind("FlushFileBuffers", w.BOOL, w.HANDLE)
    seek = bind("SetFilePointerEx", w.BOOL, w.HANDLE, c.c_longlong, c.c_void_p, w.DWORD)
    truncate = bind("SetEndOfFile", w.BOOL, w.HANDLE)
    drive_type = bind("GetDriveTypeW", w.UINT, w.LPCWSTR)
    volume_info = bind("GetVolumeInformationW", w.BOOL, w.LPCWSTR, w.LPWSTR, w.DWORD,
                       c.c_void_p, c.c_void_p, c.c_void_p, w.LPWSTR, w.DWORD)
    ntdll = c.WinDLL("ntdll")
    native_set = ntdll.NtSetInformationFile
    native_set.argtypes = [w.HANDLE, c.c_void_p, c.c_void_p, w.DWORD, c.c_int]
    native_set.restype = w.LONG
    dos_error = ntdll.RtlNtStatusToDosError
    dos_error.argtypes, dos_error.restype = [w.LONG], w.DWORD


def parts(relative: str, *, directory=False) -> list[str]:
    if directory and relative == "":
        return []
    segments = relative.split("/")
    for part in segments:
        stem = part.split(".")[0].rstrip(" ").upper()
        if (not part or len(part) > 255 or part.endswith((" ", ".")) or
                re.search(r'[<>:"\\|?*\x00-\x1f]', part) or part.lower().startswith(".office-agent-") or
                re.fullmatch(r"(CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])", stem)):
            raise OSError("Đường dẫn workspace không hợp lệ")
    return segments


def check(result):
    if not result:
        raise c.WinError(c.get_last_error())


def stat(handle):
    value = Info()
    check(information(handle, c.byref(value)))
    return value


def identity(info):
    return f"{info.volume}:{info.id_hi}:{info.id_lo}:{info.created.dwHighDateTime}:{info.created.dwLowDateTime}"


def revision_of(info, data):
    return hashlib.sha256(identity(info).encode() + b":" + data).hexdigest()


def extended(path):
    return "\\\\?\\" + str(path)


def path_from_handle(handle):
    name = c.create_unicode_buffer(32768)
    size = final_name(handle, name, len(name), 0)
    check(0 < size < len(name))
    return name.value


@contextmanager
def opened(path, access, directory=False, *, share=1, creation=3):
    handle = open_handle(extended(path), access, share, None, creation, 0x02200000, None)
    if handle == c.c_void_p(-1).value:
        raise c.WinError(c.get_last_error())
    try:
        info = stat(handle)
        if (info.attrs & REPARSE or bool(info.attrs & DIRECTORY) != directory or
                (not directory and info.links != 1)):
            raise OSError("Workspace chỉ dùng tệp thường và thư mục không có liên kết")
        if path_from_handle(handle).casefold() != extended(path).casefold():
            raise OSError("Đường dẫn workspace dùng tên thay thế")
        yield handle, info
    finally:
        close_handle(handle)


def read_bytes(handle, info):
    size = (info.size_hi << 32) | info.size_lo
    if size > MAX_BYTES:
        raise OSError("Tệp vượt quá 20 MB")
    data = c.create_string_buffer(size)
    count = w.DWORD()
    if size:
        check(read_file(handle, data, size, c.byref(count), None))
    if count.value != size:
        raise OSError("Không đọc đủ nội dung tệp")
    return data.raw


def unlink(handle):
    flag = w.BOOL(True)
    check(set_information(handle, 4, c.byref(flag), c.sizeof(flag)))


def rename(handle, parent, name):
    # FILE_RENAME_INFO uses a byte length for its trailing UTF-16 string.
    name_bytes = name.encode("utf-16-le")

    class RenameInfo(c.Structure):
        _fields_ = [("flags", w.DWORD), ("root", w.HANDLE), ("length", w.DWORD),
                    ("name", c.c_char * len(name_bytes))]

    info = RenameInfo(0, parent, len(name_bytes))
    c.memmove(c.addressof(info) + RenameInfo.name.offset, name_bytes, len(name_bytes))
    status = native_set(handle, (c.c_void_p * 2)(), c.byref(info), c.sizeof(info), 10)
    if status < 0:
        raise c.WinError(dos_error(status))


def write_bytes(handle, data):
    count = w.DWORD()
    check(seek(handle, 0, None, 0))
    check(write_file(handle, data, len(data), c.byref(count), None))
    if count.value != len(data):
        raise OSError("Không ghi đủ nội dung tệp")
    check(truncate(handle))
    check(flush(handle))


class Root:
    def __init__(self, path, stack, handle, info):
        self.path, self._stack, self.handle, self.id = path, stack, handle, identity(info)
        self.ancestors = []

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()

    def close(self):
        self._stack.close()

    @contextmanager
    def parent(self, relatives):
        with ExitStack() as stack:
            path, handle = self.path, self.handle
            ids = [self.id]
            for part in relatives:
                path /= part
                handle, info = stack.enter_context(opened(path, READ, True, share=3))
                ids.append(identity(info))
            yield path, handle, ids

    def entries(self, directory, authorize=None):
        with self.parent(parts(directory, directory=True)) as (path, _, ids):
            if authorize:
                authorize(ids[-1], ids[:-1])
            with os.scandir(extended(path)) as entries:
                yield from ((item.name, item.is_dir(follow_symlinks=False))
                            for item in entries if not item.stat(follow_symlinks=False).st_file_attributes & REPARSE)

    def identity(self, relative):
        return self.identify(relative)[0]

    def identify(self, relative, directory=False, authorize=None, *, missing_ok=False):
        if directory:
            with self.parent(parts(relative, directory=True)) as (_, _, ids):
                if authorize:
                    authorize(ids[-1], ids[:-1])
                return ids[-1], ids[:-1]
        *folders, name = parts(relative)
        with self.parent(folders) as (path, _, ids):
            try:
                with opened(path / name, ATTRIBUTES, share=3) as (_, info):
                    file_id = identity(info)
            except FileNotFoundError:
                if not missing_ok:
                    raise
                return None, ids
            if authorize:
                authorize(file_id, ids)
            return file_id, ids

    def read(self, relative, authorize=None):
        *folders, name = parts(relative)
        with self.parent(folders) as (path, _, ids), opened(path / name, READ) as (handle, info):
            if authorize:
                authorize(identity(info), ids)
            data = read_bytes(handle, info)
            return data, revision_of(info, data)

    def create(self, relative, data, authorize=None):
        if len(data) > MAX_BYTES:
            raise OSError("Tệp vượt quá 20 MB")
        *folders, name = parts(relative)
        with self.parent(folders) as (path, parent, ids):
            if authorize:
                authorize(None, ids)
            scratch = path / (".office-agent-" + uuid4().hex)
            with opened(scratch, WRITE | DELETE, share=0, creation=1) as (staged, _):
                try:
                    write_bytes(staged, data)
                    rename(staged, parent, name)
                except BaseException:
                    unlink(staged)
                    raise

    def rename_file(self, relative, name):
        *folders, old_name = parts(relative)
        with self.parent(folders) as (path, parent, _), opened(path / old_name, DELETE) as (handle, _):
            rename(handle, parent, name)

    def replace(self, relative, data, revision, authorize=None, before_write=None):
        if len(data) > MAX_BYTES:
            raise OSError("Tệp vượt quá 20 MB")
        *folders, name = parts(relative)
        with self.parent(folders) as (path, _, ids), opened(path / name, READ | WRITE, share=0) as (handle, info):
            if authorize:
                authorize(identity(info), ids)
            original = read_bytes(handle, info)
            if revision_of(info, original) != revision:
                raise OSError("Tệp đã thay đổi, hãy thử lại")
            if original == data:
                return revision
            if before_write:
                before_write(identity(info), original)
            try:
                write_bytes(handle, data)
            except OSError:
                write_bytes(handle, original)
                raise
            return revision_of(info, data)

    def delete(self, relative, expected, authorize=None):
        *folders, name = parts(relative)
        with self.parent(folders) as (path, _, ids), opened(path / name, DELETE) as (handle, info):
            actual = identity(info)
            if authorize:
                authorize(actual, ids)
            if expected != actual:
                raise OSError("Tệp đã thay đổi, hãy thử lại")
            unlink(handle)


def connect(path):
    path = Path(path)
    anchor = path.anchor
    filesystem = c.create_unicode_buffer(32)
    if (os.name != "nt" or not re.fullmatch(r"[A-Za-z]:\\", anchor) or path == Path(anchor)
            or drive_type(anchor) != 3
            or not volume_info(anchor, None, 0, None, None, None, filesystem, len(filesystem))
            or filesystem.value != "NTFS"):
        raise OSError("Chọn một thư mục trên ổ NTFS cục bộ")
    stack = ExitStack()
    try:
        current = Path(anchor)
        handle, info = stack.enter_context(opened(current, READ, True, share=3))
        ancestors = []
        for part in parts(path.relative_to(current).as_posix()):
            ancestors.append(identity(info))
            current /= part
            handle, info = stack.enter_context(opened(current, READ, True, share=3))
        root = Root(current, stack, handle, info)
        root.ancestors = ancestors
        return root
    except BaseException:
        stack.close()
        raise


def _desktop_name():
    if os.name != "nt":
        return None
    user32 = c.WinDLL("user32", use_last_error=True)
    get_tid = kernel.GetCurrentThreadId
    get_tid.restype = w.DWORD
    get_desk = user32.GetThreadDesktop
    get_desk.argtypes, get_desk.restype = [w.DWORD], w.HANDLE
    get_info = user32.GetUserObjectInformationW
    get_info.argtypes = [w.HANDLE, c.c_int, c.c_void_p, w.DWORD, c.POINTER(w.DWORD)]
    get_info.restype = w.BOOL
    desk = get_desk(get_tid())
    if not desk:
        return None
    buf = c.create_unicode_buffer(256)
    needed = w.DWORD()
    if not get_info(desk, 2, buf, c.sizeof(buf), c.byref(needed)):
        return None
    return buf.value


def pick():
    desktop = _desktop_name()
    if desktop and desktop.casefold() != "default":
        raise PermissionError(
            f"Hộp thoại chọn thư mục đang chạy ở desktop nền ({desktop}) nên không hiển thị trên màn hình. "
            "Hãy tự mở PowerShell/cmd trên Windows rồi chạy Start-Workspace.ps1 hoặc chạy trực tiếp run.bat."
        )
    import tkinter as tk
    from tkinter import filedialog

    window = tk.Tk()
    window.withdraw()
    window.update_idletasks()
    window.attributes("-topmost", True)
    window.lift()
    try:
        return filedialog.askdirectory(parent=window, title="Chọn thư mục workspace", mustexist=True)
    finally:
        window.destroy()


def connect_by_identity(root_id):
    """Recover a workspace saved before the native picker path was retained."""
    try:
        volume, high, low, _, _ = (int(part) for part in root_id.split(":"))
    except ValueError:
        raise OSError("Định danh workspace không hợp lệ") from None
    drives = logical_drives()
    descriptor = FileIdDescriptor(c.sizeof(FileIdDescriptor), 0, (high << 32) | low)
    for index in range(26):
        if not drives & (1 << index):
            continue
        drive = f"{chr(ord('A') + index)}:\\"
        if drive_type(drive) != 3:
            continue
        try:
            with opened(Path(drive), ATTRIBUTES, True, share=3) as (volume_handle, info):
                if info.volume != volume:
                    continue
                candidate = open_by_id(volume_handle, c.byref(descriptor), ATTRIBUTES, 3, None, 0x02200000)
                if candidate == c.c_void_p(-1).value:
                    continue
                try:
                    info = stat(candidate)
                    if not info.attrs & DIRECTORY or info.attrs & REPARSE or identity(info) != root_id:
                        continue
                    path = path_from_handle(candidate)
                    if not re.match(r"^\\\\\?\\[A-Za-z]:\\", path):
                        continue
                    root = connect(path[4:])
                    if root.id == root_id:
                        return root
                    root.close()
                finally:
                    close_handle(candidate)
        except OSError:
            continue
    raise FileNotFoundError("Không tìm được thư mục gốc đã lưu")

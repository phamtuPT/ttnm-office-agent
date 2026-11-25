import asyncio
import hashlib
import json
import os
import socket
from contextlib import contextmanager
from pathlib import Path
from threading import Lock, RLock
from urllib.parse import urlsplit
from uuid import uuid4

from openpyxl.utils.cell import range_boundaries

from ..config import get_settings
from ..db import SessionLocal, ToolCallLog, Turn, Workspace
from . import bridge, managed_fs, windows_fs

RIGHTS = ("read", "edit", "delete", "create")
OFFICE = {"xlsx", "docx", "pptx"}
WORKSPACE_FORMATS = OFFICE | {"xls", "doc", "ppt"}
LOCK = RLock()
PICKER = Lock()
ROOTS = {}
TURNS = {}


class WorkspaceError(OSError):
    pass


def local(connection):
    cfg = get_settings()
    origin = connection.headers.get("origin")
    site = connection.headers.get("sec-fetch-site")
    ui = urlsplit(cfg.local_workspace_origin)
    peers = {"127.0.0.1", "::1"}
    companion = bridge.enabled()
    managed = managed_fs.enabled()
    if companion or managed:
        try:
            peers = {socket.gethostbyname("frontend")}
        except OSError:
            return False
    return ((os.name == "nt" or companion or managed) and cfg.local_workspace_enabled and ui.hostname in {"127.0.0.1", "localhost"}
            and connection.client is not None and connection.client.host in peers
            and connection.headers.get("host") == ui.netloc
            and (origin == cfg.local_workspace_origin or (origin is None and site == "same-origin"
                 and connection.scope.get("method") == "GET")))


def kind(path):
    _, dot, extension = path.rsplit("/", 1)[-1].rpartition(".")
    return extension.lower() if dot else ""


def version_number(revision):
    return int(revision[:12], 16)


def valid_selection(file_kind, selection):
    if file_kind == "docx":
        return (bool(selection.paragraphs) and all(index >= 0 for index in selection.paragraphs)
                and not (selection.sheet or selection.range or selection.slides is not None))
    if file_kind == "pptx":
        return (bool(selection.slides) and all(index >= 0 for index in selection.slides)
                and not (selection.sheet or selection.range or selection.paragraphs is not None))
    if file_kind != "xlsx" or not selection.sheet or not selection.range or selection.slides is not None or selection.paragraphs is not None:
        return False
    try:
        c1, r1, c2, r2 = range_boundaries(selection.range)
        return 1 <= c1 <= c2 <= 16384 and 1 <= r1 <= r2 <= 1048576
    except (TypeError, ValueError):
        return False


def matching_rules(rules, path, target_id, ancestor_ids, directory=False):
    key = path.upper()
    direct, inherited = [], []
    for rule_key, rule in rules.items():
        folder = rule.get("directory", False)
        rule_id = rule["file_id"]
        if folder == directory and (rule_key == key or (target_id is not None and rule_id == target_id)):
            direct.append((rule_key, rule))
        elif folder and (rule_id in ancestor_ids or (not rule_key and key) or key.startswith(rule_key + "/")):
            inherited.append((rule_key, rule))
    return direct, inherited


def policy(rules, path, target_id, ancestor_ids=(), directory=False):
    direct, inherited = matching_rules(rules, path, target_id, ancestor_ids, directory)
    local_denied = {right for _, rule in direct for right in rule["denied"]}
    inherited_denied = {right for _, rule in inherited for right in rule["denied"]}
    return {
        "permissions": {right: right not in local_denied | inherited_denied for right in RIGHTS},
        "denied": sorted(local_denied), "inherited_denied": sorted(inherited_denied),
        "rule_paths": [rule["path"] for _, rule in direct + inherited],
    }


def require_workspace_format(path):
    if kind(path) not in WORKSPACE_FORMATS:
        raise WorkspaceError("Workspace chỉ hỗ trợ các tệp .docx, .doc, .pptx, .ppt, .xlsx và .xls")


def change_epoch(workspace):
    workspace.epoch += 1


def cancel_turns(workspace_id):
    for task in tuple(TURNS.get(workspace_id, ())):
        task.get_loop().call_soon_threadsafe(task.cancel)


@contextmanager
def active_turn(workspace_id):
    task = asyncio.current_task()
    with LOCK:
        TURNS.setdefault(workspace_id, set()).add(task)
    try:
        yield
    finally:
        with LOCK:
            tasks = TURNS[workspace_id]
            tasks.discard(task)
            if not tasks:
                del TURNS[workspace_id]


class WorkspaceAccess:
    def __init__(self, workspace_id, epoch=None, *, owner=False):
        self.id, self.epoch, self.owner = workspace_id, epoch, owner

    @contextmanager
    def open(self):
        with LOCK, SessionLocal() as db:
            workspace = db.get(Workspace, self.id)
            root = ROOTS.get(self.id)
            if workspace is None or root is None:
                raise WorkspaceError("Workspace chưa kết nối. Hãy chọn lại thư mục.")
            if self.epoch is not None and workspace.epoch != self.epoch:
                raise WorkspaceError("Quyền workspace đã thay đổi")
            yield root, workspace.rules

    def verify(self):
        with self.open():
            pass

    def _authorize(self, rules, path, *rights, directory=False):
        if not directory:
            require_workspace_format(path)

        def check(target_id, ancestor_ids):
            if not self.owner:
                permissions = policy(rules, path, target_id, ancestor_ids, directory)["permissions"]
                if any(not permissions[right] for right in rights):
                    raise WorkspaceError("Quyền của agent không cho phép thao tác với đường dẫn này")
        return check

    def entries(self, directory="", *, offset=0, limit=100):
        with self.open() as (root, rules):
            entries = []
            authorize = self._authorize(rules, directory, "read", directory=True)
            for name, folder in sorted(root.entries(directory, authorize), key=lambda x: (not x[1], x[0].casefold())):
                path = f"{directory}/{name}" if directory else name
                if not folder and kind(path) not in WORKSPACE_FORMATS:
                    continue
                try:
                    target_id, ancestor_ids = root.identify(path, directory=folder)
                except OSError:
                    continue
                rights = policy(rules, path, target_id, ancestor_ids, folder)
                if self.owner or rights["permissions"]["read"]:
                    entries.append({"id": None if folder else target_id, "relative_path": path, "directory": folder,
                                    "kind": "folder" if folder else kind(path),
                                    **rights})
                if len(entries) > offset + limit:
                    break
            return {"entries": entries[offset:offset + limit],
                    "next_cursor": offset + limit if len(entries) > offset + limit else None}

    def read(self, path):
        with self.open() as (root, rules):
            return root.read(path, self._authorize(rules, path, "read"))

    def create(self, path, data):
        with self.open() as (root, rules):
            root.create(path, data, self._authorize(rules, path, "create"))

    def create_unique(self, name, data):
        path = Path(name)
        for i in range(1, 101):
            candidate = name if i == 1 else f"{path.stem} ({i}){path.suffix}"
            try:
                self.create(candidate, data)
                return candidate
            except FileExistsError:
                continue
        raise WorkspaceError("Đã có quá nhiều tệp trùng tên trong workspace")

    def replace(self, path, data, revision):
        with self.open() as (root, rules):
            return self._replace(root, path, data, revision, self._authorize(rules, path, "read", "edit"))

    def _replace(self, root, path, data, revision, authorize):
        change = None

        def backup(file_id, original):
            nonlocal change
            before = self._backup(file_id, original)
            after = self._backup(file_id, data)
            vault = self._vault(file_id)
            chain, cursor = self._version_chain(vault, before)
            chain = [*chain[:cursor + 1], after][-get_settings().max_generations:]
            change = (vault, chain, before, after)

        next_revision = root.replace(path, data, revision, authorize, backup)
        if change:
            vault, chain, before, after = change
            self._write_chain(vault, chain, len(chain) - 1)
            return {"before": before, "after": after, "file_key": vault.name, "revision": next_revision}

    def _vault(self, file_id):
        key = hashlib.sha256(file_id.encode()).hexdigest()
        folder = get_settings().storage_dir / "workspace-versions" / self.id / key
        if os.name == "nt":
            absolute = str(folder.absolute())
            prefix = "\\\\?\\"
            if absolute.startswith(prefix):
                return folder
            if absolute.startswith("\\\\"):
                return Path(prefix + "UNC\\" + absolute[2:])
            return Path(prefix + absolute)
        return folder

    def _backup(self, file_id, original):
        vault = self._vault(file_id)
        vault.mkdir(parents=True, exist_ok=True)
        digest = hashlib.sha256(original).hexdigest()
        snapshot = vault / digest
        if not snapshot.exists():
            pending = vault / (".tmp-" + uuid4().hex)
            try:
                with pending.open("xb") as outfile:
                    outfile.write(original)
                    outfile.flush()
                    os.fsync(outfile.fileno())
                pending.replace(snapshot)
            finally:
                pending.unlink(missing_ok=True)
        else:
            os.utime(snapshot, None)
        snapshots = self._snapshots(vault)
        for old in snapshots[get_settings().max_generations:]:
            old.unlink(missing_ok=True)
        return digest

    @staticmethod
    def _version_chain(vault, current):
        try:
            index = json.loads((vault / "index.json").read_text(encoding="utf-8"))
            chain, cursor = index["versions"], index["cursor"]
            if chain[cursor] == current:
                return chain, cursor
        except (OSError, ValueError, IndexError, KeyError, TypeError):
            pass
        return [current], 0

    @staticmethod
    def _write_chain(vault, chain, cursor):
        pending = vault / (".tmp-" + uuid4().hex)
        try:
            pending.write_text(json.dumps({"versions": chain, "cursor": cursor}), encoding="utf-8")
            pending.replace(vault / "index.json")
        finally:
            pending.unlink(missing_ok=True)

    def version_state(self, path):
        with self.open() as (root, rules):
            return self._version_state(root, rules, path)

    def _version_state(self, root, rules, path):
        authorize = self._authorize(rules, path, "read")
        file_id = None

        def authorized(actual, ancestors):
            nonlocal file_id
            authorize(actual, ancestors)
            file_id = actual

        data, revision = root.read(path, authorized)
        vault = self._vault(file_id)
        chain, cursor = self._version_chain(vault, hashlib.sha256(data).hexdigest())
        return vault, chain, cursor, revision

    def step_version(self, path, revision, direction):
        with self.open() as (root, rules):
            vault, chain, cursor, current = self._version_state(root, rules, path)
            target = cursor + direction
            if revision != current:
                raise WorkspaceError("Tệp đã thay đổi. Hãy tải lại bản xem trước.")
            if not 0 <= target < len(chain) or not (vault / chain[target]).is_file():
                raise WorkspaceError("Không còn phiên bản để hoàn tác hoặc làm lại")
            self._move_version(root, rules, path, vault, chain, target, revision)

    def _move_version(self, root, rules, path, vault, chain, target, revision):
        root.replace(path, (vault / chain[target]).read_bytes(), revision, self._authorize(rules, path, "read", "edit"))
        self._write_chain(vault, chain, target)

    def _undo_plan(self, root, rules, db, session_id, *, exclude_turn=None):
        logs = db.query(ToolCallLog).join(Turn, ToolCallLog.turn_id == Turn.id).filter(
            ToolCallLog.session_id == session_id, ToolCallLog.ok.is_(True), Turn.status != "running",
        ).order_by(Turn.created_at.desc(), ToolCallLog.created_at).all()
        changes = [row for row in logs if row.turn_id != exclude_turn and isinstance(row.result, dict)
                   and row.result.get("workspace_revision")]
        if not changes:
            raise WorkspaceError("Chưa có yêu cầu nào đã sửa tệp để hoàn tác")
        turn_id = changes[0].turn_id
        chain_changes = {}
        for row in changes:
            if row.turn_id != turn_id:
                break
            file = row.result["file"]
            before, after, file_key = (row.result["workspace_revision"][name] for name in ("before", "after", "file_key"))
            key = file.upper()
            if key in chain_changes:
                _, original, previous, previous_key = chain_changes[key]
                if previous != before or previous_key != file_key:
                    raise WorkspaceError("Có thay đổi xen giữa yêu cầu. Hãy khôi phục từng tệp từ lịch sử.")
                before = original
            chain_changes[key] = (file, before, after, file_key)

        operations = []
        for path, before, after, file_key in chain_changes.values():
            root.identify(path, authorize=self._authorize(rules, path, "read", "edit"))
            vault, chain, cursor, revision = self._version_state(root, rules, path)
            if vault.name != file_key or chain[cursor] != after or before not in chain[:cursor] or not (vault / before).is_file():
                raise WorkspaceError("Có tệp đã thay đổi sau yêu cầu. Hãy kiểm tra lịch sử trước khi khôi phục.")
            target = max(i for i, digest in enumerate(chain[:cursor]) if digest == before)
            operations.append((path, vault, chain, cursor, target, revision))
        return turn_id, operations

    def can_undo_turn(self, db, session_id) -> str | None:
        try:
            with self.open() as (root, rules):
                turn_id, _ = self._undo_plan(root, rules, db, session_id)
                return turn_id
        except OSError:
            return None

    def undo_request(self, db, session_id, *, exclude_turn=None):
        with self.open() as (root, rules):
            _, operations = self._undo_plan(root, rules, db, session_id, exclude_turn=exclude_turn)
            completed = []
            try:
                for path, vault, chain, cursor, target, revision in operations:
                    self._move_version(root, rules, path, vault, chain, target, revision)
                    completed.append((path, vault, chain, cursor, target))
            except OSError:
                for path, vault, chain, cursor, target in reversed(completed):
                    _, current_chain, current_cursor, revision = self._version_state(root, rules, path)
                    if current_chain == chain and current_cursor == target:
                        self._move_version(root, rules, path, vault, chain, cursor, revision)
                raise
        return [path for path, *_ in operations]

    @staticmethod
    def _snapshots(vault: Path):
        return sorted((p for p in vault.glob("*") if len(p.name) == 64),
                      key=lambda p: p.stat().st_mtime_ns, reverse=True)

    def history(self, path):
        with self.open() as (root, rules):
            vault, chain, cursor, _ = self._version_state(root, rules, path)
            return [{"id": p.name, "timestamp": p.stat().st_mtime} for p in self._snapshots(vault)
                    if p.name != chain[cursor]]

    def restore(self, path, snapshot, revision):
        with self.open() as (root, rules):
            authorize = self._authorize(rules, path, "read", "edit")
            file_id, _ = root.identify(path, authorize=authorize)
            prior = next((p for p in self._snapshots(self._vault(file_id)) if p.name == snapshot), None)
            if prior is None:
                raise WorkspaceError("Không tìm thấy phiên bản của tệp")
            return self._replace(root, path, prior.read_bytes(), revision, authorize)

    def deletion_token(self, path):
        with self.open() as (root, rules):
            file_id, _ = root.identify(path, authorize=self._authorize(rules, path, "delete"))
            return file_id

    def snapshot(self, path, snapshot):
        with self.open() as (root, rules):
            file_id, _ = root.identify(path, authorize=self._authorize(rules, path, "read"))
            prior = next((p for p in self._snapshots(self._vault(file_id)) if p.name == snapshot), None)
            if prior is None:
                raise WorkspaceError("Không tìm thấy phiên bản của tệp")
            return prior.read_bytes()

    def delete(self, path, file_id):
        with self.open() as (root, rules):
            root.delete(path, file_id, self._authorize(rules, path, "delete"))

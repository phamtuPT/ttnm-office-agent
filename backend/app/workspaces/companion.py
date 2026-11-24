"""Run on the signed-in Windows desktop: python -m app.workspaces.companion."""
import json
import os
import secrets
from multiprocessing import AuthenticationError
from multiprocessing.connection import Listener
from pathlib import Path

from . import bridge, windows_fs

STATE = Path(os.environ.get("LOCALAPPDATA", ".")) / "OfficeAgentWorkspace"
ROOTS = {}


def approved():
    try:
        return json.loads((STATE / "folders.json").read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}


def attach(path, selected=False):
    with windows_fs.connect(path) as root:
        private = STATE.resolve()
        if private == root.path or private in root.path.parents or root.path in private.parents:
            raise PermissionError("Chọn thư mục khác với kho riêng của chương trình.")
        folders = approved()
        if selected:
            folders[root.id] = str(root.path)
            STATE.mkdir(parents=True, exist_ok=True)
            pending = STATE / "folders.tmp"
            pending.write_text(json.dumps(folders), encoding="utf-8")
            pending.replace(STATE / "folders.json")
        elif folders.get(root.id) != str(root.path):
            raise PermissionError("Chọn lại thư mục trên Windows.")
        token = secrets.token_urlsafe(24)
        ROOTS[token] = (str(root.path), root.id)
        return dict(path=str(root.path), id=root.id, ancestors=root.ancestors, token=token)


def dispatch(conn, operation, args):
    if operation == "pick":
        path = windows_fs.pick()
        return attach(path, selected=True) if path else None
    if operation == "connect":
        return attach(args[0])
    if operation == "connect_id":
        return attach(approved()[args[0]])
    token, *values = args
    if operation == "close":
        ROOTS.pop(token, None)
        return
    path, identity = ROOTS[token]

    def callback(event):
        def call(*parameters):
            bridge.send(conn, [event, parameters])
            if not conn.poll(60) or bridge.receive(conn) is not True:
                raise PermissionError("Workspace operation interrupted")
        return call

    with windows_fs.connect(path) as root:
        if root.id != identity:
            raise PermissionError("Thư mục đã thay đổi.")
        authorize = callback("authorize")
        if operation == "rename_file":
            relative, name = values
            if len(windows_fs.parts(name)) != 1:
                raise ValueError("Invalid filename")
            return root.rename_file(relative, name)
        if operation == "entries":
            return list(root.entries(*values, authorize=authorize))
        if operation == "identify":
            relative, directory, missing_ok = values
            return root.identify(relative, directory, authorize, missing_ok=missing_ok)
        if operation == "replace":
            return root.replace(*values, authorize=authorize, before_write=callback("before_write"))
        if operation in {"read", "create", "delete"}:
            return getattr(root, operation)(*values, authorize=authorize)
        raise ValueError("Unknown workspace operation")


def serve():
    key = os.environ["WORKSPACE_BRIDGE_KEY"].encode()
    if os.name != "nt" or len(key) < 32:
        raise SystemExit("Requires Windows and a pairing key of at least 32 characters")
    with Listener(("127.0.0.1", bridge.PORT), authkey=key) as listener:
        while True:
            try:
                with listener.accept() as conn:
                    try:
                        operation, args = bridge.receive(conn)
                        result = dispatch(conn, operation, args)
                        bridge.send(conn, ["result", result])
                    except (OSError, KeyError, ValueError, EOFError) as error:
                        bridge.send(conn, ["error", [type(error).__name__, str(error)]])
            except (AuthenticationError, EOFError, OSError):
                continue


if __name__ == "__main__":
    serve()

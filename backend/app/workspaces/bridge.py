"""Authenticated, JSON-only transport to the Windows workspace companion."""
import base64
import json
import os
from multiprocessing import AuthenticationError
from multiprocessing.connection import Client
from pathlib import PureWindowsPath

PORT = int(os.environ.get("WORKSPACE_BRIDGE_PORT") or "18642")
ERRORS = {cls.__name__: cls for cls in (OSError, FileExistsError, FileNotFoundError, PermissionError)}


def encode(value):
    if isinstance(value, bytes):
        return {"bytes": base64.b64encode(value).decode("ascii")}
    raise TypeError(type(value).__name__)


def send(conn, message):
    conn.send_bytes(json.dumps(message, default=encode).encode())


def receive(conn):
    def decode(value):
        if set(value) == {"bytes"}:
            return base64.b64decode(value["bytes"], validate=True)
        return value
    return json.loads(conn.recv_bytes(48 * 1024 * 1024), object_hook=decode)


def request(operation, args=(), authorize=None, before_write=None):
    key = os.environ["WORKSPACE_BRIDGE_KEY"].encode()
    try:
        connection = Client(("host.docker.internal", PORT), authkey=key)
    except (OSError, EOFError, AuthenticationError) as error:
        raise ConnectionError("Không kết nối được chương trình workspace. Hãy chạy Start-Workspace.ps1 trên Windows.") from error
    with connection as conn:
        send(conn, [operation, args])
        while True:
            event, payload = receive(conn)
            if event == "result":
                return payload
            if event == "error":
                kind, message = payload
                raise ERRORS.get(kind, OSError)(message)
            callback = {"authorize": authorize, "before_write": before_write}[event]
            if callback:
                try:
                    callback(*payload)
                except Exception:
                    # Wait for the host to release its NTFS handle before returning the denial.
                    send(conn, False)
                    receive(conn)
                    raise
            send(conn, True)


def enabled():
    return bool(os.environ.get("WORKSPACE_BRIDGE_KEY")) and os.name != "nt"


class RemoteRoot:
    def __init__(self, descriptor):
        self.path = PureWindowsPath(descriptor["path"])
        self.id = descriptor["id"]
        self.ancestors = descriptor["ancestors"]
        self.token = descriptor["token"]

    def close(self):
        request("close", [self.token])

    def entries(self, directory, authorize=None):
        return request("entries", [self.token, directory], authorize)

    def identify(self, relative, directory=False, authorize=None, *, missing_ok=False):
        return request("identify", [self.token, relative, directory, missing_ok], authorize)

    def read(self, relative, authorize=None):
        return request("read", [self.token, relative], authorize)

    def create(self, relative, data, authorize=None):
        return request("create", [self.token, relative, data], authorize)

    def replace(self, relative, data, revision, authorize=None, before_write=None):
        return request("replace", [self.token, relative, data, revision], authorize, before_write)

    def rename_file(self, relative, name):
        return request("rename_file", [self.token, relative, name])

    def delete(self, relative, expected, authorize=None):
        return request("delete", [self.token, relative, expected], authorize)

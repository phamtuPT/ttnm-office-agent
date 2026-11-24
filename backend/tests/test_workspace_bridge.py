import os
from multiprocessing import Pipe
from threading import Thread

import pytest

from app.workspaces import bridge, companion


@pytest.mark.skipif(os.name != "nt", reason="requires a native NTFS workspace")
def test_remote_permission_checks_and_backups_use_the_open_file(tmp_path, monkeypatch):
    folder = tmp_path / "Documents"
    folder.mkdir()
    monkeypatch.setattr(companion, "STATE", tmp_path / "companion")
    monkeypatch.setenv("WORKSPACE_BRIDGE_KEY", "test")
    monkeypatch.setattr(companion.windows_fs, "pick", lambda: str(folder))

    def connect(*args, **kwargs):
        client, server = Pipe()

        def handle():
            with server:
                operation, args = bridge.receive(server)
                try:
                    result = companion.dispatch(server, operation, args)
                    bridge.send(server, ["result", result])
                except PermissionError as error:
                    bridge.send(server, ["error", ["PermissionError", str(error)]])
                except (EOFError, BrokenPipeError):
                    pass

        Thread(target=handle, daemon=True).start()
        return client

    monkeypatch.setattr(bridge, "Client", connect)
    root = bridge.RemoteRoot(bridge.request("pick"))
    root.create("budget.xlsx", b"first")
    data, revision = root.read("budget.xlsx")
    assert data == b"first"

    def deny(*args):
        raise PermissionError("denied")

    with pytest.raises(PermissionError, match="denied"):
        root.replace("budget.xlsx", b"forbidden", revision, deny)
    assert (folder / "budget.xlsx").read_bytes() == b"first"
    backups = []
    root.replace("budget.xlsx", b"updated", revision, before_write=lambda *args: backups.append(args))
    assert backups == [(root.identify("budget.xlsx")[0], b"first")]
    root.close()
    reopened = bridge.RemoteRoot(bridge.request("connect", [str(folder)]))
    assert reopened.read("budget.xlsx")[0] == b"updated"
    reopened.close()

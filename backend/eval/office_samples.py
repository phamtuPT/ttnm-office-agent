"""Export existing Office evaluation fixtures and expected task checks for review."""
import argparse
import hashlib
import json
import tempfile
from pathlib import Path
from zipfile import ZipFile

from .run_eval import HERE, make_inputs


def export_samples(output: Path) -> dict:
    output = output.resolve()
    if output.exists():
        raise FileExistsError(f"Output already exists: {output}")
    output.parent.mkdir(parents=True, exist_ok=True)
    cases = json.loads((HERE / "cases.json").read_text(encoding="utf-8"))
    inputs = []
    with tempfile.TemporaryDirectory(prefix="office-samples-", dir=output.parent) as folder:
        staging = Path(folder)
        for fixture_id, create in make_inputs().items():
            name, data = create()
            path = staging / name
            path.write_bytes(data)
            with ZipFile(path) as package:
                corrupt = package.testzip()
                if corrupt:
                    raise ValueError(f"Corrupt Office part: {name}/{corrupt}")
            inputs.append({
                "id": fixture_id, "file": name, "bytes": len(data),
                "sha256": hashlib.sha256(data).hexdigest(),
            })
        manifest = {"inputs": inputs, "cases": cases}
        (staging / "manifest.json").write_text(
            json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8",
        )
        # Publish only after every fixture and its manifest has been generated.
        staging.rename(output)
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=HERE / "results" / "office-samples")
    args = parser.parse_args()
    try:
        manifest = export_samples(args.output)
    except FileExistsError as error:
        parser.error(str(error))
    print(f"Exported {len(manifest['inputs'])} Office fixtures and {len(manifest['cases'])} task specifications.")


if __name__ == "__main__":
    main()

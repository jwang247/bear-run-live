"""Build offline, deterministic Windows AMD64 archives from a known-good installation.

Use CPython 3.12 x64 with NumPy 2.2.5 and SciPy 1.15.2 installed:
    python -I -B tools/package-runtime.py --source <original outputs directory>
This does not package the game, machine settings, logs or the original site-packages.
"""
import argparse
import base64
import csv
import ctypes
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import sys
from tempfile import TemporaryDirectory
import zipfile

VENDOR = Path(__file__).resolve().parents[1] / "vendor"
VOICE = "互动直播V8/voice-runtime"
MODEL = f"{VOICE}/kokoro-int8-multi-lang-v1_1"
PACKAGES = f"{VOICE}/packages"
PYTHON = "runtime/python"
BLOCK = 36 * 1024 * 1024
SKIP = {"tests", "test", "__pycache__", "site-packages", "idlelib", "tkinter",
        "ensurepip", "turtledemo", "venv", "wininst", "distutils"}
PART = re.compile(r"(?:python|voice|model|ffmpeg|node)\.[0-9]{3}\.part\Z")


def wheel_files(folder, distribution, roots):
    """Select only hashed files installed by the named wheels; reject mismatches."""
    info = distribution + ".dist-info"
    with (folder / info / "RECORD").open(encoding="utf-8", newline="") as record:
        for name, checksum, size in csv.reader(record):
            p = PurePosixPath(name)
            if (len(p.parts) < 2 or p.parts[0] not in {*roots, info}
                    or (name != "numpy/_core/tests/_natype.py"  # numpy.testing imports this at runtime
                        and any(s in SKIP or s in (".", "..") for s in p.parts))
                    or "\\" in name or ":" in name):
                continue
            if p.suffix.lower() not in {".py", ".pyd", ".dll", ".npz"} and not (
                    p.name.upper().startswith(("LICENSE", "COPYING", "NOTICE"))
                    or p.name in ("METADATA", "WHEEL")):
                continue
            path = folder.joinpath(*p.parts)
            if not path.resolve().is_relative_to(folder.resolve()) or not checksum.startswith("sha256="):
                raise ValueError(f"Unexpected wheel record: {name}")
            data = path.read_bytes()
            digest = base64.urlsafe_b64encode(hashlib.sha256(data).digest()).decode().rstrip("=")
            if "sha256=" + digest != checksum or len(data) != int(size):
                raise ValueError(f"Wheel integrity check failed: {name}")
            yield name, data


def python_files(prefix, site):
    for name in ("python.exe", "python312.dll", "python3.dll", "vcruntime140.dll",
                 "vcruntime140_1.dll", "LICENSE.txt"):
        yield f"{PYTHON}/{name}", prefix / name
    # Use the redistributable shipped in the verified NumPy wheel, not System32.
    runtime = [data for name, data in wheel_files(site, "numpy-2.2.5", {"numpy.libs"})
               if name.startswith("numpy.libs/msvcp140-") and name.endswith(".dll")]
    if len(runtime) != 1:
        raise ValueError("Missing or ambiguous Microsoft C++ runtime")
    yield f"{PYTHON}/msvcp140.dll", runtime[0]
    yield f"{PYTHON}/python312._pth", b".\r\nLib\r\nDLLs\r\n"
    for p in sorted((prefix / "DLLs").iterdir()):
        if ((p.suffix == ".pyd" and p.stem in sys.stdlib_module_names and p.stem != "_tkinter")
                or p.name in {"libcrypto-3.dll", "libffi-8.dll", "libssl-3.dll",
                              "sqlite3.dll", "zlib1.dll"}):
            yield f"{PYTHON}/DLLs/{p.name}", p
    for top in sorted((prefix / "Lib").iterdir()):
        if top.stem not in sys.stdlib_module_names or top.stem in SKIP:
            continue
        for p in sorted(top.rglob("*.py")) if top.is_dir() else (top,):
            rel = p.relative_to(prefix).as_posix()
            if p.suffix == ".py" and not SKIP.intersection(PurePosixPath(rel).parts):
                if not p.resolve().is_relative_to(prefix.resolve()):
                    raise ValueError(f"Rejected external stdlib link: {rel}")
                yield f"{PYTHON}/{rel}", p


def voice_files(source, site):
    for folder, dist, roots in (
            (source / PACKAGES, "sherpa_onnx-2.0.4", {"sherpa_onnx"}),
            (source / PACKAGES, "sherpa_onnx_core-2.0.4", {"sherpa_onnx"}),
            (site, "numpy-2.2.5", {"numpy", "numpy.libs"}),
            (site, "scipy-1.15.2", {"scipy", "scipy.libs"})):
        for name, data in wheel_files(folder, dist, roots):
            yield f"{PACKAGES}/{name}", data


def build(folder, name, entries):
    print("Packing", name, flush=True)
    archive = folder / (name + ".zip")
    files, parts, seen = [], [], set()
    profile = os.environ["USERPROFILE"]
    guards = [p.encode(enc) for p in (profile, profile.replace("\\", "/"))
              for enc in ("utf-8", "utf-16le")]
    with zipfile.ZipFile(archive, "w") as z:
        for path, src in entries:
            if path.casefold() in seen:
                raise ValueError(f"Duplicate file {path}")
            seen.add(path.casefold())
            data = src if isinstance(src, bytes) else src.read_bytes()
            if any(marker in data for marker in guards):
                raise ValueError(f"Local profile path found in: {path}")
            files.append(dict(path=path, size=len(data), sha256=hashlib.sha256(data).hexdigest()))
            z.writestr(zipfile.ZipInfo(path), data, compress_type=zipfile.ZIP_DEFLATED,
                       compresslevel=3)
    if not files:
        raise ValueError(f"Empty component {name}")
    with archive.open("rb") as f:
        while block := f.read(BLOCK):
            part = f"{name}.{len(parts) + 1:03}.part"
            (folder / part).write_bytes(block)
            parts.append(dict(file=part, size=len(block), sha256=hashlib.sha256(block).hexdigest()))
    print(f"{name}: {len(files)} files, {archive.stat().st_size / 1048576:.2f} MiB", flush=True)
    return dict(name=name, parts=parts, files=files)


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("--source", required=True, type=Path)
    source = args.parse_args().source.resolve(strict=True)
    if (sys.platform != "win32" or sys.version_info[:2] != (3, 12)
            or sys.maxsize < 2**32 or "AMD64" not in sys.version):
        raise SystemExit("Use Windows x64 CPython 3.12")
    kernel = ctypes.windll.kernel32
    kernel.SetPriorityClass(kernel.GetCurrentProcess(), 0x4000)
    prefix = Path(sys.base_prefix)
    site = prefix / "Lib/site-packages"
    node = "yierbubu-live/runtime/win-x64/node.exe"
    ffmpeg = "试播工具/relay-ffmpeg.exe"
    model_files = ("LICENSE", "README.md", "lexicon-zh.txt", "model.int8.onnx", "tokens.txt", "voices.bin")
    VENDOR.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=VENDOR, prefix=".packing-") as tmp:
        folder = Path(tmp)
        components = [
            build(folder, "python", python_files(prefix, site)),
            build(folder, "voice", voice_files(source, site)),
            build(folder, "model", ((f"{MODEL}/{f}", source / MODEL / f) for f in model_files)),
            build(folder, "node", [(node, source / node)]),
            build(folder, "ffmpeg", [(ffmpeg, source / ffmpeg)]),
        ]
        manifest = dict(format=1, platform="win-x64", components=components)
        (folder / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=1)
                                              + "\n", encoding="utf-8", newline="\n")
        names = {p["file"] for c in components for p in c["parts"]}
        for name in sorted(names) + ["manifest.json"]:
            os.replace(folder / name, VENDOR / name)
        for old in VENDOR.glob("*.part"):
            if PART.fullmatch(old.name) and old.name not in names:
                old.unlink()
        print(f"Built {len(names)} parts, all smaller than 40 MiB.")


if __name__ == "__main__":
    main()

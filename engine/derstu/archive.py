"""Derstu v1. Only extract regular files into a newly created project."""
import os
from pathlib import Path
import shutil
import sys
from zipfile import ZipFile, ZIP_DEFLATED

ROOT_FILES = set("""timeline.json settings.json package.json package-lock.json tsconfig.json LICENSE-kit brief.txt job.json
story.json plan.json shots.json camera.manifest.json sound.json voice.json
performance.json storyboard.json""".split())
FOLDERS = ("src", "public", "audio", "assets", "editor", "captions")
LIMIT = 512 * 1024 * 1024


def allowed(name):
    parts = name.split("/")
    if any(not p or p.startswith(".") or ":" in p or "\\" in p or
           p.lower() == "node_modules" or p.endswith((" ", ".")) for p in parts):
        return False
    return name in ROOT_FILES or (len(parts) > 1 and parts[0] in FOLDERS)


def check(entries):
    seen = set()
    total = 0
    for name, size in entries:
        key = name.casefold()
        total += size
        if key in seen or len(seen) >= 10000 or total > LIMIT:
            raise ValueError("Duplicate path or project exceeds 512 MiB / 10000 files")
        seen.add(key)
        if name != "derstu.json" and not allowed(name):
            raise ValueError("Invalid project path: " + name)
    if "derstu.json" not in seen:
        raise ValueError("Missing derstu.json")


def pack(root, archive, manifest, overrides=None):
    files = [(manifest, "derstu.json")]
    for p in sorted(root.iterdir()):
        if p.name in ROOT_FILES:
            files.append((p, p.name))
        if p.name in FOLDERS:
            if p.is_symlink():
                raise ValueError(str(p))
            for folder, dirs, names in os.walk(p):
                dirs[:] = [d for d in dirs if not d.startswith(".") and d != "node_modules"]
                for d in dirs:
                    if (Path(folder) / d).is_symlink():
                        raise ValueError(d)
                for name in sorted(names):
                    if not name.startswith("."):
                        f = Path(folder) / name
                        rel = f.relative_to(root).as_posix()
                        files.append((overrides if overrides and rel == "editor/overrides.json" else f, rel))
    for p, _ in files:
        if p.is_symlink() or not p.is_file():
            raise ValueError(str(p))
    check((name, p.stat().st_size) for p, name in files)
    with ZipFile(archive, "x", ZIP_DEFLATED, compresslevel=4) as z:
        for p, name in files:
            z.write(p, name)


def unpack(root, archive):
    root.mkdir()
    with ZipFile(archive) as z:
        entries = [i for i in z.infolist() if not i.is_dir()]
        check((i.filename, i.file_size) for i in entries)
        for i in entries:
            p = root / i.filename
            p.parent.mkdir(parents=True, exist_ok=True)
            with z.open(i) as src, p.open("xb") as dst:
                shutil.copyfileobj(src, dst)


if __name__ == "__main__":
    op, folder, file, *args = sys.argv[1:]
    if op == "pack":
        pack(Path(folder), file, *map(Path,args))
    else:
        unpack(Path(folder), file)

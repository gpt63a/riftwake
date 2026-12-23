from pathlib import Path
import shutil
import zipfile

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DOCS = ROOT / "docs"
OUTPUT = ROOT.parent.parent / "output" / "Riftwake"

for required in (DIST / "Riftwake.html", DIST / "index.html", ROOT / "README.md"):
    if not required.is_file():
        raise SystemExit(f"Required build input is missing: {required.relative_to(ROOT)}")

DOCS.mkdir(exist_ok=True)
OUTPUT.mkdir(parents=True, exist_ok=True)
shutil.copy2(DIST / "index.html", DOCS / "index.html")
shutil.copy2(DIST / "Riftwake.html", DOCS / "Riftwake.html")

source_zip = OUTPUT / "Riftwake-source.zip"
with zipfile.ZipFile(source_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    fixed = ["README.md", "package.json", "index.html", "LICENSE", ".gitignore", ".gitattributes"]
    for rel in fixed:
        path = ROOT / rel
        if path.is_file():
            archive.write(path, rel)
    for folder in ("src", "assets", "vendor", "tools", "tests"):
        base = ROOT / folder
        for path in sorted(base.rglob("*")):
            if not path.is_file() or any(part in {"bin", "obj", "__pycache__", "node_modules"} for part in path.parts):
                continue
            if path.suffix.lower() not in {".js", ".mjs", ".css", ".webp", ".txt", ".py", ".cs", ".csproj"}:
                continue
            archive.write(path, path.relative_to(ROOT).as_posix())

offline_zip = OUTPUT / "Riftwake-offline.zip"
readme = "逆潮 · RIFTWAKE 离线版\n\n解压后，用支持 WebGL 2 的现代浏览器打开 Riftwake.html 即可游玩。游戏运行不需要网络。\n\n按 WASD / 方向键或移动鼠标驾驶；空格闪避，E 释放已充满的脉冲。移动端拖动屏幕并使用翻滚、脉冲按钮。\n"
with zipfile.ZipFile(offline_zip, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
    archive.write(DIST / "Riftwake.html", "Riftwake.html")
    archive.writestr("README.txt", readme)

for path in (source_zip, offline_zip):
    shutil.copy2(path, DOCS / path.name)

print(f"Website files: {DOCS}")
print(f"Source archive: {source_zip} ({source_zip.stat().st_size:,} bytes)")
print(f"Offline archive: {offline_zip} ({offline_zip.stat().st_size:,} bytes)")

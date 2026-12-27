"""Reproducible Chrome extension ZIP packager for NameWeft.

Packages regular files under dist/ in sorted path order with fixed DOS timestamps
(1980-01-01 00:00:00) and POSIX 0644 modes so identical builds produce byte-identical ZIPs.
"""
import hashlib
import json
import pathlib
import sys
import zipfile

ROOT = pathlib.Path.cwd()
DIST = ROOT / 'dist'
FIXED_TIME = (1980, 1, 1, 0, 0, 0)


def collect_dist_files(dist_dir: pathlib.Path) -> list[pathlib.Path]:
    result: list[pathlib.Path] = []
    for item in sorted(dist_dir.rglob('*')):
        if not item.is_file() or item.is_symlink():
            continue
        rel = item.relative_to(dist_dir)
        if any(part.startswith('.') for part in rel.parts) or item.suffix == '.map':
            continue
        result.append(item)
    return result


def main() -> int:
    pkg = json.loads((ROOT / 'package.json').read_text(encoding='utf-8'))
    manifest = json.loads((DIST / 'manifest.json').read_text(encoding='utf-8'))
    if manifest.get('version') != pkg.get('version'):
        print('Error: dist/manifest.json version does not match package.json', file=sys.stderr)
        return 2

    files = collect_dist_files(DIST)
    out_dir = ROOT / 'release'
    out_dir.mkdir(exist_ok=True)
    archive = out_dir / f"{pkg['name']}-{pkg['version']}.zip"

    with zipfile.ZipFile(archive, 'w') as zf:
        for file_path in files:
            arcname = file_path.relative_to(DIST).as_posix()
            info = zipfile.ZipInfo(arcname, FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o100644 << 16
            info.create_system = 3
            zf.writestr(info, file_path.read_bytes(), compresslevel=9)

    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    print(
        json.dumps(
            {
                'zip': archive.relative_to(ROOT).as_posix(),
                'sha256': digest,
                'files': len(files),
                'bytes': archive.stat().st_size,
            }
        )
    )
    return 0


if __name__ == '__main__':
    raise SystemExit(main())

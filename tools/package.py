from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import json
import shutil

root = Path(__file__).resolve().parents[1]
manifest = json.loads((root / 'manifest.json').read_text())
label = manifest.get('version_name') or manifest['version']
out = root / 'dist' / ('Yius-tab-' + label + '.zip')
out.parent.mkdir(exist_ok=True)
stage = out.parent / 'extension'
if stage.exists():
    shutil.rmtree(stage)
stage.mkdir()
files = [root / name for name in ['manifest.json', 'background.js', 'theme-observer.html', 'theme-observer.js', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md', 'PRIVACY.md'] if (root / name).is_file()]
for folder in ['core', 'ui', 'sync', 'newtab', 'options', 'icon', '_locales', 'docs']:
    directory = root / folder
    if directory.is_dir():
        files.extend(p for p in directory.rglob('*') if p.is_file() and not p.name.startswith('.'))
for path in sorted(files):
    target = stage / path.relative_to(root)
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(path, target)
with ZipFile(out, 'w', ZIP_DEFLATED) as archive:
    for path in sorted(stage.rglob('*')):
        if path.is_file():
            archive.write(path, path.relative_to(stage))
with ZipFile(out) as archive:
    assert archive.testzip() is None
assert (stage / 'manifest.json').is_file()
print(out)
print(stage)

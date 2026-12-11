from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess

root = Path.cwd()
name = os.environ.get('NIPRAS_SNAPSHOT', 'baseline')
if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_-]{0,49}', name):
    raise SystemExit('Use a simple snapshot name.')
area = root / 'tests/load/.local'
out = area / name
out.mkdir(parents=True)
def git(*args):
    return subprocess.check_output(['git', *args], cwd=root)

scopes = ('backend', 'src', 'public', 'shared', 'scripts', 'tests/browser',
          'package.json', 'package-lock.json', 'index.html', 'vite.config.js',
          'vite.config.mjs', 'tsconfig.json', 'jsconfig.json')
paths = git('ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', *scopes).decode().split('\0')
files = {}
for name_from_git in sorted(set(paths)):
    source = root / name_from_git
    if not name_from_git or not source.is_file() or source.name.startswith('.env'):
        continue
    target = out / name_from_git
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(source, target)
    files[name_from_git] = hashlib.sha256(target.read_bytes()).hexdigest()
for dependency_dir in ('node_modules', 'backend/node_modules'):
    subprocess.run(['cmd', '/c', 'mklink', '/J', str(out / dependency_dir),
                    str(root / dependency_dir)], check=True)
manifest = dict(head=git('rev-parse', 'HEAD').decode().strip(),
                captured_at=datetime.now(timezone.utc).isoformat(), files=files)
(area / f'{name}-manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf8')

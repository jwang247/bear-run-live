"""Restore only the shared Kokoro model. Keep macOS binaries out of Git."""
from pathlib import Path
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
import zipfile

root = Path(__file__).resolve().parents[1]
cache = root / '.mac-runtime'
cache.mkdir(exist_ok=True)
vendor = root / 'vendor'
model = Path('互动直播V8/voice-runtime/kokoro-int8-multi-lang-v1_1')
packages = cache / 'packages'
requirements = root / 'tools/mac-requirements.txt'


def valid(path, entry):
    if not path.is_file() or path.stat().st_size != entry['size']:
        return False
    h = hashlib.sha256()
    with path.open('rb') as stream:
        for data in iter(lambda: stream.read(1024 * 1024), b''):
            h.update(data)
    return h.hexdigest() == entry['sha256']


def restore_model(temp, verify):
    manifest = json.loads((vendor / 'manifest.json').read_text(encoding='utf-8'))
    group = next(x for x in manifest['components'] if x['name'] == 'model')
    targets = {Path(f['path']): f for f in group['files']}
    if len(targets) < 4 or any(p.parent != model for p in targets):
        raise ValueError('语音模型的目标目录异常')
    ready = all(valid(root / p, f) for p, f in targets.items())
    if ready and not verify:
        return
    parts = []
    for item in group['parts']:
        path = vendor / item['file']
        if path.parent != vendor or not valid(path, item):
            raise ValueError('模型分卷损坏，请核对 Git 版本和 ' + path.name)
        parts.append(path)
    if ready:
        return
    archive = temp / 'model.zip'
    with archive.open('wb') as out:
        for part in parts:
            with part.open('rb') as src:
                shutil.copyfileobj(src, out)
    with zipfile.ZipFile(archive) as z:
        for path, info in targets.items():
            entry = z.getinfo(path.as_posix())
            if entry.file_size != info['size']:
                raise ValueError('模型文件大小不符')
            target = temp / path.name
            with z.open(entry) as src, target.open('wb') as dst:
                shutil.copyfileobj(src, dst)
            if not valid(target, info):
                raise ValueError('模型校验失败 ' + path.name)
    (root / model).mkdir(parents=True, exist_ok=True)
    for path in targets:
        (temp / path.name).replace(root / path)


def install(temp):
    key = hashlib.sha256(requirements.read_bytes() + sys.version.encode()).hexdigest()
    stamp = packages / '.version'
    present = all((packages / name / '__init__.py').is_file()
                  for name in ('numpy', 'scipy', 'sherpa_onnx', 'imageio_ffmpeg'))
    if not (present and stamp.is_file() and stamp.read_text() == key
            and list(packages.glob('imageio_ffmpeg/binaries/ffmpeg-*'))):
        print('正在安装项目专用的 Mac 编码器和语音依赖，不修改系统 Python。', flush=True)
        new = temp / 'packages'
        subprocess.run([sys.executable, '-m', 'pip', 'install', '--disable-pip-version-check',
                        '--target', str(new), '--only-binary=:all:', '--no-deps', '--no-compile',
                        '--require-hashes', '-r', str(requirements)], check=True)
        (new / '.version').write_text(key)
        if packages.exists():
            packages.replace(temp / 'previous')
        new.replace(packages)
    ffmpeg, = (packages / 'imageio_ffmpeg/binaries').glob('ffmpeg-*')
    if not os.access(ffmpeg, os.X_OK):
        raise RuntimeError('本机 FFmpeg 无法执行，请检查 .mac-runtime 的安装情况')
    for name, target in (('ffmpeg', ffmpeg.relative_to(cache)), ('python3', Path(sys.executable))):
        path = cache / name
        if path.is_symlink() and path.readlink() == target:
            continue
        link = temp / name
        link.symlink_to(target)
        link.replace(path)


if __name__ == '__main__':
    if sys.platform != 'darwin' or platform.machine() != 'arm64' or not (10 <= sys.version_info.minor <= 13 and sys.version_info.major == 3):
        sys.exit('需要 Apple 芯片 Mac 和原生 Python 3.10 至 3.13')
    with tempfile.TemporaryDirectory(dir=cache) as folder:
        verify = '--check' in sys.argv
        restore_model(Path(folder), verify)
        install(Path(folder))

"""Verify a local public model, or fetch only files listed in model.json."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import tempfile
from engine import MODEL

def matched(path, digest):
    if not path.is_file() or path.is_symlink():
        return False
    with path.open('rb') as stream:
        return hashlib.file_digest(stream,"sha256").hexdigest() == digest

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--download",choices=["huggingface","modelscope"])
    args = parser.parse_args()
    manifest = json.loads(Path(__file__).with_name("model.json").read_text())
    repo, rev = manifest["name"],manifest["revision"]
    bases = {"huggingface": f"https://huggingface.co/{repo}/resolve/{rev}/",
             "modelscope": f"https://modelscope.cn/models/{repo}/resolve/master/"}
    for filename, digest in manifest["files"].items():
        p = MODEL / filename
        if not p.resolve().is_relative_to(MODEL.resolve()):
            raise SystemExit("模型路径无效")
        if matched(p,digest):
            continue
        if not args.download:
            raise SystemExit("模型缺少文件或校验失败 "+filename)
        if p.exists():
            raise SystemExit("请先移走校验失败的模型文件 "+filename)
        p.parent.mkdir(parents=True,exist_ok=True)
        with tempfile.NamedTemporaryFile(dir=p.parent,delete_on_close=False) as tmp:
            tmp.close()
            url = bases[args.download]+filename
            subprocess.run(["curl","--proto","=https","--proto-redir","=https",
                            "-fLsS","--retry","2","-o",tmp.name,url],check=True)
            part = Path(tmp.name)
            if not matched(part,digest):
                raise SystemExit("下载校验失败 "+filename)
            # Don't overwrite a file another process may have just written.
            os.link(part,p)
    print("主持人模型校验通过")

if __name__=="__main__":
    os.umask(0o077)
    main()

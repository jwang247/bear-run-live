#!/bin/bash
set -eu
umask 077
cd "$(dirname "$0")/tools/host-voice"
python="$HOME/Library/Application Support/BearRun/host-runtime/venv/bin/python"
export PYTHONDONTWRITEBYTECODE=1
if [ ! -x "$python" ]; then
  echo "请先按 tools/host-voice/README.md 配置本机主持人环境。"
  exit 1
fi
url="http://127.0.0.1:8926/"
if curl -fsS --max-time 2 --noproxy '*' "$url" 2>/dev/null | grep -q '主持人试听室'; then
  /usr/bin/open "$url"
  exit
fi
echo "主持人试听室仅在本机运行。按 Control+C 关闭服务。"
exec "$python" -B studio.py --open

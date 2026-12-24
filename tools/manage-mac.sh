#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
fail() { echo "⚠ $*" >&2; exit 1; }
check_stopped() {
  local port
  for port in 8799 8810 8912; do
    if /usr/sbin/lsof -nP -iTCP:"$port" -sTCP:LISTEN -t >/dev/null; then
      fail "舞台或试玩端口 $port 正在使用。请先结束直播并关闭本机服务，再更新。"
    fi
  done
}
unchanged() {
  [[ $(git branch --show-current) == main && $(git rev-parse HEAD) == "$before" &&
    -z $(git status --porcelain --untracked-files=normal) ]] || fail '不是 main 或存在本机改动，已保留现场。'
}
if [[ ${1:-} == update ]]; then
  [[ -d .git || -f .git ]] || fail '请在克隆的 Git 仓库内更新。'
  check_stopped
  before=$(git rev-parse HEAD)
  unchanged
  git fetch --no-tags origin refs/heads/main:refs/remotes/origin/main ||
    fail '无法拉取。请在 GitHub Desktop 登录，在本仓库点 Fetch origin / Pull origin，然后运行检查环境。'
  target=$(git rev-parse refs/remotes/origin/main)
  git merge-base --is-ancestor "$before" "$target" || fail '本机有独立提交，请先合并。'
  check_stopped
  unchanged
  git merge --ff-only "$target"
  git log -1 --oneline
  exec /bin/bash tools/manage-mac.sh check
fi
[[ $(uname -m) == arm64 ]] || fail '请使用 Apple 芯片 Mac 的原生终端。'
nodebin=''
for n in "$(command -v node || true)" "$HOME"/.nvm/versions/node/v*/bin/node; do
  if [[ -x "$n" ]] && "$n" -p 'parseInt(process.versions.node)>=22 && process.arch==="arm64"' 2>/dev/null | grep -qx true; then
    nodebin=$n
    break
  fi
done
[[ -n $nodebin ]] || fail '需要 arm64 版 Node.js 22 或更高版本。'
py=''
for candidate in "$(command -v python3 || true)" /Library/Frameworks/Python.framework/Versions/3.1{3,2,1,0}/bin/python3 /opt/homebrew/bin/python3.1{3,2,1,0}; do
  if [[ -x "$candidate" ]] && "$candidate" -I -c 'import pip,platform,sys;sys.exit(not (platform.machine()=="arm64" and (3,10)<=sys.version_info[:2]<=(3,13)))' 2>/dev/null; then
    py=$candidate
    break
  fi
done
[[ -n $py ]] || fail '请安装带 pip 的原生 Python 3.10 至 3.13。'
case ${1:-} in
  check) "$py" -I tools/mac-runtime.py --check ;;
  preview|live|window) "$py" -I tools/mac-runtime.py ;;
  *) fail '请使用 check、preview、live、window 或 update。' ;;
esac
if [[ $1 != preview ]]; then
  helper=.mac-runtime/StudioPanel
  if [[ ! -x "$helper" || tools/StudioPanel.swift -nt "$helper" ]]; then
    xcrun swiftc -O tools/StudioPanel.swift -o "$helper.new" || fail '编译读取器失败，请核对 Xcode 命令行工具。'
    mv "$helper.new" "$helper"
  fi
  "$helper" --self-test
  thanks=.mac-runtime/StudioThanks
  if [[ ! -x "$thanks" || tools/StudioThanks.swift -nt "$thanks" ]]; then
    xcrun swiftc -O tools/StudioThanks.swift -o "$thanks.new" || fail '编译公屏致谢工具失败，请核对 Xcode 命令行工具。'
    mv "$thanks.new" "$thanks"
  fi
  "$thanks" --self-test
fi
case $1 in
  check)
    /bin/bash tools/build-window.sh
    "$nodebin" 跑操团V12/start.mjs --preview --check
    "$nodebin" tools/smoke-test.mjs
    "$nodebin" --test --test-concurrency=2 --test-reporter=dot 跑操团V12/*.test.mjs tools/mac.test.mjs
    echo 'Mac 环境自检通过。未读取直播伴侣，未开播。' ;;
  preview) exec "$nodebin" 跑操团V12/start.mjs --preview --open ;;
  window) /bin/bash tools/build-window.sh; exec "$nodebin" tools/mac-window.mjs ;;
  live) exec "$nodebin" 跑操团V12/start.mjs --phone --open ;;
esac

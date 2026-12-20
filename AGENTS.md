# 三机维护约定

- 主版本为本仓库的 main。优先在这里开发并测试。不要往旧交接包或当前正在直播的目录直接覆盖文件。
- 接手先看 README、git status -sb、git remote -v 和 git log -1 --oneline。远程为 https://github.com/jwang247/bear-run-live.git。若有本地改动、分叉或正在直播，保留现场并说明情况。
- Windows 首次安装和每次发布前从仓库根目录执行 `powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\tools\manage.ps1 -Action Check`。运行库按 manifest 在本地恢复。脚本只对这一进程设置 PowerShell 执行策略。日常同步用同一命令的 `-Action Update`，仅允许快进。
- Apple 芯片 Mac 在根目录运行 `/bin/bash tools/manage-mac.sh check`，对应试玩、Mac 直播伴侣窗口、Chrome 主持台和更新分别是 `preview`、`window`、`live`、`update`。将两端共用的改动放在同一份游戏源码。Mac 只还原共用模型，原生依赖和 Swift 编译产物均留在 `.mac-runtime/`。明确区分离线验证与已授权的直播伴侣实测。
- Windows 本机试玩用 `-Action Preview`，真实主持台用 `-Action Live`。别把试玩页当视频源。公开开播、停播或切换当前在线场次按用户当前指示执行。校验无需触碰直播伴侣。
- 按文件暂存并检查 git diff --cached 和文件大小。不得提交密钥、个人设置、观众消息、礼物日志、直播录像、临时截图、Git 凭据或解压的运行库。不要输出或请求用户粘贴密钥。
- 游戏入口在 跑操团V12/start.mjs，手机画面与各玩法在 跑操团V12/gameplay。保持平级资源目录结构。不要随意重建 vendor。仅在主动更新运行库时使用 tools/package-runtime.py，并连同清单和相关许可一起复核。
- 发布后核对 GitHub main 提交号。其他机器要在各自停播后同步并再次检查，不要强推或丢弃本地更改。

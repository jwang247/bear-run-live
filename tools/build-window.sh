#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
app=.mac-runtime/BearStage.app/Contents
mkdir -p "$app/MacOS"
if [[ ! -x "$app/MacOS/BearStage" || tools/BearStage.swift -nt "$app/MacOS/BearStage" || tools/build-window.sh -nt "$app/Info.plist" ]]; then
  xcrun swiftc -O tools/BearStage.swift -o "$app/MacOS/BearStage.new"
  mv "$app/MacOS/BearStage.new" "$app/MacOS/BearStage"
  cat > "$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.bearrun.stage</string>
<key>CFBundleName</key><string>跑操团竖屏</string>
<key>CFBundleDisplayName</key><string>跑操团竖屏</string>
<key>CFBundleExecutable</key><string>BearStage</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>NSHighResolutionCapable</key><true/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
  /usr/bin/codesign -s - --force .mac-runtime/BearStage.app
fi

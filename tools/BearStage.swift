import AppKit
import WebKit

final class CanvasWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }
    // Keep a full 1080p capture surface even on a smaller laptop display.
    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
}

final class Player: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate {
    var stage: CanvasWindow!
    var scene: WKWebView!
    let source = URL(string: "http://127.0.0.1:8810/window.html")!
    var awake: NSObjectProtocol?
    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let item = menu.addItem(withTitle: "跑操团", action: nil, keyEquivalent: "")
        let actions = NSMenu()
        actions.addItem(withTitle: "退出跑操团竖屏", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        item.submenu = actions
        NSApp.mainMenu = menu
        let screen = NSScreen.main!
        let scale = screen.backingScaleFactor
        let width = 1080 / scale, height = 1920 / scale
        let frame = NSRect(x: screen.visibleFrame.minX + 12, y: screen.visibleFrame.maxY - height - 2,
                           width: width, height: height)
        stage = CanvasWindow(contentRect:frame, styleMask:.borderless, backing:.buffered, defer:false)
        stage.title = "跑操团竖屏"
        stage.isReleasedWhenClosed = false
        stage.hasShadow = false
        stage.isMovableByWindowBackground = true
        stage.delegate = self
        let settings = WKWebViewConfiguration()
        settings.applicationNameForUserAgent = "BearStage/1"
        settings.websiteDataStore = .nonPersistent()
        settings.mediaTypesRequiringUserActionForPlayback = []
        if #available(macOS 14.0, *) { settings.preferences.inactiveSchedulingPolicy = .none }
        scene = WKWebView(frame:NSRect(origin:.zero, size:frame.size), configuration:settings)
        scene.navigationDelegate = self
        scene.allowsBackForwardNavigationGestures = false
        scene.allowsMagnification = false
        stage.contentView = scene
        stage.setFrame(frame, display:true)
        stage.makeKeyAndOrderFront(nil)
        awake = ProcessInfo.processInfo.beginActivity(options:[.userInitiated,.idleSystemSleepDisabled], reason:"本机竖屏画面")
        scene.load(URLRequest(url:source))
        print("Mac 采集窗口 \(Int(stage.frame.width*scale)) × \(Int(stage.frame.height*scale))")
        fflush(stdout)
        let parent = getppid()
        Timer.scheduledTimer(withTimeInterval:2,repeats:true) { _ in
            if getppid() != parent { NSApp.terminate(nil) }
        }
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(action.request.url == source ? .allow : .cancel)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        scene.load(URLRequest(url:source))
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication) -> Bool { true }
}
let application = NSApplication.shared
let player = Player()
application.setActivationPolicy(.regular)
application.delegate = player
application.run()

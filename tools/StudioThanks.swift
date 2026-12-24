// One short-lived request from the local host. Never activate a window or use
// keyboard, clipboard, screenshots, OCR, or mouse input. --self-test is offline.
import AppKit
import ApplicationServices
import Foundation

typealias AX = AXUIElement
typealias JSON = [String: Any]
enum Issue: String, Error {
    case permission, window, layout, offline, busy, expired, changed, unsupported, failed
}

func now() -> Int64 { Int64(Date().timeIntervalSince1970 * 1000) }

struct Request: Decodable {
    let op: String, pid: pid_t, target: String, text: String, expiresAt: Int64

    func checkTime() throws {
        let instant = now()
        guard instant < expiresAt, expiresAt <= instant + 60000 else { throw Issue.expired }
    }
    func validate() throws {
        try checkTime()
        guard pid > 0 else { throw Issue.window }
        if op == "probe", text.isEmpty, target.isEmpty { return }
        guard op == "send", target.utf8.count <= 128,
              target.range(of: #"^[0-9]+\.[0-9]+\.[0-9]+\z"#, options: .regularExpression) != nil,
              text.range(of: #"^谢谢[\u4e00-\u9fffA-Za-z0-9]{1,10}送的[\u4e00-\u9fff]{1,10}！\z"#, options: .regularExpression) != nil
        else { throw Issue.unsupported }
    }
}

func attr(_ e: AX, _ key: String) -> CFTypeRef? {
    var value: CFTypeRef?
    return AXUIElementCopyAttributeValue(e, key as CFString, &value) == .success ? value : nil
}
func box(_ e: AX) -> CGRect? {
    var pt = CGPoint.zero, size = CGSize.zero
    guard let p = attr(e,"AXPosition"), CFGetTypeID(p) == AXValueGetTypeID(),
          let s = attr(e,"AXSize"), CFGetTypeID(s) == AXValueGetTypeID(),
          AXValueGetValue(p as! AXValue, .cgPoint, &pt),
          AXValueGetValue(s as! AXValue, .cgSize, &size),
          size.width > 0, size.height > 0 else { return nil }
    return CGRect(origin: pt, size: size)
}

struct Control {
    let role: String, labels: [String], frame: CGRect
    var element: AX? = nil   // synthetic controls in --self-test have no AX handles
    var isField: Bool { role == "AXTextField" || role == "AXTextArea" }
    func matches(_ names: Set<String>) -> Bool { !names.isDisjoint(with: labels) }
    // Mate for macOS exposes the uptime and 关播 as one button.
    var hasLiveTimer: Bool {
        role == "AXButton" && labels.contains {
            $0.range(of: #"^[0-9]{2,3}:[0-5][0-9]:[0-5][0-9]\s*关播\z"#,
                     options: .regularExpression) != nil
        }
    }
}

// Frames only validate relationships. We never click a coordinate. In particular,
// an arbitrary edit box or a button in the scene editor isn't a public comment.
struct Layout {
    let header: Control, input: Control, send: Control, live: Control

    init(_ controls: [Control], _ win: CGRect) throws {
        let buttons = controls.filter { $0.role == "AXButton" && win.contains($0.frame) }
        let stop = buttons.filter { $0.hasLiveTimer || $0.matches(["结束直播","停止直播","下播","结束本场直播"]) }
        guard stop.count == 1, !buttons.contains(where: { $0.matches(["开始直播","开播","重新开播","恢复直播","继续直播","开始中","重连中"]) })
        else { throw Issue.offline }
        let right = controls.filter { $0.frame.midX > win.midX && win.contains($0.frame) }
        let heads = right.filter { $0.role == "AXStaticText" && $0.matches(["互动消息"]) }
        guard heads.count == 1 else { throw Issue.layout }
        let under = right.filter { $0.frame.minY >= heads[0].frame.maxY }
        let fields = under.filter(\.isField)
        guard fields.count == 1 else { throw Issue.layout }
        guard !right.contains(where: { control in
            // A remote chat message may itself contain the word “私信”.
            if control.role == "AXStaticText", control.frame.maxY < fields[0].frame.minY - 44 { return false }
            return control.labels.contains {
                $0.contains("私信") || $0.contains("私聊") || $0.contains("群聊") || $0.contains("悄悄话") ||
                $0.hasPrefix("回复") || $0.hasPrefix("发送给") ||
                (control.role != "AXStaticText" && ($0.contains("@") || $0.contains("＠") || $0.contains("回复")))
            }
        }) else { throw Issue.layout }
        let submits = under.filter { $0.role == "AXButton" && $0.matches(["发送","发送评论","发送弹幕","发送公屏消息"]) }
        guard submits.count == 1 else { throw Issue.layout }
        let f = fields[0].frame, b = submits[0].frame
        let named = fields[0].matches(["输入评论","请输入评论","发送评论","评论一下","发条弹幕",
                                       "输入弹幕","请输入弹幕","发送弹幕","公屏发言"])
        // Static text can be audience content. Only trust the actual controls.
        let publicButton = submits[0].matches(["发送评论","发送弹幕","发送公屏消息"])
        // A generic 发送 button is only valid in the docked live chat. Require
        // both app-owned controls in their rows; audience text cannot qualify.
        let h = heads[0].frame
        let popOut = right.filter { $0.role == "AXButton" && $0.matches(["打开互动消息窗口"]) }
        let emoji = under.filter { ["AXPopUpButton","AXMenuButton","AXButton"].contains($0.role)
                                   && $0.matches(["打开表情面板"]) }
        let docked = stop[0].hasLiveTimer && submits[0].matches(["发送"])
            && popOut.count == 1 && popOut[0].frame.midX > h.maxX
            && abs(popOut[0].frame.midY - h.midY) <= 16
            && emoji.count == 1 && emoji[0].frame.midX >= f.maxX - 2
            && emoji[0].frame.midX < b.minX && abs(emoji[0].frame.midY - f.midY) <= 16
            && f.minY > win.midY && win.maxY - f.maxY < 110
        guard named || ((publicButton || docked) && fields[0].matches(["说点什么","说点什么吧"])),
              f.width >= 60, f.width < win.width * 0.48,
              f.minX <= heads[0].frame.maxX + 24, f.minX > heads[0].frame.minX - 120,
              b.minX >= f.maxX - 2, b.minX - f.maxX <= 48, b.minY < f.maxY, b.maxY > f.minY
        else { throw Issue.layout }
        (header, input, send, live) = (heads[0], fields[0], submits[0], stop[0])
    }
}

func scan(_ root: AX, _ request: Request) throws -> [Control] {
    var nodes = 0, controls: [Control] = []
    func visit(_ node: AX, _ depth: Int) throws {
        nodes += 1
        try request.checkTime()
        guard nodes <= 1800, depth <= 40, let role = attr(node,"AXRole") as? String else { throw Issue.layout }
        if role == "AXSheet" || role == "AXDialog" { throw Issue.busy }
        if ["AXMenu","AXImage","AXComboBox","AXSearchField","AXSecureTextField"].contains(role) { return }
        if ["AXStaticText","AXButton","AXPopUpButton","AXMenuButton","AXTextField","AXTextArea"].contains(role) {
            if (attr(node,"AXHidden") as? Bool) == true { return }
            let keys = role == "AXStaticText" ? ["AXValue"] :
                ["AXTextField","AXTextArea"].contains(role) ? ["AXPlaceholderValue","AXTitle","AXDescription"] : ["AXTitle","AXDescription"]
            let labels = keys.compactMap { attr(node,$0) as? String }.map {
                $0.trimmingCharacters(in: .whitespacesAndNewlines.union(CharacterSet(charactersIn: ".…")))
            }.filter { !$0.isEmpty }
            if let rect = box(node) { controls.append(Control(role: role, labels: labels, frame: rect, element: node)) }
            return
        }
        var children: CFTypeRef?
        switch AXUIElementCopyAttributeValue(node, "AXChildren" as CFString, &children) {
        case .success:
            guard let array = children as? [AX] else { throw Issue.layout }
            for child in array { try visit(child, depth + 1) }
        case .attributeUnsupported, .noValue: break
        default: throw Issue.layout
        }
    }
    try visit(root,0)
    return controls
}

// A visible window number survives separate probe/send helper processes. Only
// inspect window metadata, never capture the screen or inspect other app titles.
// A screen-sharing outline may have a screen-sized transparent window
// at the overlay level. Do not trust the layer alone: validate the front
// accessibility target at the point of interaction and on both sides.
func exposed(_ control: Control, in window: AX) -> Bool {
    guard let element=control.element else {return false}
    let f=control.frame
    let system = AXUIElementCreateSystemWide()
    for x in [f.minX+f.width*0.2, f.midX, f.maxX-f.width*0.2] {
        var hit: AX?
        guard AXUIElementCopyElementAtPosition(system, Float(x), Float(f.midY), &hit) == .success,
              let target=hit, let owner=attr(target,"AXWindow"), CFEqual(owner,window)
        else {return false}
        var node=target
        for _ in 0..<4 {
            if CFEqual(node,element) {break}
            guard let parent=attr(node,"AXParent"), CFGetTypeID(parent)==AXUIElementGetTypeID() else {return false}
            node=parent as! AX
        }
        guard CFEqual(node,element) else {return false}
    }
    return true
}
func windowNumber(_ pid: pid_t, _ frame: CGRect, _ controls: [Control], in window: AX) throws -> UInt32 {
    let required=controls.map(\.frame)
    var displays = [CGDirectDisplayID](repeating: 0,count: 32), count: UInt32 = 0
    guard CGGetActiveDisplayList(UInt32(displays.count),&displays,&count) == .success,
          required.allSatisfy({ area in displays.prefix(Int(count)).contains { CGDisplayBounds($0).contains(area) } }),
          let entries = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements],
                                                   kCGNullWindowID) as? [JSON] else { throw Issue.window }
    var matches: [UInt32] = []
    var overlay = false
    for row in entries {
        guard let bounds = row[kCGWindowBounds as String] as? NSDictionary,
              let rect = CGRect(dictionaryRepresentation: bounds) else { continue }
        guard (row[kCGWindowAlpha as String] as? Double ?? 1) > 0 else { continue }
        if row[kCGWindowOwnerPID as String] as? pid_t == pid,
           row[kCGWindowLayer as String] as? Int == 0,
           let number = row[kCGWindowNumber as String] as? UInt32,
           frame.insetBy(dx: -2,dy: -2).contains(rect), rect.insetBy(dx: -2,dy: -2).contains(frame) {
            matches.append(number)
        } else if matches.isEmpty, required.contains(where: { $0.intersects(rect) }) {
            guard let layer=row[kCGWindowLayer as String] as? Int, [20,1000].contains(layer),
                  displays.prefix(Int(count)).contains(where: { rect.insetBy(dx:-2,dy:-2).contains(CGDisplayBounds($0)) })
            else { throw Issue.window }
            overlay = true
        }
    }
    guard matches.count == 1, !overlay || controls.allSatisfy({exposed($0,in:window)}) else { throw Issue.window }
    return matches[0]
}

func editable(_ focused: Bool?, _ enabled: Bool?, _ value: String?, _ expected: String, owned:Bool=false) -> Bool {
    focused == owned && enabled == true && value?.utf8.elementsEqual(expected.utf8) == true
}
func verifyInput(_ field: AX, _ expected: String, owned: Bool = false) throws {
    guard editable(attr(field,"AXFocused") as? Bool,attr(field,"AXEnabled") as? Bool,
                   attr(field,"AXValue") as? String,expected,owned:owned)
    else { throw Issue.busy }
}
func canSet(_ node:AX,_ key:String) -> Bool {
    var value=DarwinBoolean(false)
    return AXUIElementIsAttributeSettable(node,key as CFString,&value) == .success && value.boolValue
}
func ownsFocus(_ panel:Panel, _ pid:pid_t) -> Bool {
    let root=AXUIElementCreateApplication(pid)
    guard let front=attr(root,"AXFocusedWindow"), CFEqual(front,panel.window),
          let focused=attr(root,"AXFocusedUIElement"), CFEqual(focused,panel.field)
    else { return false }
    return true
}

struct Panel {
    let target: String, window: AX, field: AX, button: AX
    init(_ request: Request, expected: String) throws {
        guard AXIsProcessTrusted() else { throw Issue.permission }
        let apps = NSRunningApplication.runningApplications(withBundleIdentifier: "com.bytedance.webcastmate.mac")
        guard apps.count == 1, let app = apps.first, !app.isTerminated, !app.isHidden,
              app.processIdentifier == request.pid, let launch = app.launchDate else { throw Issue.window }
        let root = AXUIElementCreateApplication(request.pid)
        AXUIElementSetMessagingTimeout(root,0.35)
        guard let windows = attr(root,"AXWindows") as? [AX],
              let main = attr(root,"AXMainWindow"), CFGetTypeID(main) == AXUIElementGetTypeID()
        else { throw Issue.window }
        let eligible = windows.filter {
            (attr($0,"AXTitle") as? String ?? "").contains("直播伴侣") &&
                (attr($0,"AXMinimized") as? Bool) == false
        }
        guard eligible.count == 1, let win = eligible.first, CFEqual(main, win),
              let rect = box(win), rect.width > 600, rect.height > 340,
              (attr(win,"AXModal") as? Bool) != true else { throw Issue.window }
        let layout = try Layout(scan(win,request),rect)
        guard let input = layout.input.element, let send = layout.send.element, let stop = layout.live.element,
              (attr(stop,"AXEnabled") as? Bool) == true else { throw Issue.offline }
        for control in [input, send, stop] {
            var pid: pid_t = 0
            guard AXUIElementGetPid(control,&pid) == .success, pid == request.pid,
                  let owner = attr(control,"AXWindow"), CFEqual(owner,win) else { throw Issue.changed }
        }
        var actions: CFArray?
        guard (attr(input,"AXSubrole") as? String).map({ !["AXSecureTextField","AXSearchField"].contains($0) }) ?? true,
              canSet(input,"AXSelectedText"), canSet(input,"AXFocused"),
              AXUIElementCopyActionNames(send,&actions) == .success,
              (actions as? [String])?.contains("AXPress") == true else { throw Issue.unsupported }
        let number = try windowNumber(request.pid, rect, [layout.header,layout.input,layout.send], in:win)
        target = "\(request.pid).\(Int64(launch.timeIntervalSince1970 * 1000)).\(number)"
        if request.op == "send", target != request.target { throw Issue.changed }
        if !expected.isEmpty, (attr(send,"AXEnabled") as? Bool) != true { throw Issue.unsupported }
        try verifyInput(input,expected,owned:!expected.isEmpty)
        try request.checkTime()
        (window, field, button) = (win,input,send)
    }
}

func run(_ request: Request) throws -> JSON {
    try request.validate()
    let initial = try Panel(request,expected: "")
    if request.op == "probe" { return ["ok":true,"target":initial.target] }
    // Setting AXValue changes the rendered text without notifying the editor.
    // Insert via its selection instead, never via the keyboard or pasteboard.
    guard AXUIElementSetAttributeValue(initial.field,"AXFocused" as CFString,kCFBooleanTrue) == .success
    else {throw Issue.unsupported}
    for _ in 0..<10 {
        if ownsFocus(initial,request.pid) {break}
        Thread.sleep(forTimeInterval:0.025)
    }
    guard ownsFocus(initial,request.pid) else {throw Issue.changed}
    try request.checkTime()
    try verifyInput(initial.field,"",owned:true)
    guard AXUIElementSetAttributeValue(initial.field,"AXSelectedText" as CFString,request.text as CFString) == .success
    else {throw Issue.failed}
    // Wait for the editor's own change handler. Never retry insertion or submit.
    for _ in 0..<22 {
        try request.checkTime()
        guard ownsFocus(initial,request.pid) else {throw Issue.changed}
        let text=attr(initial.field,"AXValue") as? String
        guard text == "" || text == request.text else {throw Issue.busy}
        if text == request.text && attr(initial.button,"AXEnabled") as? Bool == true {break}
        Thread.sleep(forTimeInterval:0.035)
    }
    // If verification fails, never clear or overwrite a potential user edit.
    let final = try Panel(request,expected: request.text)
    guard CFEqual(initial.window,final.window), CFEqual(initial.field,final.field),
          CFEqual(initial.button,final.button), ownsFocus(final,request.pid) else { throw Issue.changed }
    try request.checkTime()
    guard AXUIElementPerformAction(final.button,"AXPress" as CFString) == .success else { throw Issue.failed }
    // Some releases retain focus after a successful send. Release only the
    // empty composer we focused, never a new draft or an unrelated control.
    for _ in 0..<16 {
        guard ownsFocus(final,request.pid) else {break}
        if attr(final.field,"AXValue") as? String == "" {
            _ = AXUIElementSetAttributeValue(final.field,"AXFocused" as CFString,kCFBooleanFalse)
            break
        }
        Thread.sleep(forTimeInterval:0.04)
    }
    return ["ok":true]
}

func selfTest() {
    let valid = "谢谢小熊A1送的小心心！"
    func accepts(_ text: String, _ target: String = "1.100.500", _ deadline: Int64 = now()+1000) -> Bool {
        (try? Request(op:"send",pid:1,target:target,text:text,expiresAt:deadline).validate()) != nil
    }
    precondition(accepts(valid) && accepts("谢谢你送的礼物！"))
    precondition(!accepts(valid,"") && !accepts(valid,"1.100.500",0))
    for invalid in ["谢谢大家！","谢谢@甲送的花！", "谢谢甲送的花！\n", "谢谢A.B送的花！",
                    "谢谢甲\u{200B}送的花！","谢谢01234567890送的花！","谢谢甲送的https！"] {
        precondition(!accepts(invalid))
    }
    precondition(editable(false,true,"","") && editable(false,true,valid,valid))
    precondition(!editable(true,true,"","") && !editable(false,true,"草稿",""))
    precondition(!editable(nil,true,"","") && !editable(false,nil,nil,""))
    precondition(!editable(false,true,valid + "改",valid))
    precondition(editable(true,true,valid,valid,owned:true))
    precondition(!editable(false,true,valid,valid,owned:true))
    precondition(!editable(true,true,"草稿","",owned:true))
    precondition(!editable(true,true,valid + "改",valid,owned:true))

    let win = CGRect(x:0,y:0,width:1200,height:800)
    let header = Control(role:"AXStaticText", labels:["互动消息"], frame:CGRect(x:922,y:314,width:80,height:17))
    let field = Control(role:"AXTextArea", labels:["发送评论"], frame:CGRect(x:905,y:728,width:165,height:32))
    let send = Control(role:"AXButton", labels:["发送"], frame:CGRect(x:1080,y:728,width:60,height:32))
    let live = Control(role:"AXButton", labels:["结束直播"], frame:CGRect(x:100,y:30,width:80,height:32))
    let all = [header,field,send,live]
    precondition((try? Layout(all,win)) != nil)
    for control in all { precondition((try? Layout(all+[control],win)) == nil) }
    for index in all.indices {
        var partial = all
        partial.remove(at:index)
        precondition((try? Layout(partial,win)) == nil)
    }
    for label in ["私信","回复","请输入内容","搜索评论","说点什么"] {
        let bad = Control(role:field.role,labels:[label],frame:field.frame)
        precondition((try? Layout([header,bad,send,live],win)) == nil)
    }
    let generic = Control(role:field.role,labels:["说点什么"],frame:field.frame)
    let timed = Control(role:"AXButton",labels:["00:07:32 关播"],frame:live.frame)
    let open = Control(role:"AXButton",labels:["打开互动消息窗口"],frame:CGRect(x:1130,y:310,width:24,height:24))
    let menu = Control(role:"AXPopUpButton",labels:["打开表情面板"],frame:CGRect(x:1070,y:736,width:10,height:16))
    let docked = [header,generic,send,timed,open,menu]
    precondition((try? Layout(docked,win)) != nil)
    for i in docked.indices {
        var partial = docked
        partial.remove(at:i)
        precondition((try? Layout(partial,win)) == nil)
        precondition((try? Layout(docked+[docked[i]],win)) == nil)
    }
    for label in ["00:65:01 关播","00:09:09 关播提醒","关播","重连中"] {
        let wrong = Control(role:"AXButton",labels:[label],frame:live.frame)
        precondition((try? Layout([header,generic,send,wrong,open,menu],win)) == nil)
    }
    precondition((try? Layout(docked+[Control(role:"AXButton",labels:["私聊"],frame:send.frame)],win)) == nil)
    let spoof = Control(role:"AXStaticText",labels:["结束直播"],frame:live.frame)
    precondition((try? Layout([header,field,send,spoof],win)) == nil)
    let near = Control(role:"AXButton",labels:["私聊"],frame:send.frame)
    precondition((try? Layout(all+[near],win)) == nil)
    for label in ["继续直播","恢复直播","群聊","悄悄话","@小明"] {
        precondition((try? Layout(all+[Control(role:"AXButton",labels:[label],frame:send.frame)],win)) == nil)
    }
    let fake = Control(role:"AXStaticText",labels:["评论消息"],frame:CGRect(x:920,y:522,width:100,height:20))
    precondition((try? Layout([header,fake,generic,send,live],win)) == nil)
    let publicSend = Control(role:send.role,labels:["发送评论"],frame:send.frame)
    precondition((try? Layout([header,generic,publicSend,live],win)) != nil)
    let distant = Control(role:"AXStaticText",labels:["私信"],frame:fake.frame)
    let privateMode = Control(role:"AXStaticText",labels:["私信"],frame:CGRect(x:925,y:697,width:68,height:23))
    precondition((try? Layout(all+[distant],win)) != nil)
    precondition((try? Layout(all+[privateMode],win)) == nil)
    let far = Control(role:"AXButton",labels:["发送"],frame:CGRect(x:1080,y:475,width:60,height:32))
    precondition((try? Layout([header,field,far,live],win)) == nil)
    print("StudioThanks offline self-test passed")
}

func reply() -> JSON {
    do {
        guard CommandLine.arguments.count == 1, let line = readLine(), line.utf8.count <= 1024,
              let request = try? JSONDecoder().decode(Request.self,from:Data(line.utf8))
        else { throw Issue.unsupported }
        // A probe starts from the control desk. Let the operator bring the
        // companion forward. A send is never retried.
        if request.op == "probe" {
            for _ in 0..<12 {
                do { return try run(request) }
                catch Issue.window { Thread.sleep(forTimeInterval:0.20) }
            }
        }
        return try run(request)
    } catch let issue as Issue {
        return ["ok":false,"reason":issue.rawValue]
    } catch {
        return ["ok":false,"reason":"failed"]
    }
}

if CommandLine.arguments.dropFirst() == ["--self-test"] { selfTest() }
else if let data = try? JSONSerialization.data(withJSONObject:reply()) {
    print(String(decoding:data,as:UTF8.self))
}

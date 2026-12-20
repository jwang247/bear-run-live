// Mac companion reader. Read only public accessibility labels of Douyin
// Webcast Mate. No screenshots, input fields, clicks, disk logs or network.
import AppKit
import ApplicationServices
import Foundation

typealias AX = AXUIElement
typealias JSON = [String: Any]
let bundleID = "com.bytedance.webcastmate.mac"
let inputs = Set(["AXTextField", "AXTextArea", "AXComboBox", "AXSearchField", "AXSecureTextField"])
let ignored = Set(["展示本场直播的礼物消息", "展示本场直播的评论互动消息", "未加标签的图片", "未标记的图片"])
let giftHeaders = Set(["展示本场直播的礼物消息", "礼物消息", "礼物记录"])
let chatHeaders = Set(["展示本场直播的评论互动消息", "评论消息", "评论互动", "弹幕消息"])
func attr(_ a: AX, _ k: String) -> CFTypeRef? {
    var v: CFTypeRef?
    return AXUIElementCopyAttributeValue(a, k as CFString, &v) == .success ? v : nil
}
func bounds(_ a: AX) -> CGRect? {
    var pt = CGPoint.zero, sz = CGSize.zero
    guard let p = attr(a, "AXPosition"), CFGetTypeID(p) == AXValueGetTypeID(),
          let s = attr(a, "AXSize"), CFGetTypeID(s) == AXValueGetTypeID(),
          AXValueGetValue(p as! AXValue, .cgPoint, &pt),
          AXValueGetValue(s as! AXValue, .cgSize, &sz), sz.width > 0, sz.height > 0
    else { return nil }
    return CGRect(origin: pt, size: sz)
}
struct Piece {
    let box: CGRect
    let text: String
    let image: Bool
}
// In Webcast Mate 10 on macOS, a structured gift is a linked sender,
// a complete text label, a decorative AXImage and an explicit count.
// Never treat the image as a gift name or remove comment text.
func hasReceipt(_ items: [Piece]) -> Bool {
    guard (4...5).contains(items.count), let count = items.last, !count.image,
          count.text.range(of: #"^[xX×✕*]\s*[1-9][0-9]{0,3}$"#, options:.regularExpression) != nil else { return false }
    let icon = items[items.count-2]
    guard icon.image, icon.text == "gift-icon", items.dropLast(2).allSatisfy({ !$0.image }) else { return false }
    let action = items.dropFirst().dropLast(2).map { $0.text }.joined()
    return action.range(of: #"^送出(?:了)?\s*\S.{0,30}$"#, options:.regularExpression) != nil
}
func rows(_ parts: [Piece], _ frame: CGRect, _ area: String) -> [JSON] {
    var lines: [[Piece]] = []
    for p in parts.sorted(by: { $0.box.midY < $1.box.midY }) {
        guard !ignored.contains(p.text), !giftHeaders.contains(p.text), !chatHeaders.contains(p.text),
              frame.contains(CGPoint(x: p.box.midX, y: p.box.midY)) else { continue }
        if let first = lines.last?.first, abs(first.box.midY - p.box.midY) <= 7 {
            lines[lines.count-1].append(p)
        } else { lines.append([p]) }
    }
    return lines.compactMap { line -> JSON? in
        var items = line.sorted { $0.box.minX < $1.box.minX }
        if area == "gift" && hasReceipt(items) { items.remove(at:items.count-2) }
        guard items.count <= 45, items.first?.image == false else { return nil }
        return ["area": area, "structured": true, "parts": items.map { $0.text },
                "images": items.indices.filter { items[$0].image }]
    }
}
func exactLikes(_ label: String) -> Int? {
    let prefix = #"(?:本场(?:累计)?点赞(?:次数|数|总数)?|累计点赞(?:次数|数)?|总点赞(?:次数|数)|点赞(?:次数|数|总数))"#
    let count = #"(?:0|[1-9][0-9]{0,2}(?:,[0-9]{3})+|[1-9][0-9]*)"#
    let text = label.replacingOccurrences(of: "：", with: ":").replacingOccurrences(of: "，", with: ",")
    guard text.range(of: "^(?:" + prefix + #"\s*:?\s*"# + count + "次?|" + count + #"\s*次?\s*"# + prefix + ")$", options: .regularExpression) != nil,
          let n = Int(text.filter { $0.isNumber }), n <= 9007199254740991 else { return nil }
    return n
}
func validZones(_ gift: CGRect, _ chat: CGRect, _ win: CGRect) -> Bool {
    let width = max(chat.width, gift.width)
    return width >= 120 && width <= win.width * 0.48 && min(chat.width, gift.width) >= width * 0.8
        && min(gift.height, chat.height) >= 38 && abs(gift.minX - chat.minX) < 20
        && gift.maxY <= chat.minY + 1 && chat.minY - gift.maxY < 55
        && gift.midX > win.midX && win.contains(gift) && win.contains(chat)
}
final class Scan {
    var nodes = 0, truncated = false
    var pieces: [Piece] = []
    var groups: [CGRect] = []
    func walk(_ a: AX, _ depth: Int = 0) {
        guard nodes < 1800, depth <= 40 else { truncated = true; return }
        nodes += 1
        let role = attr(a, "AXRole") as? String ?? ""
        if inputs.contains(role) || role == "AXMenu" { return }
        if role == "AXStaticText" || role == "AXImage" || role == "AXButton" {
            let key = role == "AXStaticText" ? "AXValue" : "AXDescription"
            let value = (attr(a, key) as? String ?? attr(a, "AXTitle") as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if !value.isEmpty, value.utf8.count <= 768, let box = bounds(a) {
                pieces.append(Piece(box: box, text: value, image: role == "AXImage"))
                return
            }
        } else if ["AXGroup","AXList","AXScrollArea","AXTable"].contains(role), let box = bounds(a), box.height >= 38 {
            groups.append(box)
        }
        guard let children = attr(a,"AXChildren") as? [AX] else { return }
        for c in children where !truncated { walk(c,depth+1) }
    }
    func likes() -> Int? {
        let live = ["结束直播","直播中","正在直播","下播","停止直播","关播"]
        let data = ["实时数据","直播数据","本场数据","实时直播数据","数据概览","本场直播数据","核心数据","实时在线","累计观看"]
        guard !truncated, !pieces.contains(where: { ["开始直播","未开播","已下播","直播已结束","直播复盘"].contains($0.text) }),
              pieces.contains(where: { live.contains($0.text) }) else { return nil }
        let panels = pieces.filter { $0.text == "互动消息" }
        let metrics = pieces.filter { data.contains($0.text) }
        var totals = Set<Int>()
        for p in pieces where p.text.contains("点赞") && !p.image {
            if panels.contains(where: { abs($0.box.midX - p.box.midX)<270 && p.box.minY >= $0.box.minY }) { continue }
            guard metrics.contains(where: { abs($0.box.midX - p.box.midX)<440 && abs($0.box.midY - p.box.midY)<160 }) else { continue }
            if let n = exactLikes(p.text) { totals.insert(n); continue }
            for q in pieces where !q.image && (abs(q.box.midX-p.box.midX)<26 && abs(q.box.midY-p.box.midY)<46 ||
                abs(q.box.midY-p.box.midY)<7 && abs(q.box.minX-p.box.maxX)<18) {
                if let n = exactLikes(p.text+q.text) { totals.insert(n) }
            }
        }
        return totals.count == 1 ? totals.first : nil
    }
}
// Learn the two rectangles only from distinct, labelled sections. Forget
// the calibration on app/window changes and reject ambiguous layouts.
var learned: (pid_t, CGRect, CGRect, CGRect, CGRect)?
var announced: pid_t?
func feeds(_ scan: Scan, _ win: CGRect, _ pid: pid_t) -> JSON {
    let labels = scan.pieces.filter { $0.text == "互动消息" && $0.box.midX > win.midX }
    guard !scan.truncated, labels.count == 1, let label = labels.first else {
        learned = nil
        return ["connected":false, "reason":scan.pieces.contains(where: {$0.text=="扫码登录"}) ? "login":"panel"]
    }
    let zones = scan.groups.filter { $0.minY >= label.box.maxY - 2 && $0.width >= 120 && $0.midX > win.midX && $0.width < win.width * 0.48 }
    func contains(_ frame: CGRect, _ text: Set<String>) -> Bool {
        scan.pieces.contains { text.contains($0.text) && frame.contains(CGPoint(x:$0.box.midX,y:$0.box.midY)) }
    }
    var pair: (CGRect, CGRect)?
    if let (owner, rect, header, g, c) = learned, owner == pid, rect == win, header == label.box,
       zones.contains(g), zones.contains(c), !contains(g, chatHeaders), !contains(c, giftHeaders) {
        pair = (g,c)
    } else {
        learned = nil
        let gs = zones.filter { contains($0,giftHeaders) && !contains($0,chatHeaders) }
        let cs = zones.filter { contains($0,chatHeaders) && !contains($0,giftHeaders) }
        for g in gs where g.minY - label.box.maxY < 80 {
            for c in cs where validZones(g,c,win) {
                if let (oldG,oldC) = pair, oldG.height + oldC.height >= g.height + c.height { continue }
                pair = (g,c)
            }
        }
    }
    // Both empty placeholders disappear in a populated live room.
    // Require a real gift-icon image in an upper pane with a complete
    // receipt, and a distinct aligned comments pane directly below.
    if pair == nil {
        var candidates: [(CGRect,CGRect)] = []
        for g in zones where g.minY - label.box.maxY < 80 && !contains(g,chatHeaders) {
            guard scan.pieces.contains(where:{ p in
                guard p.image, p.text=="gift-icon", g.contains(CGPoint(x:p.box.midX,y:p.box.midY)) else {return false}
                let line = scan.pieces.filter { abs($0.box.midY - p.box.midY) <= 7 &&
                    g.contains(CGPoint(x:$0.box.midX,y:$0.box.midY)) }.sorted { $0.box.minX < $1.box.minX }
                return hasReceipt(line)
            }) else { continue }
            for c in zones where validZones(g,c,win) && !contains(c,giftHeaders) {
                guard !scan.pieces.contains(where: { $0.image && $0.text=="gift-icon" &&
                    c.contains(CGPoint(x:$0.box.midX,y:$0.box.midY)) }) else {continue}
                if !candidates.contains(where: { $0.0 == g && $0.1 == c }) { candidates.append((g,c)) }
            }
        }
        if candidates.count == 1 { pair = candidates.first }
    }
    guard let (g,c) = pair else { return ["connected":false,"reason":"layout"] }
    learned = (pid,win,label.box,g,c)
    return ["connected":true,"rows":rows(scan.pieces,g,"gift") + rows(scan.pieces,c,"chat")]
}
func readPanel(_ likes: Bool) -> JSON {
    guard AXIsProcessTrusted() else { return ["connected":false,"reason":"permission"] }
    guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: bundleID).first,
          !app.isHidden else { learned=nil; return ["connected":false,"reason":"window"] }
    let ax = AXUIElementCreateApplication(app.processIdentifier)
    AXUIElementSetMessagingTimeout(ax, 0.35)
    // Electron may expose only a top-level window until a trusted assistive
    // client requests its accessibility tree. This grants no system access.
    if !likes && announced != app.processIdentifier {
        if AXUIElementSetAttributeValue(ax, "AXManualAccessibility" as CFString, kCFBooleanTrue) == .success {
            announced = app.processIdentifier
        }
    }
    let windows = attr(ax, "AXWindows") as? [AX] ?? []
    for window in windows {
        guard let rect=bounds(window), rect.width>600, rect.height>340,
              (attr(window,"AXMinimized") as? Bool) == false,
              (attr(window,"AXTitle") as? String ?? "").contains("直播伴侣") else { continue }
        let scan = Scan()
        scan.walk(window)
        if likes { return ["total":scan.likes() as Any? ?? NSNull()] }
        return feeds(scan,rect,app.processIdentifier)
    }
    learned = nil
    return ["connected":false,"reason":"window"]
}
func emit(_ result: JSON) {
    if let bytes = try? JSONSerialization.data(withJSONObject:result) {
        FileHandle.standardOutput.write(bytes + Data([10]))
    }
}
let args = CommandLine.arguments
if args.contains("--self-test") {
    precondition(exactLikes("本场累计点赞：1,234") == 1234 && exactLikes("点赞数 3万") == nil && exactLikes("小白：点赞数300") == nil)
    let w=CGRect(x:0,y:0,width:1200,height:800), g=CGRect(x:900,y:350,width:260,height:100), c=CGRect(x:900,y:460,width:260,height:255)
    func part(_ y: Int, _ text: String) -> Piece { Piece(box:CGRect(x:922,y:y,width:80,height:17),text:text,image:false) }
    let s=Scan()
    s.pieces = [part(20,"在线观众"),part(60,"实时数据"),part(82,"点赞次数 762")]
    precondition(s.likes() == nil)
    s.pieces.append(part(112,"直播中"))
    precondition(s.likes() == 762)
    s.pieces.append(part(138,"点赞次数 763"))
    precondition(s.likes() == nil)
    s.groups = [g,c]
    s.pieces = [part(314,"互动消息"),part(492,"A：送出墨镜")]
    precondition(feeds(s,w,1)["connected"] as? Bool == false)
    s.pieces += [part(390,"展示本场直播的礼物消息"),part(494,"展示本场直播的评论互动消息")]
    precondition(feeds(s,w,1)["connected"] as? Bool == true)
    s.pieces = [part(314,"互动消息"),part(383,"小熊送出墨镜"),part(492,"A：送出墨镜")]
    let result=feeds(s,w,1)["rows"] as? [JSON]
    precondition(result?.count == 2 && result?[0]["area"] as? String == "gift" && result?[1]["area"] as? String == "chat")
    precondition(feeds(s,w,2)["connected"] as? Bool == false)
    // Use the Mac labels exactly, including the decorative image between
    // the gift and count. Both placeholders have gone in a live room.
    func fragment(_ x:Int,_ text:String,_ image:Bool=false) -> Piece {
        Piece(box:CGRect(x:x,y:378,width:26,height:16),text:text,image:image)
    }
    let sender=fragment(905,"测试队员"), verb=fragment(975,"送出")
    let heart=fragment(1010,"小心心"), icon=fragment(1050,"gift-icon",true), amount=fragment(1080,"x1")
    let receipt=[sender,verb,heart,icon,amount]
    let combined=[sender,fragment(975,"送出 小心心"),icon,fragment(1080,"×12")]
    precondition(hasReceipt(receipt) && hasReceipt(combined))
    precondition(!hasReceipt([sender,verb,heart,fragment(1050,"gift-icon"),amount]))
    precondition(!hasReceipt([sender,heart,icon,amount]))
    precondition(!hasReceipt([sender,verb,heart,icon,fragment(1080,"x0")]))
    precondition(!hasReceipt([sender,verb,heart,fragment(1050,"avatar",true),amount]))
    precondition(rows(receipt,g,"chat").first?["parts"] as? [String] == receipt.map { $0.text })
    s.groups=[g,c,c]
    s.pieces=[part(314,"互动消息"),part(492,"甲：送出小心心")] + receipt
    let current=feeds(s,w,3)["rows"] as? [JSON]
    precondition(current?.count == 2 && current?[0]["area"] as? String == "gift")
    precondition(current?[0]["parts"] as? [String] == ["测试队员","送出","小心心","x1"])
    precondition(current?[1]["area"] as? String == "chat")
    s.groups.append(CGRect(x:900,y:460,width:260,height:220))
    precondition(feeds(s,w,4)["connected"] as? Bool == false)
    s.groups=[g,c]
    s.pieces=[part(314,"互动消息"),part(492,"甲：送出小心心")] + [sender,verb,heart,fragment(1050,"gift-icon"),amount]
    precondition(feeds(s,w,5)["connected"] as? Bool == false)
    print("Mac 消息分区与精确点赞解析自检通过（离线样例）。")
} else if args.contains("--likes") {
    emit(readPanel(true))
} else if args.count == 3, args[1] == "--pipe", let parent = Int32(args[2]) {
    while getppid() == parent {
        autoreleasepool {
            let start = ProcessInfo.processInfo.systemUptime
            var result = readPanel(false)
            let ms = Int((ProcessInfo.processInfo.systemUptime-start)*1000)
            if ms > 3500 { result = ["connected":false, "reason":"slow"] }
            result["readMs"] = ms
            emit(result)
        }
        Thread.sleep(forTimeInterval:learned == nil ? 2 : 0.65)
    }
}

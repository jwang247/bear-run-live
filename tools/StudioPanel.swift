// Mac companion reader. Read only public accessibility labels of Douyin
// Webcast Mate. Optional on-device Vision is restricted to its gift pane.
// No input fields, clicks, audio, screen files, disk logs or network.
import Vision
import ScreenCaptureKit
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
    var node: CFTypeRef? = nil
}

// An untimed chat pane may expose just three identical comments. A body
// node that moves up the list anchors the next line even if its text and
// sender are unchanged. Hold only the last visible nodes in this process.
// If the entire pane is rebuilt, keep the old positions: there is no
// evidence of another vote in a repaint of the same three lines.
struct ChatWindow {
    let prefix = "mac-cheer-" + UUID().uuidString + "-"
    private var previous: [(node: CFTypeRef, position: Int)] = []
    mutating func positions(_ nodes: [CFTypeRef]) -> [Int] {
        guard !nodes.isEmpty else { return [] }
        let known = nodes.map { node in previous.first { CFEqual($0.node,node) }?.position }
        var start = previous.first?.position ?? 0
        if let last = known.lastIndex(where: { $0 != nil }), let position = known[last] {
            start = position - last
        }
        let result = nodes.indices.map { known[$0] ?? (start + $0) }
        previous = Array(zip(nodes,result))
        return result
    }
}
var chatWindow = ChatWindow()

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
    var bodies: [(index: Int, node: CFTypeRef)] = []
    var result: [JSON] = []
    for line in lines {
        var items = line.sorted { $0.box.minX < $1.box.minX }
        if area == "gift" && hasReceipt(items) { items.remove(at:items.count-2) }
        // Webcast Mate may put an AXImage labelled "badge" before the author.
        // Only remove that prefix on a visible, delimited chat row. Never
        // strip an emoji in the body or reinterpret a clipped history row.
        if area == "chat", items.count >= 4, items[0].image, items[0].text == "badge",
           !items[1].image, !items[2].image, ["：", ":"].contains(items[2].text),
           items[0].box.maxX <= items[1].box.minX,
           items.allSatisfy({ $0.box.height >= 6 }) {
            items.removeFirst()
        }
        guard items.count <= 45, items.first?.image == false else { continue }
        if area == "chat", items.count >= 3, ["：", ":"].contains(items[1].text),
           !items[1].image, let node = items.dropFirst(2).first(where: { !$0.image })?.node {
            bodies.append((result.count,node))
        }
        result.append(["area": area, "structured": true, "parts": items.map { $0.text },
                       "images": items.indices.filter { items[$0].image }])
    }
    // The shared parser alone decides what counts as a cheer, including
    // messages split across text and emoji nodes. Positions are hints only
    // for those votes. An empty key marks history above the first scan.
    let positions = chatWindow.positions(bodies.map { $0.node })
    for (body,position) in zip(bodies,positions) {
        result[body.index]["cheerKey"] = position < 0 ? "" : chatWindow.prefix + String(position)
    }
    return result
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
    var startButtons = 0, liveButtons = 0
    var endHeading = false, backButton = false, loginHeading = false
    var messageHeadings: [Piece] = []
    var pieces: [Piece] = []
    var groups: [CGRect] = []
    // AX exposes taller, wrapped comments as groups inside the actual list.
    // Keep the ancestry; two overlapping peer panes are still ambiguous.
    var nestedGroups: [(outer: CGRect, inner: CGRect)] = []
    private var ancestors: [CGRect] = []
    func addGroup(_ box: CGRect, inside parents: [CGRect]) {
        groups.append(box)
        for parent in parents where box.minX > parent.minX && box.maxX < parent.maxX &&
            box.height < parent.height && parent.contains(box) {
            if !nestedGroups.contains(where:{ $0.outer == parent && $0.inner == box }) {
                nestedGroups.append((parent,box))
            }
        }
    }
    func walk(_ a: AX, _ depth: Int = 0) {
        guard nodes < 1800, depth <= 40 else { truncated = true; return }
        nodes += 1
        let role = attr(a, "AXRole") as? String ?? ""
        let depthBefore = ancestors.count
        defer { if ancestors.count > depthBefore { ancestors.removeLast() } }
        if inputs.contains(role) || role == "AXMenu" { return }
        if role == "AXHeading" {
            let names = ["AXTitle","AXDescription","AXValue"].compactMap { attr(a,$0) as? String }
            if names.contains("直播已结束") { endHeading = true }
            if names.contains("扫码登录") { loginHeading = true }
            if names.contains(where: { ["互动消息","互动消息 打开互动消息窗口"].contains($0) }),
               let rect = bounds(a) {
                messageHeadings.append(Piece(box:rect,text:"互动消息",image:false))
            }
        }
        if role == "AXButton" {
            let names = ["AXTitle","AXDescription"].compactMap { attr(a,$0) as? String }
            if names.contains("返回") { backButton = true }
            if names.contains("开始直播") && (attr(a,"AXEnabled") as? Bool) == true {
                startButtons += 1
            }
            if names.contains(where: { $0.contains("关播") || ["下播","结束直播","停止直播"].contains($0) }) {
                liveButtons += 1
            }
        }
        if role == "AXStaticText" || role == "AXImage" || role == "AXButton" {
            let key = role == "AXStaticText" ? "AXValue" : "AXDescription"
            let value = (attr(a, key) as? String ?? attr(a, "AXTitle") as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if !value.isEmpty, value.utf8.count <= 768, let box = bounds(a) {
                pieces.append(Piece(box: box, text: value, image: role == "AXImage", node: a))
                return
            }
        } else if ["AXGroup","AXList","AXScrollArea","AXTable"].contains(role), let box = bounds(a), box.height >= 38 {
            addGroup(box, inside:ancestors)
            ancestors.append(box)
        }
        guard let children = attr(a,"AXChildren") as? [AX] else { return }
        for c in children where !truncated { walk(c,depth+1) }
    }
}
// Learn the two rectangles only from distinct, labelled sections. Forget
// the calibration on app/window changes and reject ambiguous layouts.
var learned: (pid_t, CGRect, CGRect, CGRect, CGRect)?
var announced: pid_t?
func feeds(_ scan: Scan, _ win: CGRect, _ pid: pid_t) -> JSON {
    // A real login heading takes precedence even if the old pane is still
    // visible behind a dialog. A chat message is just an AXStaticText.
    if scan.loginHeading {
        learned = nil
        return ["connected":false, "reason":"login"]
    }
    let headings = scan.messageHeadings.filter { $0.box.midX > win.midX }
    // Prefer the semantic heading. On text-only trees, the header must be
    // above both panes. Validate any extra matches against those panes below.
    let titles = scan.pieces.filter {
        !$0.image && $0.text == "互动消息" && $0.box.midX > win.midX && $0.box.height >= 6
    }.sorted { $0.box.minY < $1.box.minY }
    let labels = headings.isEmpty ? Array(titles.prefix(1)) : headings
    guard !scan.truncated, labels.count == 1, let label = labels.first else {
        // A missing header can coincide with a partial panel scan. Keep
        // rejecting that scan, but don't revoke the room for a nickname
        // inside a known live list. An unverified login still fails closed.
        let login = scan.pieces.contains { item in
            guard item.text == "扫码登录" else { return false }
            guard scan.liveButtons == 1, scan.startButtons == 0, item.box.midX > win.midX else { return true }
            let point = CGPoint(x:item.box.midX, y:item.box.midY)
            if let (owner, rect, _, g, c) = learned, owner == pid, rect == win,
               scan.groups.contains(g), scan.groups.contains(c),
               g.contains(point) || c.contains(point) { return false }
            // A second consecutive failed scan no longer has a calibration.
            // Require both the paired lists and a gift-pane marker again.
            let markers = scan.pieces.filter { $0.image ? $0.text == "gift-icon" : $0.text == "展示本场直播的礼物消息" }
            return !scan.groups.contains { g in
                markers.contains { g.contains(CGPoint(x:$0.box.midX,y:$0.box.midY)) } &&
                scan.groups.contains { c in validZones(g,c,win) && (g.contains(point) || c.contains(point)) }
            }
        }
        learned = nil
        // A chat line alone must never be treated as a room change.
        if !scan.truncated, labels.isEmpty, scan.liveButtons == 0, scan.startButtons == 0,
           scan.backButton, scan.endHeading || scan.pieces.contains(where: { !$0.image && $0.text == "直播已结束" }) {
            return ["connected":false, "reason":"broadcast_ended"]
        }
        return ["connected":false, "reason":login ? "login":"panel"]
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
    // Once the first chat arrives, only the empty gift hint is left.
    // Relearn only an aligned pair during a live broadcast. A chat string
    // matching the hint must never turn a populated group into a gift zone.
    func emptyGiftPane(_ g: CGRect) -> Bool {
        guard scan.liveButtons == 1, scan.startButtons == 0,
              abs(g.midX-label.box.midX) < g.width else { return false }
        let visible = scan.pieces.filter {
            g.contains(CGPoint(x:$0.box.midX,y:$0.box.midY)) &&
            !($0.image && $0.text == "高级消息")
        }
        guard visible.count == 1, let hint = visible.first, !hint.image,
              hint.text == "展示本场直播的礼物消息" else { return false }
        return abs(hint.box.midX-g.midX) <= g.width*0.20
    }
    // Both empty placeholders disappear in a populated live room.
    // Require a real gift-icon image in an upper pane with a complete
    // receipt, and a distinct aligned comments pane directly below.
    if pair == nil {
        var candidates: [(CGRect,CGRect)] = []
        for g in zones where g.minY - label.box.maxY < 80 && !contains(g,chatHeaders) {
            let empty = emptyGiftPane(g)
            guard empty || !accessibleGifts(scan.pieces,g,locate:true).isEmpty else { continue }
            for c in zones where validZones(g,c,win) && !contains(c,giftHeaders) {
                guard !scan.pieces.contains(where: { $0.image && $0.text=="gift-icon" &&
                    c.contains(CGPoint(x:$0.box.midX,y:$0.box.midY)) }) else {continue}
                if empty {
                    guard abs(g.minX-c.minX) <= 2, abs(g.maxX-c.maxX) <= 2,
                          scan.pieces.contains(where: { !$0.image && !ignored.contains($0.text)
                              && c.contains(CGPoint(x:$0.box.midX,y:$0.box.midY)) }) else { continue }
                }
                if !candidates.contains(where: { $0.0 == g && $0.1 == c }) { candidates.append((g,c)) }
            }
        }
        // Eliminate only child rows nested inside a verified, aligned pane.
        // A distinct gift area, a sibling or a same-width alternative must
        // still fail closed. Never enlarge the gift crop to resolve a tie.
        let panes = candidates.filter { gift, chat in
            !candidates.contains { otherGift, parent in
                otherGift == gift && abs(parent.minX-gift.minX) <= 2 &&
                abs(parent.maxX-gift.maxX) <= 2 &&
                scan.nestedGroups.contains { $0.outer == parent && $0.inner == chat }
            }
        }
        if panes.count == 1 { pair = panes.first }
    }
    guard let (g,c) = pair else { return ["connected":false,"reason":"layout"] }
    // A name or a comment may equal the heading. Ignore it only for title
    // selection, never strip it from the actual gift or chat rows. Two
    // independent title candidates outside the lists remain ambiguous.
    let extra = titles.dropFirst(headings.isEmpty ? 1 : 0)
    guard extra.allSatisfy({ item in
        let point = CGPoint(x:item.box.midX, y:item.box.midY)
        return g.contains(point) || c.contains(point) || (!headings.isEmpty && label.box.intersects(item.box))
    }) else {
        learned = nil
        return ["connected":false, "reason":"layout"]
    }
    learned = (pid,win,label.box,g,c)
    let gifts = accessibleGifts(scan.pieces,g)
    let structured = scan.pieces.contains { $0.image && $0.text == "gift-icon" &&
        g.contains(CGPoint(x:$0.box.midX,y:$0.box.midY)) }
    let giftRows = structured ? gifts.map { $0.row } : rows(scan.pieces,g,"gift")
    return ["connected":true,"rows":giftRows + rows(scan.pieces,c,"chat"),
            "confirmedEmpty":emptyGiftPane(g)]
}
// The content filter is bound to a single Webcast Mate window. Only the
// previously validated gift rectangle is requested. No audio or file output.
@available(macOS 14.0, *)
final class GiftCrop {
    static let shared = GiftCrop()
    var cached: (pid_t, CGRect, SCWindow)?
    func capture(_ pid:pid_t, _ frame:CGRect, _ zone:CGRect) -> CGImage? {
        guard CGPreflightScreenCaptureAccess(), frame.contains(zone), zone.midX > frame.midX,
              zone.width >= 120, zone.width < frame.width*0.48, zone.height >= 38 else { return nil }
        _ = NSScreen.main
        if cached?.0 != pid || cached?.1 != frame {
            cached=nil
            let ready=DispatchSemaphore(value:0)
            var selection:[SCWindow]=[]
            SCShareableContent.getExcludingDesktopWindows(true,onScreenWindowsOnly:true) { content,_ in
                selection=content?.windows.filter {
                    $0.owningApplication?.processID == pid && $0.owningApplication?.bundleIdentifier == bundleID &&
                    $0.windowLayer == 0 && $0.title?.contains("直播伴侣")==true &&
                    $0.frame.equalTo(frame)
                } ?? []
                ready.signal()
            }
            guard ready.wait(timeout:.now()+1.2) == .success, selection.count==1 else { return nil }
            cached=(pid,frame,selection[0])
        }
        guard let window=cached?.2 else {return nil}
        let filter=SCContentFilter(desktopIndependentWindow:window)
        let config=SCStreamConfiguration()
        config.capturesAudio=false
        config.showsCursor=false
        config.ignoreShadowsSingleWindow=true
        config.sourceRect=zone.offsetBy(dx:-frame.minX,dy:-frame.minY)
        config.width=Int(zone.width*2)
        config.height=Int(zone.height*2)
        let done=DispatchSemaphore(value:0)
        var crop:CGImage?
        SCScreenshotManager.captureImage(contentFilter:filter,configuration:config) { image,_ in
            crop=image
            done.signal()
        }
        guard done.wait(timeout:.now()+1.2) == .success, let image=crop,
              image.width==config.width, image.height==config.height else {cached=nil;return nil}
        return image
    }
}
struct LineToken {
    let text:String
    let box:CGRect
}
func recognizeGiftText(_ image:CGImage) throws -> [LineToken] {
    let request=VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.recognitionLanguages=["zh-Hans","en-US"]
    request.usesLanguageCorrection=false
    request.minimumTextHeight=0.018
    let handler=VNImageRequestHandler(cgImage:image,options:[:])
    try handler.perform([request])
    let w=CGFloat(image.width)/2, h=CGFloat(image.height)/2
    return (request.results ?? []).compactMap { item -> LineToken? in
        guard let match=item.topCandidates(1).first, match.confidence>=0.30 else {return nil}
        let b=item.boundingBox
        return LineToken(text:match.string,box:CGRect(x:b.minX*w,y:(1-b.maxY)*h,width:b.width*w,height:b.height*h))
    }
}

struct Gift {
    let sender: String
    let name: String
    let count: Int
    let y: CGFloat
    var row: JSON {
        ["area":"gift", "structured":true, "images":[Int](), "parts":[sender,"送出",name,"x\(count)"]]
    }
    func same(_ other: Gift) -> Bool {
        sender == other.sender && name == other.name && count == other.count
    }
}

// The accessibility tree keeps scrolled-out items at a one-point edge.
// Their structure can identify the pane, but only visible rows may fire.
func accessibleGifts(_ parts: [Piece], _ zone: CGRect, locate: Bool = false) -> [Gift] {
    let items = parts.filter { zone.contains(CGPoint(x:$0.box.midX, y:$0.box.midY)) }
    var result: [Gift] = []
    for i in items.indices where items[i].image && items[i].text == "gift-icon" && i+1 < items.count {
        for actionLength in [1,2] where i > actionLength {
            let fields = Array(items[(i-actionLength-1)...(i+1)])
            guard hasReceipt(fields), let sender = fields.first, let last = fields.last,
                  let count = Int(last.text.filter { $0.isNumber }) else { continue }
            let y = items[i].box.midY
            let straight = abs(last.box.midY-y) <= 8 && last.box.midX > items[i].box.midX
            let wrapped = (12...30).contains(last.box.midY-y) && last.box.minX-zone.minX < 42
            if !locate {
                guard fields.allSatisfy({ $0.box.height >= 6 }),
                      fields.dropLast().allSatisfy({ abs($0.box.midY-y) <= 9 }),
                      straight || wrapped else { continue }
            }
            let action = fields.dropFirst().dropLast(2).map { $0.text }.joined()
            let name = action.replacingOccurrences(of: #"^送出(?:了)?\s*"#, with:"", options:.regularExpression)
            result.append(Gift(sender:sender.text, name:name, count:count, y:y-zone.minY))
            break
        }
    }
    return result.sorted { $0.y < $1.y }
}

// A receipt requires a sender, a known gift and an explicit positive amount.
// A wrapped count must be alone on the immediately following, indented line.
private let noticePattern = try! NSRegularExpression(
    pattern: #"^([^:：]{1,32}?)送出了?(小心心|大啤酒|棒棒糖|玫瑰|鲜花|加油鸭|爱你[呦哟]|天鹅之梦|送你花花|抖音(?:音符)?|墨镜|thuglife|闪耀星辰)[\p{So}\uFE0F\u200D]{0,6}[x×✕*]([1-9][0-9]{0,3})$"#,
    options:.caseInsensitive)
func visionGifts(_ tokens: [LineToken]) -> [Gift] {
    var lines: [[LineToken]] = []
    for t in tokens.sorted(by: { $0.box.midY < $1.box.midY }) where t.box.height >= 6 {
        if let first = lines.last?.first, abs(first.box.midY-t.box.midY) <= 6 {
            lines[lines.count-1].append(t)
        } else { lines.append([t]) }
    }
    let text = lines.map { line in
        line.sorted { $0.box.minX < $1.box.minX }.map { $0.text }.joined()
            .folding(options:.widthInsensitive,locale:nil).filter { !$0.isWhitespace }
    }
    var result: [Gift] = []
    for i in text.indices where text[i].contains("送出") {
        let y = lines[i][0].box.midY
        var full = text[i]
        if i+1 < text.count, (12...30).contains(lines[i+1][0].box.midY-y),
           lines[i+1].contains(where:{ $0.box.minX < 42 }),
           text[i+1].range(of:#"^[xX×✕*][1-9][0-9]{0,3}$"#, options:.regularExpression) != nil {
            full += text[i+1]
        }
        let line = full as NSString
        guard let m = noticePattern.firstMatch(in:full,range:NSRange(location:0,length:line.length)),
              let count = Int(line.substring(with:m.range(at:3))) else { continue }
        result.append(Gift(sender:line.substring(with:m.range(at:1)),name:line.substring(with:m.range(at:2)),count:count,y:y))
    }
    return result
}

// Join by position within a single sample. Retain the chosen spelling while
// scrolling, even if the second source loses emoji in the sender name.
struct GiftMerger {
    struct Observed {
        let event: Gift
        let printed: String
        let exact: String?
    }
    private var previous: [Observed]?
    mutating func combine(_ labels: [Gift], _ vision: [Gift]) -> [Gift] {
        var left = labels
        var prior = previous ?? []
        var next: [Observed] = []
        var visible: [Gift] = []
        for item in vision {
            let index = left.firstIndex { abs($0.y - item.y) < 10 }
            let exact = index.map { left.remove(at:$0) }
            let current = exact ?? item
            let oldIndex = prior.firstIndex { p in
                guard p.event.name == current.name else { return false }
                if let priorExact = p.exact, let sender = exact?.sender { return sender == priorExact }
                return p.printed == item.sender || p.event.sender == item.sender
            }
            let old = oldIndex.map { prior.remove(at:$0) }
            let gift = Gift(sender:old?.event.sender ?? current.sender, name:current.name, count:current.count, y:current.y)
            next.append(Observed(event:gift, printed:item.sender, exact:exact?.sender ?? old?.exact))
            // First frame is the game tracker's baseline. New OCR-only
            // receipts and combo increments must agree on consecutive reads.
            if previous == nil || exact != nil || old?.event.same(gift) == true { visible.append(gift) }
        }
        for label in left {
            let oldIndex = prior.firstIndex { $0.exact == label.sender && $0.event.name == label.name }
            let old = oldIndex.map { prior.remove(at:$0) }
            let event = Gift(sender:old?.event.sender ?? label.sender,name:label.name,count:label.count,y:label.y)
            next.append(Observed(event:event,printed:old?.printed ?? label.sender,exact:label.sender))
            visible.append(event)
        }
        previous = next
        return visible.sorted { $0.y < $1.y }
    }
}

// The Mac gift pane has no receipt IDs. Keep an in-memory position for
// each anchored row so the host can keep it across rounds. A position is
// local to this reader process, never a platform transaction identifier.
struct GiftWindow {
    private struct Mark: Equatable {
        let key: Int
        let count: Int
        init(_ gift: Gift) {
            var h = Hasher()
            h.combine(gift.sender)
            h.combine(gift.name)
            key = h.finalize()
            count = gift.count
        }
    }
    private struct Slot {
        var mark: Mark
        let number: Int
        // The opening amount of an unaligned row is unverified.
        let baseline: Int
        let anchored: Bool
    }
    private var serial = 0
    private var live: [Slot] = []
    private var confirmed: [Slot] = []
    private var pages: [Int] = []
    private var pending: [[Mark]] = []
    private var unreported = 0
    private var owner: pid_t?

    // Never recycle references or carry alignment across app processes.
    mutating func bind(_ pid: pid_t) {
        if let prior = owner, prior != pid { beginBroadcast() }
        owner = pid
    }
    mutating func beginBroadcast() {
        live.removeAll()
        confirmed.removeAll()
        pages.removeAll()
        pending.removeAll()
        unreported = 0
    }

    // A slow scan may have advanced the ledger even though its rows will
    // not reach the host. Report any gap once on the next usable sample.
    mutating func publish(_ frame: JSON, elapsed: Int) -> JSON {
        if frame["connected"] as? Bool != true { pending=[] }
        if let reason=frame["reason"] as? String, ["login","permission","broadcast_ended"].contains(reason) {
            unreported = 0
        }
        guard elapsed <= 3500 else { return ["connected":false,"reason":"slow","readMs":elapsed] }
        var result = frame
        result["readMs"] = elapsed
        if unreported > 0, frame["connected"] as? Bool == true {
            result["giftGapRows"] = unreported
            unreported = 0
        }
        return result
    }

    private mutating func slot(_ mark: Mark, anchored: Bool, baseline: Int = 0) -> Slot {
        serial += 1
        return Slot(mark:mark,number:serial,baseline:baseline,anchored:anchored)
    }
    private func rows(_ gifts: [Gift]) -> [JSON] {
        zip(gifts.suffix(live.count),live).compactMap { gift, saved in
            guard gift.count > saved.baseline else { return nil }
            var row = gift.row
            row["ref"] = "\(getpid()).\(saved.number)"
            if saved.anchored { row["anchored"] = true }
            if saved.baseline > 0 {
                // The hidden opening amount is never sent. Its later growth
                // can appear *above* a surviving row already seen by JS.
                row["baselineDelta"] = true
                row["parts"] = [gift.sender,"送出",gift.name,"x\(gift.count-saved.baseline)"]
            }
            return row
        }
    }
    mutating func observe(_ gifts: [Gift]) -> [JSON] {
        guard !gifts.isEmpty else { pending=[]; return [] }
        let marks = gifts.map(Mark.init)
        // Looking at another page must not erase the last confirmed tail.
        // Restore it when the operator scrolls down to the live feed.
        if marks == confirmed.map({ $0.mark }) { live=confirmed }
        if marks == live.map({ $0.mark }) {
            pending=[]
            return rows(gifts)
        }

        // A redraw can expose the same page minutes later. Remember only
        // hashes, not nicknames, images or chat. Chat never enters this path.
        func signature(_ sample: [Mark]) -> Int {
            var hash = Hasher()
            for mark in sample { hash.combine(mark.key); hash.combine(mark.count) }
            return hash.finalize()
        }
        let page = signature(marks)
        if pages.contains(page) { pending=[]; return [] }

        // Match the longest surviving end of the list. A counter can grow
        // in place. A smaller counter cannot prove a new combo.
        func surviving(_ slots:[Slot]) -> (start:Int,length:Int) {
            for n in stride(from:min(slots.count,marks.count),through:1,by:-1) {
                for i in 0...(marks.count-n) {
                    if zip(slots.suffix(n),marks[i...]).allSatisfy({ old,new in
                        old.mark.key == new.key && old.mark.count <= new.count
                    }) { return (i,n) }
                }
            }
            return (0,0)
        }
        let trusted = surviving(confirmed)
        if trusted.length > 0 { live=confirmed }
        let match = trusted.length > 0 ? trusted : surviving(live)
        if live.isEmpty || match.length > 0 {
            // Ignore anything exposed *above* the surviving rows. It was
            // previously clipped, even if it has never been read before.
            var next = Array(live.suffix(match.length))
            for i in 0..<match.length { next[i].mark = marks[match.start+i] }
            for mark in marks.dropFirst(match.start+match.length) {
                next.append(slot(mark,anchored:match.length > 0))
            }
            live=next
            confirmed=next
        } else {
            // Clipping the bottom of a known page can hide the tail. A
            // contiguous slice of it needs neither a credit nor a warning.
            if [live,confirmed].contains(where: { slots in
                marks.count < slots.count && (0...(slots.count-marks.count)).contains { i in
                    slots[i..<(i+marks.count)].map(\.mark) == marks
                }
            }) { pending=[]; return [] }
            // Three consecutive reads must keep every row in order. During
            // confirmation, only tail appends and counter growth can survive.
            // GiftMerger has already verified OCR-only additions twice.
            if let prior=pending.last, marks.count < prior.count || !zip(prior,marks).allSatisfy({
                $0.key == $1.key && $0.count <= $1.count
            }) { pending=[] }
            pending.append(marks)
            guard pending.count == 3 else { return [] }
            let base = pending[0]
            unreported += base.count
            live = marks.enumerated().map { i, mark in
                slot(mark,anchored:true,baseline:i < base.count ? base[i].count : 0)
            }
            // A subsequent scroll to an intermediate page is not a new gap.
            for sample in pending.dropLast() {
                let key = signature(sample)
                if key != page && !pages.contains(key) { pages.append(key) }
            }
        }
        pending=[]
        pages.append(page)
        if pages.count > 1024 { pages.removeFirst(pages.count-1024) }
        return rows(gifts)
    }
}
var giftWindow = GiftWindow()

struct BroadcastBoundary {
    private var blankReads = 0
    private var armed = true
    mutating func observe(_ scan: Scan, giftArea: CGRect?) -> Bool {
        if scan.liveButtons == 1 && scan.startButtons == 0 { armed = true }
        guard armed, !scan.truncated, scan.startButtons == 1, scan.liveButtons == 0,
              let area=giftArea, scan.pieces.contains(where: { !$0.image &&
                $0.text == "展示本场直播的礼物消息" && area.contains(CGPoint(x:$0.box.midX,y:$0.box.midY)) }),
              !scan.pieces.contains(where: { $0.image && $0.text == "gift-icon" })
        else { blankReads = 0; return false }
        blankReads += 1
        guard blankReads >= 2 else {return false}
        blankReads = 0
        armed = false
        return true
    }
}
var boundary = BroadcastBoundary()

// Opt-in is local to this installation. Checking permissions never opens
// a system prompt. A restored capture starts with a new history baseline.
let visionOptIn = URL(fileURLWithPath:CommandLine.arguments[0]).deletingLastPathComponent()
    .appendingPathComponent("gift-vision.enabled").path
var merger = GiftMerger()
var visionAvailable: Bool?
func mergePanel(_ scan: Scan, _ rect: CGRect, _ pid: pid_t) -> JSON {
    let frame = feeds(scan,rect,pid)
    guard frame["connected"] as? Bool == true, let (_,_,_,g,_) = learned else {
        _ = boundary.observe(scan,giftArea:nil)
        return frame
    }
    let start = ProcessInfo.processInfo.systemUptime
    var tokens: [LineToken]?
    if #available(macOS 14.0, *), FileManager.default.fileExists(atPath:visionOptIn),
       let image = GiftCrop.shared.capture(pid,rect,g) {
        tokens = try? recognizeGiftText(image)
    }
    // Changing source can change a nickname. Reset the downstream baseline
    // on either transition, so old rows cannot become new gift events.
    if let wasActive = visionAvailable, wasActive != (tokens != nil) {
        return ["connected":false, "reason":"read_error"]
    }
    visionAvailable = tokens != nil
    let exact = accessibleGifts(scan.pieces,g)
    let chat = (frame["rows"] as? [JSON] ?? []).filter { $0["area"] as? String == "chat" }
    if boundary.observe(scan,giftArea:g), exact.isEmpty, (tokens.map { visionGifts($0).isEmpty } ?? true) {
        giftWindow.beginBroadcast()
        merger = GiftMerger()
        return ["connected":true,"rows":chat,"axGifts":0,"emptyBeforeBroadcast":true]
    }
    guard let lines = tokens else {
        // Only complete, visible receipt rows are safe without Vision.
        return ["connected":true,"rows":giftWindow.observe(exact) + chat,"axGifts":exact.count,
                "confirmedEmpty":exact.isEmpty && frame["confirmedEmpty"] as? Bool == true]
    }
    let visual = visionGifts(lines)
    let merged = merger.combine(exact,visual)
    let ms = Int((ProcessInfo.processInfo.systemUptime-start)*1000)
    return ["connected":true, "giftMs":ms, "rows":giftWindow.observe(merged) + chat,
            "confirmedEmpty":exact.isEmpty && visual.isEmpty && merged.isEmpty && frame["confirmedEmpty"] as? Bool == true,
            "axGifts":exact.count, "visualGifts":visual.count, "emptyGiftPane":lines.contains { $0.text.contains("礼物消息") }]
}

// A failed visual read returns before GiftMerger sees a frame. Retry the
// whole sample once, so a fresh crop is never paired with stale AX rows.
// Never retry the reverse transition (vision restored) or any layout error.
func withGiftRetry(_ read: () -> JSON) -> JSON {
    let start = ProcessInfo.processInfo.systemUptime
    let frame = read()
    guard visionAvailable == true, frame["reason"] as? String == "read_error",
          ProcessInfo.processInfo.systemUptime-start < 1.5 else { return frame }
    Thread.sleep(forTimeInterval:0.05)
    return read()
}

func readPanelOnce(renew: Bool) -> JSON {
    guard AXIsProcessTrusted() else { return ["connected":false,"reason":"permission"] }
    guard let app = NSRunningApplication.runningApplications(withBundleIdentifier: bundleID).first,
          !app.isHidden else { learned=nil; return ["connected":false,"reason":"window"] }
    giftWindow.bind(app.processIdentifier)
    let ax = AXUIElementCreateApplication(app.processIdentifier)
    AXUIElementSetMessagingTimeout(ax, 0.35)
    // Electron may expose only a top-level window until a trusted assistive
    // client requests its accessibility tree. This grants no system access.
    if renew || announced != app.processIdentifier {
        if AXUIElementSetAttributeValue(ax, "AXManualAccessibility" as CFString, kCFBooleanTrue) == .success {
            announced = app.processIdentifier
            if renew { Thread.sleep(forTimeInterval:0.08) }
        }
    }
    var windows = attr(ax, "AXWindows") as? [AX] ?? []
    if let main = attr(ax,"AXMainWindow"), CFGetTypeID(main) == AXUIElementGetTypeID(),
       let index = windows.firstIndex(where:{ CFEqual($0,main) }) {
        windows.swapAt(0,index)
    }
    for window in windows {
        guard let rect=bounds(window), rect.width>600, rect.height>340,
              (attr(window,"AXMinimized") as? Bool) == false,
              (attr(window,"AXTitle") as? String ?? "").contains("直播伴侣") else { continue }
        let scan = Scan()
        scan.walk(window)
        var frame = mergePanel(scan,rect,app.processIdentifier)
        if frame["connected"] as? Bool == true {
            frame["panelPid"] = Int(app.processIdentifier)
            if scan.liveButtons == 1 && scan.startButtons == 0 { frame["broadcastActive"] = true }
        }
        return frame
    }
    learned = nil
    return ["connected":false,"reason":"window"]
}
// The app can retain window buttons and empty groups while the web content
// disappears. Re-request the tree on a missing panel, even for the same PID.
// Only retry a failed lookup. A valid frame must advance the ledger once.
func withPanelRecovery(_ read: (Bool) -> JSON) -> JSON {
    let previous = learned
    let frame = read(false)
    guard frame["reason"] as? String == "panel" else { return frame }
    // feeds revalidates the process, window, header, and both list rectangles.
    // An empty first scan should not erase calibration mid-broadcast.
    learned = previous
    return read(true)
}
func readPanel() -> JSON {
    withGiftRetry { withPanelRecovery(readPanelOnce) }
}
func emit(_ result: JSON) {
    if let bytes = try? JSONSerialization.data(withJSONObject:result) {
        FileHandle.standardOutput.write(bytes + Data([10]))
    }
}
// Generated entirely in memory. No access to Webcast Mate or viewer data.
func fixture() -> CGImage {
    let rep=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:524,pixelsHigh:258,bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current=NSGraphicsContext(bitmapImageRep:rep)
    NSColor(white:0.24,alpha:1).setFill()
    NSRect(x:0,y:0,width:524,height:258).fill()
    for (y,n,wrap) in [(12,"跑操队员",false),(84,"🌈🌈🌈🌈🌈🌈💪团团",true),(196,"晨光小队员",false)] {
        func write(_ text:String,_ x:CGFloat,_ top:Int,_ color:NSColor)->CGFloat {
            let s=NSAttributedString(string:text,attributes:[.font:NSFont.systemFont(ofSize:24),.foregroundColor:color])
            s.draw(at:NSPoint(x:x,y:258-CGFloat(top)-s.size().height))
            return x+s.size().width
        }
        let e=write(n,32,y,NSColor(red:0.59,green:0.89,blue:0.99,alpha:1))
        let t=write("送出  小心心",e+12,y,.white)
        let q=write("💞",t+10,y,.white)
        _=write("x1",wrap ? 32 : q+14,wrap ? y+44 : y,.white)
    }
    NSGraphicsContext.restoreGraphicsState()
    return rep.cgImage!
}

// Synthetic rows use the same output path as --pipe, including slow reads.
func fixtureFrame(_ window: inout GiftWindow, _ gifts: [Gift], elapsed: Int = 20) -> JSON {
    let rows = window.observe(gifts)
    return window.publish(["connected":true,"rows":rows,"axGifts":gifts.count],elapsed:elapsed)
}

let args = CommandLine.arguments
if args.contains("--self-test") {
    let w=CGRect(x:0,y:0,width:1200,height:800), g=CGRect(x:900,y:350,width:260,height:100), c=CGRect(x:900,y:460,width:260,height:255)
    func part(_ y: Int, _ text: String) -> Piece { Piece(box:CGRect(x:922,y:y,width:80,height:17),text:text,image:false) }
    let s=Scan()
    let ended=Scan()
    ended.pieces = [part(480,"直播已结束")]
    precondition(feeds(ended,w,1)["reason"] as? String == "panel")
    ended.backButton=true
    precondition(feeds(ended,w,1)["reason"] as? String == "broadcast_ended")
    ended.liveButtons=1
    precondition(feeds(ended,w,1)["reason"] as? String == "panel")
    let shell=Scan()
    shell.groups=[g,c]
    shell.pieces=[part(40,"直播伴侣"),part(390,"展示本场直播的礼物消息"),part(494,"展示本场直播的评论互动消息")]
    var requests=0, reads=0
    let restored=withPanelRecovery { renew in
        reads += 1
        if renew {
            requests += 1
            shell.messageHeadings=[part(314,"互动消息")]
        }
        return feeds(shell,w,1)
    }
    precondition(requests==1 && reads==2 && restored["connected"] as? Bool == true)
    for reason in ["login","permission","layout","broadcast_ended","window","read_error","panel"] {
        reads=0
        _=withPanelRecovery { _ in reads += 1; return ["connected":false,"reason":reason] }
        precondition(reads == (reason=="panel" ? 2 : 1))
    }
    shell.pieces.append(part(314,"互动消息"))
    precondition(feeds(shell,w,1)["connected"] as? Bool == true)
    shell.pieces.append(part(498,"互动消息"))
    precondition(feeds(shell,w,1)["connected"] as? Bool == true)
    shell.pieces.removeLast()
    shell.messageHeadings.append(part(312,"互动消息"))
    precondition(feeds(shell,w,1)["connected"] as? Bool == false)
    let login = Scan()
    login.pieces = [part(490,"扫码登录")]
    precondition(feeds(login,w,1)["reason"] as? String == "login")
    login.groups = [g,c]
    login.liveButtons = 1
    login.pieces += [part(390,"展示本场直播的礼物消息"),part(314,"互动消息"),part(530,"展示本场直播的评论互动消息")]
    precondition(feeds(login,w,1)["connected"] as? Bool == true)
    login.pieces.removeAll { $0.text == "互动消息" }
    for _ in 0..<2 {
        precondition(feeds(login,w,1)["reason"] as? String == "panel")
    }
    login.pieces.append(part(250,"扫码登录"))
    precondition(feeds(login,w,1)["reason"] as? String == "login")
    login.pieces = [part(314,"互动消息"),part(390,"展示本场直播的礼物消息"),part(530,"展示本场直播的评论互动消息")]
    login.loginHeading = true
    precondition(feeds(login,w,1)["reason"] as? String == "login")
    s.groups = [g,c]
    s.pieces = [part(314,"互动消息"),part(492,"A：送出墨镜")]
    precondition(feeds(s,w,1)["connected"] as? Bool == false)
    s.pieces += [part(390,"展示本场直播的礼物消息"),part(494,"展示本场直播的评论互动消息")]
    precondition(feeds(s,w,1)["connected"] as? Bool == true)
    let arriving = Scan()
    let placeholder = Piece(box:CGRect(x:950,y:390,width:160,height:18),text:"展示本场直播的礼物消息",image:false)
    arriving.groups = [g,c,g,c]
    arriving.pieces = [part(314,"互动消息"),placeholder,part(485,"甲：送出墨镜")]
    precondition(feeds(arriving,w,21)["connected"] as? Bool == false)
    arriving.liveButtons=1
    precondition(feeds(arriving,w,21)["confirmedEmpty"] as? Bool == true)
    let cold = feeds(arriving,w,21)["rows"] as? [JSON]
    precondition(cold?.count == 1 && cold?.first?["area"] as? String == "chat")
    arriving.groups.append(CGRect(x:900,y:461,width:260,height:190))
    precondition(feeds(arriving,w,22)["connected"] as? Bool == false)
    arriving.groups=[g,c]
    arriving.pieces.append(part(414,"评论：送出鲜花"))
    precondition(feeds(arriving,w,23)["connected"] as? Bool == false)
    precondition(feeds(s,w,1)["connected"] as? Bool == true)
    var newRoom = BroadcastBoundary()
    var ledger = GiftWindow()
    let openingGift = Gift(sender:"测试",name:"小心心",count:1,y:20)
    let ref = ledger.observe([openingGift])[0]["ref"] as! String
    _ = ledger.observe([])
    precondition(ledger.observe([openingGift])[0]["ref"] as? String == ref)
    s.liveButtons=1
    precondition(!newRoom.observe(s,giftArea:g) && !newRoom.observe(s,giftArea:g))
    s.startButtons=1
    precondition(!newRoom.observe(s,giftArea:g))
    s.liveButtons=0
    precondition(!newRoom.observe(s,giftArea:g) && newRoom.observe(s,giftArea:g))
    ledger.beginBroadcast()
    let nextRef = ledger.observe([openingGift])[0]["ref"] as! String
    precondition(nextRef != ref && ledger.observe([openingGift])[0]["ref"] as? String == nextRef)
    do {
        let a=openingGift, b=Gift(sender:"乙",name:"小心心",count:1,y:20)
        let b3=Gift(sender:"乙",name:"小心心",count:3,y:20)
        let c=Gift(sender:"丙",name:"小心心",count:1,y:40)
        func sample(_ gifts:[Gift], gap:Int? = nil, elapsed:Int = 20) -> [JSON] {
            let frame = fixtureFrame(&ledger,gifts,elapsed:elapsed)
            precondition(frame["giftGapRows"] as? Int == gap)
            if elapsed > 3500 {
                precondition(frame["reason"] as? String == "slow" && frame["rows"] == nil)
                return []
            }
            return frame["rows"] as! [JSON]
        }
        precondition(sample([a])[0]["anchored"] == nil)
        precondition(sample([b]).isEmpty && sample([b,c]).isEmpty)
        let appended = sample([b,c],gap:1)
        precondition(appended.count == 1 && appended[0]["anchored"] as? Bool == true && appended[0]["baselineDelta"] == nil)
        precondition(appended[0]["parts"] as? [String] == ["丙","送出","小心心","x1"])
        precondition(sample([b,c])[0]["ref"] as? String == appended[0]["ref"] as? String)
        let delta = sample([b3,c])
        precondition(delta.count == 2 && delta[0]["anchored"] as? Bool == true)
        precondition(delta[0]["baselineDelta"] as? Bool == true && delta[1]["baselineDelta"] == nil)
        precondition(delta[0]["parts"] as? [String] == ["乙","送出","小心心","x2"])
        for _ in 0..<3 { precondition(sample([b]).isEmpty && sample([b3]).isEmpty) }
        ledger.beginBroadcast()
        precondition(sample([a])[0]["anchored"] == nil)
        precondition(sample([b]).isEmpty && sample([c]).isEmpty && sample([b]).isEmpty)
        precondition(sample([b]).isEmpty && sample([b],elapsed:3600).isEmpty)
        precondition(ledger.publish(["connected":false,"reason":"window"],elapsed:2)["giftGapRows"] == nil)
        precondition(sample([b],gap:1).isEmpty && sample([b]).isEmpty)
        precondition(sample([b,c])[0]["anchored"] as? Bool == true)
        ledger.bind(1)
        let d=Gift(sender:"丁",name:"小心心",count:1,y:20)
        precondition(sample([d]).isEmpty && sample([d]).isEmpty && sample([d],elapsed:3600).isEmpty)
        ledger.bind(2)
        precondition(sample([a])[0]["anchored"] == nil)
    }
    precondition(!newRoom.observe(s,giftArea:g) && !newRoom.observe(s,giftArea:g))
    s.startButtons=0
    s.pieces = [part(314,"互动消息"),part(383,"小熊送出墨镜"),part(492,"A：送出墨镜")]
    let result=feeds(s,w,1)["rows"] as? [JSON]
    precondition(result?.count == 2 && result?[0]["area"] as? String == "gift" && result?[1]["area"] as? String == "chat")
    let reattached=withPanelRecovery { renew in feeds(renew ? s : Scan(),w,1) }
    precondition(reattached["connected"] as? Bool == true)
    let changed=withPanelRecovery { renew in feeds(renew ? s : Scan(),w,renew ? 2 : 1) }
    precondition(changed["connected"] as? Bool == false)
    precondition(feeds(s,w,2)["connected"] as? Bool == false)
    // Use the Mac labels exactly, including the decorative image between
    // the gift and count. Both placeholders have gone in a live room.
    func fragment(_ x:Int,_ text:String,_ image:Bool=false) -> Piece {
        Piece(box:CGRect(x:x,y:378,width:26,height:16),text:text,image:image)
    }
    let badge=fragment(908,"badge",true), author=fragment(944,"队员")
    let colon=fragment(980,"："), jump=fragment(1010,"小熊跳一下")
    let command=[badge,author,colon,jump]
    let chatRow=rows(command,g,"chat").first
    precondition(chatRow?["parts"] as? [String] == ["队员","：","小熊跳一下"])
    precondition(chatRow?["images"] as? [Int] == [])
    precondition(rows(command,g,"gift").isEmpty)
    precondition(rows([fragment(908,"avatar",true),author,colon,jump],g,"chat").isEmpty)
    precondition(rows([badge,author,jump],g,"chat").isEmpty)
    precondition(rows([badge,author,colon,jump,fragment(1040,"badge",true)],g,"chat").first?["images"] as? [Int] == [3])
    let history = command.map { Piece(box:CGRect(x:$0.box.minX,y:g.minY,width:20,height:1),text:$0.text,image:$0.image) }
    precondition(rows(history,g,"chat").isEmpty)
    let sender=fragment(905,"测试队员"), verb=fragment(975,"送出")
    let heart=fragment(1010,"小心心"), icon=fragment(1050,"gift-icon",true), amount=fragment(1080,"x1")
    let receipt=[sender,verb,heart,icon,amount]
    let combined=[sender,fragment(975,"送出 小心心"),icon,fragment(1080,"×12")]
    // Both a gift sender and a separate comment body equal the title.
    // Cover cold starts with and without an AXHeading and an ambiguous
    // second title outside the panes. Never mistake a row for the header.
    let collision = Scan()
    collision.groups=[g,c]
    collision.liveButtons=1
    collision.pieces=[fragment(905,"互动消息"),verb,heart,icon,amount,part(500,"互动消息")]
    precondition(feeds(collision,w,31)["connected"] as? Bool == false)
    collision.messageHeadings=[part(314,"互动消息")]
    for owner: pid_t in [32,33] {
        if owner == 33 {
            collision.messageHeadings=[]
            collision.pieces.append(part(314,"互动消息"))
        }
        let events=feeds(collision,w,owner)["rows"] as? [JSON]
        precondition(events?.count == 2 && events?[0]["area"] as? String == "gift")
        precondition(events?[0]["parts"] as? [String] == ["互动消息","送出","小心心","x1"])
        precondition(events?[1]["area"] as? String == "chat")
    }
    collision.pieces.append(part(306,"互动消息"))
    precondition(feeds(collision,w,33)["connected"] as? Bool == false)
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
    let nextLine = part(400,"x1")
    let multi = [sender,verb,heart,icon,nextLine]
    s.pieces = [part(314,"互动消息"),fragment(901,"高级消息",true)] + multi
    let wrapped = feeds(s,w,6)["rows"] as? [JSON]
    precondition(wrapped?.count == 1 && wrapped?[0]["parts"] as? [String] == ["测试队员","送出","小心心","x1"])
    let clipped = receipt.map { Piece(box:CGRect(x:$0.box.minX,y:g.minY,width:20,height:1),text:$0.text,image:$0.image) }
    s.pieces = [part(314,"互动消息")] + clipped + clipped
    let scrolled = feeds(s,w,7)
    precondition(scrolled["connected"] as? Bool == true && (scrolled["rows"] as? [JSON])?.isEmpty == true)
    func token(_ t:String,_ x:Int,_ y:Int) -> LineToken {
        LineToken(text:t,box:CGRect(x:x,y:y,width:14,height:14))
    }
    // Real window geometry, synthetic labels. A two-line comment occupies
    // 44 pt and satisfies the former minimum-height check for a whole pane.
    let field = CGRect(x:80,y:34,width:1280,height:720)
    let giftPane = CGRect(x:1078,y:400,width:262,height:129)
    let comments = CGRect(x:1078,y:546,width:262,height:134)
    let row = CGRect(x:1086,y:547,width:244,height:44)
    let second = row.offsetBy(dx:0,dy:52)
    let sampleScan = Scan()
    sampleScan.groups = [giftPane,giftPane,comments,comments]
    sampleScan.addGroup(row,inside:[comments])
    sampleScan.addGroup(second,inside:[comments])
    let heading = Piece(box:CGRect(x:1082,y:370,width:56,height:16),text:"互动消息",image:false)
    let shifted = receipt.map { Piece(box:$0.box.offsetBy(dx:190,dy:50),text:$0.text,image:$0.image) }
    let message = Piece(box:CGRect(x:1090,y:605,width:144,height:16),text:"测试：加油",image:false)
    sampleScan.pieces = [heading] + shifted + [message]
    let lines = feeds(sampleScan,field,9)["rows"] as? [JSON]
    precondition(lines?.count == 2 && lines?.last?["area"] as? String == "chat")
    precondition(learned?.3 == giftPane && learned?.4 == comments)
    sampleScan.nestedGroups.removeAll()
    precondition(feeds(sampleScan,field,10)["connected"] as? Bool == false)
    let first = token("团团 送出 小心心",14,10)
    let parsed = visionGifts([first,token("Ｘ１",14,32)])
    precondition(parsed.count == 1 && parsed.first?.count == 1 && parsed.first?.sender == "团团")
    precondition(visionGifts([first]).isEmpty)
    precondition(visionGifts([first,token("x1",15,49)]).isEmpty)
    precondition(visionGifts([first,token("x1",135,32)]).isEmpty)
    precondition(visionGifts([token("团团：送出小心心x1",12,10)]).isEmpty)
    precondition(visionGifts([token("团团送出小心心x0",12,10)]).isEmpty)
    precondition(visionGifts([token("团团送出不明礼物x1",12,10)]).isEmpty)
    let exact = Gift(sender:"🌈团团",name:"小心心",count:1,y:17)
    var sample = GiftMerger()
    precondition(sample.combine([exact],parsed).count == 1)
    precondition(sample.combine([],parsed).first?.sender == exact.sender)
    precondition(sample.combine([exact],parsed).first?.sender == exact.sender)
    var delayed = GiftMerger()
    precondition(delayed.combine([],[]).isEmpty)
    precondition(delayed.combine([],parsed).isEmpty)
    precondition(delayed.combine([],parsed).count == 1)
    precondition(delayed.combine([exact],parsed).first?.sender == "团团")
    let combo = visionGifts([token("团团送出小心心×2",12,10)])
    precondition(delayed.combine([],combo).isEmpty && delayed.combine([],combo).first?.count == 2)
    let lost:JSON = ["connected":false,"reason":"read_error"]
    let empty:JSON = ["connected":true,"rows":[JSON]()]
    func attempts(_ active:Bool, _ frames:[JSON], _ expected:Int) {
        visionAvailable=active
        var n=0
        let result=withGiftRetry { defer {n+=1}; return frames[n] }
        precondition(n==expected && result["connected"] as? Bool == frames[expected-1]["connected"] as? Bool)
        precondition(result["reason"] as? String == frames[expected-1]["reason"] as? String)
    }
    attempts(true,[lost,empty],2)
    attempts(true,[lost,lost,empty],2)
    attempts(true,[empty,lost],1)
    attempts(false,[lost,empty],1)
    attempts(true,[["connected":false,"reason":"layout"],empty],1)
    print("Mac 消息分区与礼物解析自检通过（离线样例）。")
} else if args.contains("--cheer-fixture") {
    // Synthetic body identities, never a live panel or real comments.
    let zone = CGRect(x:0,y:0,width:260,height:134)
    func sample(_ ids: [Int], _ message: String) -> [JSON] {
        var pieces: [Piece] = []
        for (row,id) in ids.enumerated() {
            for (column,text) in ["队员","：",message].enumerated() {
                let box = CGRect(x:8+column*65,y:8+row*41,width:60,height:18)
                pieces.append(Piece(box:box,text:text,image:false,node:NSNumber(value:id*3+column)))
            }
        }
        return rows(pieces,zone,"chat")
    }
    let baseline = sample([4,5,6],"一二加油")
    let history = sample([3,4,5],"一二加油")
    var frames: [[JSON]] = []
    for text in ["一二加油","布布加油！","一二 队加油❤️","[比心] 布 布派 加 油！"] {
        chatWindow = ChatWindow()
        for n in 1...12 { frames.append(sample(Array(max(1,n-2)...n),text)) }
        frames.append(sample([9,10,11],text)) // scroll back
        frames.append(sample([10,11,12],text))
        frames.append(sample([30,31,32],text)) // rebuild
        frames.append(sample([32,33,34],text)) // two new lines
    }
    emit(["frames":frames,"baseline":baseline,"history":history,"jump":sample([50],"小熊跳一下"),"other":sample([51],"一二加油怎么算")])
} else if args.contains("--gift-window-fixture") {
    // Synthetic fixture only. No AX, screenshot or network access.
    func make(_ sender:String,_ name:String,_ count:Int=1) -> Gift {
        Gift(sender:sender,name:name,count:count,y:0)
    }
    let h=make("测试甲","小心心"), d=make("测试甲","大啤酒"), w=make("测试甲","抖音")
    let r=make("测试乙","玫瑰"), x=make("测试乙","小心心",2), f=make("测试乙","鲜花",2)
    let combo=make("测试甲","小心心",3)
    func frames(_ samples:[[Gift]]) -> [[[String:Any]]] {
        var window=GiftWindow()
        return samples.map { window.observe($0) }
    }
    let history=[[d,h,w],[w,h,h],[h,h,r],[h,r,x],[r,x,f]]
    let first:[[Gift]]=[[],[h,d,h]] + history + [[r,x,f]]
    let again=history + [[x,f,h],[x,f,h],[x,f,combo],[x,f,combo]]
    let jump=[[r,x,f],[d,h,w],[w,h,h],[w,h,h],[w,h,h],[r,x,f],[x,f,h],[x,f,combo]]
    let back=[[r,x,f],[r,x],[],[r,x,f],[x,f],[r,x,f],[r,x,f,h],[r,x,f,h]]
    let b=make("测试乙","小心心"), c=make("测试丙","小心心"), c2=make("测试丙","小心心",2)
    let b3=make("测试乙","小心心",3)
    let gap:[[Gift]]=[[],[h],[],[b],[b],[b],[b,c],[b,c],[b,c2],[b3,c2],[b3,c2]]
    var window=GiftWindow()
    let gapFrames=gap.map { fixtureFrame(&window,$0) }
    emit(["normal":frames(first+again),"jump":frames(jump),"back":frames(back),"gapFrames":gapFrames])
} else if args.contains("--vision-fixture") {
    _ = NSScreen.main
    let tokens = try recognizeGiftText(fixture())
    var sample = GiftMerger()
    _ = sample.combine([],[])
    let first = sample.combine([],visionGifts(tokens))
    let next = sample.combine([],visionGifts(tokens))
    emit(["initial":first.map { $0.row }, "rows":next.map { $0.row }])
} else if args.contains("--gift-health") {
    let frame = readPanel()
    let keys: Set<String> = ["connected","reason","giftMs","axGifts","visualGifts","emptyGiftPane"]
    var info = frame.filter { keys.contains($0.key) }
    info["enabled"] = FileManager.default.fileExists(atPath:visionOptIn)
    info["permission"] = CGPreflightScreenCaptureAccess()
    emit(info)
} else if args.count == 3, args[1] == "--pipe", let parent = Int32(args[2]) {
    while getppid() == parent {
        autoreleasepool {
            let start = ProcessInfo.processInfo.systemUptime
            let frame = readPanel()
            let ms = Int((ProcessInfo.processInfo.systemUptime-start)*1000)
            let result = giftWindow.publish(frame,elapsed:ms)
            if result["connected"] as? Bool != true {
                visionAvailable = nil
                merger = GiftMerger()
            }
            emit(result)
        }
        Thread.sleep(forTimeInterval:learned == nil ? 2 : 0.65)
    }
}

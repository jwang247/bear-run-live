// Read-only routing and process metadata. No audio capture or UI interaction.
import AppKit
import CoreAudio
import Darwin
import Foundation
func query<T>(_ id:UInt32,_ key:UInt32, _ initial:T)->T? {
    var data = initial
    var addr=AudioObjectPropertyAddress(mSelector:key,mScope:kAudioObjectPropertyScopeGlobal,mElement:kAudioObjectPropertyElementMain)
    var size=UInt32(MemoryLayout<T>.size)
    let status=withUnsafeMutablePointer(to:&data){AudioObjectGetPropertyData(id,&addr,0,nil,&size,$0)}
    return status==0 ? data : nil
}
func list(_ id:UInt32, _ key:UInt32, _ scope:UInt32=kAudioObjectPropertyScopeGlobal)->[UInt32] {
    var addr=AudioObjectPropertyAddress(mSelector:key,mScope:scope,mElement:kAudioObjectPropertyElementMain)
    var size:UInt32=0
    guard AudioObjectGetPropertyDataSize(id,&addr,0,nil,&size)==0,size>0 else{return []}
    var items=[UInt32](repeating:0,count:Int(size)/4)
    guard AudioObjectGetPropertyData(id,&addr,0,nil,&size,&items)==0 else{return []}
    return Array(items.prefix(Int(size)/MemoryLayout<UInt32>.size))
}

// MediaSDK_Server can have no Core Audio bundle identifier. Require both a
// matching parent chain and executable paths within the same running app.
func belongsToMate(_ pid: pid_t, _ app: NSRunningApplication) -> Bool {
    guard pid > 1, !app.isTerminated,
          let root = app.bundleURL?.resolvingSymlinksInPath(),
          let main = app.executableURL?.resolvingSymlinksInPath(),
          main.path.hasPrefix(root.path + "/") else { return false }
    var current = pid
    for _ in 0..<12 {
        var path = [CChar](repeating: 0, count: 4 * Int(MAXPATHLEN))
        guard proc_pidpath(current, &path, UInt32(path.count)) > 0 else { return false }
        let exe = URL(fileURLWithPath: String(cString: path)).resolvingSymlinksInPath()
        if current == app.processIdentifier { return exe.path == main.path }
        guard exe.path.hasPrefix(root.path + "/") else { return false }
        var info = proc_bsdinfo()
        let size = Int32(MemoryLayout<proc_bsdinfo>.size)
        guard proc_pidinfo(current, PROC_PIDTBSDINFO, 0, &info, size) == size,
              let parent = pid_t(exactly: info.pbi_ppid), parent > 1 else { return false }
        current = parent
    }
    return false
}

if #available(macOS 14.2, *) {
    let sys=AudioObjectID(kAudioObjectSystemObject)
    let devices=list(sys,kAudioHardwarePropertyDevices)
    let bh=devices.filter{(query($0,kAudioObjectPropertyName,"" as CFString) as String?)=="BlackHole 2ch"}
    guard bh.count == 1 else { print("missing"); exit(0) }
    let virtual=bh[0]
    let apps = NSRunningApplication.runningApplications(withBundleIdentifier:"com.bytedance.webcastmate.mac")
    var seen=false, linked=false, other=false
    for obj in list(sys,kAudioHardwarePropertyProcessObjectList) {
        guard let pid = query(obj,kAudioProcessPropertyPID,pid_t(0)),
              apps.contains(where: { belongsToMate(pid, $0) }) else {continue}
        seen=true
        guard query(obj,kAudioProcessPropertyIsRunningInput,UInt32(0))==1 else {continue}
        let ins=list(obj,kAudioProcessPropertyDevices,kAudioObjectPropertyScopeInput).filter {
            !list($0,kAudioDevicePropertyStreams,kAudioObjectPropertyScopeInput).isEmpty
        }
        linked = linked || ins.contains(virtual)
        other = other || ins.isEmpty || ins.contains(where: {$0 != virtual})
    }
    if linked { print(other ? "multiple" : "linked") }
    else if other { print("other") }
    else { print(seen ? "idle" : "unknown") }
} else {
    print("unsupported")
}

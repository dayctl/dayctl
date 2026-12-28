import AppKit
import ApplicationServices

func windows(of pid: pid_t) -> [(id: CGWindowID, title: String, frame: CGRect)] {
    let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly], kCGNullWindowID) as? [[String: Any]]
    return (list ?? []).compactMap { info in
        guard info[kCGWindowOwnerPID as String] as? pid_t == pid,
              let id = info[kCGWindowNumber as String] as? CGWindowID,
              let bounds = info[kCGWindowBounds as String] as? NSDictionary,
              let frame = CGRect(dictionaryRepresentation: bounds),
              frame.width > 200, frame.height > 100
        else { return nil }
        return (id, info[kCGWindowName as String] as? String ?? "", frame)
    }
}

private func element(_ parent: AXUIElement, _ attribute: String) -> [AXUIElement] {
    var value: CFTypeRef?
    AXUIElementCopyAttributeValue(parent, attribute as CFString, &value)
    if let list = value as? [AXUIElement] { return list }
    if let value, CFGetTypeID(value) == AXUIElementGetTypeID() { return [value as! AXUIElement] }
    return []
}

func resizeFrontWindow(of pid: pid_t, to size: CGSize, at origin: CGPoint) {
    let app = AXUIElementCreateApplication(pid)
    guard let window = element(app, kAXFocusedWindowAttribute).first
        ?? element(app, kAXWindowsAttribute).first else { return }
    var point = origin
    var extent = size
    AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &point)!)
    AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &extent)!)
}

func pressMenuBarItem(of pid: pid_t) {
    let app = AXUIElementCreateApplication(pid)
    guard let bar = element(app, "AXExtrasMenuBar").first,
          let item = element(bar, kAXChildrenAttribute).first else { return }
    AXUIElementPerformAction(item, kAXPressAction as CFString)
}

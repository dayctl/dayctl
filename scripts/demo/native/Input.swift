import AppKit

private let codes: [Character: CGKeyCode] = [
    "a": 0, "s": 1, "d": 2, "f": 3, "h": 4, "g": 5, "z": 6, "x": 7, "c": 8, "v": 9, "b": 11,
    "q": 12, "w": 13, "e": 14, "r": 15, "y": 16, "t": 17, "1": 18, "2": 19, "3": 20, "4": 21,
    "6": 22, "5": 23, "9": 25, "7": 26, "8": 28, "0": 29, "o": 31, "u": 32, "i": 34, "p": 35,
    "l": 37, "j": 38, "k": 40, "n": 45, "m": 46, ",": 43, ".": 47, "/": 44, ":": 41, " ": 49,
]
private let named: [String: (CGKeyCode, String)] = [
    "return": (36, "⏎"), "escape": (53, "esc"), "tab": (48, "⇥"), "space": (49, "space"),
]

func post(_ pid: pid_t, _ combo: String) -> String {
    var parts = combo.split(separator: "+").map(String.init)
    let key = parts.removeLast()
    var flags: CGEventFlags = []
    var label = ""
    for part in parts {
        if part == "cmd" { flags.insert(.maskCommand); label += "⌘" }
        if part == "shift" { flags.insert(.maskShift); label += "⇧" }
    }
    let special = named[key]
    let lower = Character(key.lowercased().first.map(String.init) ?? " ")
    let code = special?.0 ?? codes[lower] ?? 0
    for down in [true, false] {
        guard let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down) else { continue }
        event.flags = flags
        if special == nil {
            let units = Array(key.utf16)
            event.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
        }
        event.postToPid(pid)
        usleep(12_000)
    }
    if let special { return label + special.1 }
    return label + (flags.contains(.maskCommand) ? key.uppercased() : key)
}

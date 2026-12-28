import AppKit

func capture(_ id: CGWindowID, to url: URL) throws {
    let process = try Process.run(
        URL(filePath: "/usr/sbin/screencapture"),
        arguments: ["-x", "-o", "-l", String(id), url.path]
    )
    process.waitUntilExit()
}

_ = NSApplication.shared
let arguments = Array(CommandLine.arguments.dropFirst())
let command = arguments.first ?? ""

if command == "compose", arguments.count == 3 {
    try await compose(work: URL(filePath: arguments[1]), root: URL(filePath: arguments[2]))
    exit(0)
}
if command == "frames", arguments.count == 7 {
    let times = stride(from: Double(arguments[3])!, to: Double(arguments[4])!, by: 1 / Double(arguments[5])!)
    try await extractFrames(
        movie: URL(filePath: arguments[1]), to: URL(filePath: arguments[2]),
        times: Array(times), width: CGFloat(Double(arguments[6])!)
    )
    exit(0)
}
guard arguments.count >= 2, let pid = pid_t(arguments[1]) else {
    print("usage: demo windows|size|keys|text|agenda|shot|record <pid> ... | compose <work> <root> | frames <movie> <dir> <from> <to> <fps> <width>")
    exit(2)
}
NSRunningApplication(processIdentifier: pid)?.activate()
usleep(300_000)

switch command {
case "windows":
    for window in windows(of: pid) { print(window.id, window.title, window.frame) }
case "size":
    let screen = NSScreen.screens.max { $0.backingScaleFactor < $1.backingScaleFactor }!
    let top = NSScreen.screens[0].frame.height - screen.frame.maxY
    resizeFrontWindow(of: pid, to: CGSize(width: 1440, height: 900), at: CGPoint(x: screen.frame.minX + 200, y: top + 120))
case "keys":
    for combo in arguments.dropFirst(2) { _ = post(pid, combo); usleep(350_000) }
case "text":
    for character in arguments[2] { _ = post(pid, character == " " ? "space" : String(character)); usleep(40_000) }
case "agenda":
    pressMenuBarItem(of: pid)
case "shot":
    let wanted = arguments.count > 3 ? arguments[3] : ""
    let found = windows(of: pid).filter { wanted.isEmpty || $0.title.contains(wanted) }
    let pick = wanted == "popover" ? windows(of: pid).min { $0.frame.width < $1.frame.width } : found.max { $0.frame.width < $1.frame.width }
    if let pick { try capture(pick.id, to: URL(filePath: arguments[2])) }
case "record":
    let work = URL(filePath: arguments[2])
    guard let window = windows(of: pid).max(by: { $0.frame.width < $1.frame.width }) else { exit(1) }
    let raw = work.appending(path: "raw.mov")
    try? FileManager.default.removeItem(at: raw)
    let recorder = Recorder()
    try await recorder.start(window: window.id, to: raw)
    var performer = Performer(pid: pid, origin: recorder.startedAt, work: work)
    try await performer.perform()
    try await recorder.stop()
    try JSONEncoder().encode(performer.cues).write(to: work.appending(path: "cues.json"))
default:
    exit(2)
}
exit(0)

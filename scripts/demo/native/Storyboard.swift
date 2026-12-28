import AppKit

struct Cue: Codable {
    let time: Double
    var keys: String?
    var still: String?
    var duration: Double?
}

struct Performer {
    let pid: pid_t
    let origin: Double
    let work: URL
    var cues: [Cue] = []

    mutating func wait(_ seconds: Double) async throws {
        try await Task.sleep(for: .seconds(seconds))
    }

    mutating func press(_ combos: String, gap: Double = 0.6) async throws {
        for combo in combos.split(separator: " ") {
            let time = CACurrentMediaTime() - origin
            cues.append(Cue(time: time, keys: post(pid, String(combo))))
            try await wait(gap)
        }
    }

    mutating func type(_ text: String) async throws {
        for character in text {
            _ = post(pid, character == " " ? "space" : String(character))
            try await wait(0.05)
        }
        cues.append(Cue(time: CACurrentMediaTime() - origin, keys: "“\(text)”"))
        try await wait(0.5)
    }

    mutating func agenda(_ seconds: Double) async throws {
        let opened = CACurrentMediaTime() - origin
        pressMenuBarItem(of: pid)
        try await wait(1)
        guard let popover = windows(of: pid).min(by: { $0.frame.width < $1.frame.width }) else { return }
        let still = work.appending(path: "agenda.png")
        try capture(popover.id, to: still)
        cues.append(Cue(time: opened, still: still.path, duration: seconds + 1))
        try await wait(seconds - 0.8)
        pressMenuBarItem(of: pid)
        try await wait(0.8)
    }

    mutating func command(_ line: String, settle: Double) async throws {
        try await press(":", gap: 0.25)
        try await type(line)
        try await press("return", gap: settle)
    }

    mutating func perform() async throws {
        try await wait(2)
        try await press("d", gap: 1.6)
        try await press("m", gap: 1.8)
        try await press("w", gap: 1.2)
        try await press("l l l h j j k", gap: 0.45)
        try await wait(0.5)
        try await press("0 1 0 j", gap: 0.35)
        try await press("v j j", gap: 0.6)
        try await press("a", gap: 0.9)
        try await type("Focus time")
        try await press("return", gap: 1.6)
        try await press("return", gap: 1.1)
        try await press("escape", gap: 0.4)
        try await command("move friday 11:00", settle: 2)
        try await press("cmd+k", gap: 1)
        try await type("month")
        try await wait(0.7)
        try await press("escape", gap: 0.6)
        for theme in ["dark", "dracula", "default", "light"] {
            try await command("theme \(theme)", settle: 1)
        }
        try await agenda(3)
        try await wait(2)
    }
}

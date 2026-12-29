import AppKit

struct Cue: Codable {
    let time: Double
    let keys: String
}

private func keysToEarlyAfternoon() -> String {
    let now = Calendar.current.dateComponents([.hour, .minute], from: Date())
    let nextSlot = (now.hour! * 60 + now.minute! + 14) / 15
    let distance = nextSlot - 51
    let count = String(abs(distance)).map(String.init).joined(separator: " ")
    return distance == 0 ? "k" : "\(count) \(distance > 0 ? "k" : "j")"
}

struct Performer {
    let pid: pid_t
    let origin: Double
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

    mutating func command(_ line: String, settle: Double) async throws {
        try await press(":", gap: 0.25)
        try await type(line)
        try await press("return", gap: settle)
    }

    mutating func perform() async throws {
        try await wait(1.5)
        try await press("cmd+2", gap: 1.2)
        try await press("g t", gap: 0.5)
        try await press("j j k", gap: 0.45)
        try await press("a", gap: 0.6)
        try await type("Send slides to Nora @work #email ")
        try await wait(0.4)
        try await press("return", gap: 0.8)
        try await press("escape", gap: 0.8)
        try await press("P", gap: 1.6)
        try await press("l l", gap: 0.45)
        try await press(keysToEarlyAfternoon(), gap: 0.3)
        try await wait(0.6)
        try await press("J J", gap: 0.6)
        try await press("return", gap: 1.6)
        try await press("P", gap: 0.8)
        try await press("k k", gap: 0.45)
        try await press("return", gap: 1.6)
        try await press("space", gap: 1.8)
        try await press("cmd+2", gap: 1.4)
        try await command("theme dark", settle: 1.4)
        try await press("cmd+1", gap: 2)
    }
}

import AppKit

private let ink = NSColor(srgbRed: 0.086, green: 0.086, blue: 0.078, alpha: 1)
private let paper = NSColor(srgbRed: 0.93, green: 0.93, blue: 0.92, alpha: 1)

private func text(_ string: String, _ size: CGFloat, _ weight: NSFont.Weight, _ color: NSColor) -> NSAttributedString {
    NSAttributedString(string: string, attributes: [
        .font: NSFont.systemFont(ofSize: size, weight: weight), .foregroundColor: color,
    ])
}

private func centered(_ string: NSAttributedString, x: CGFloat, y: CGFloat) {
    string.draw(at: CGPoint(x: x - string.size().width / 2, y: y))
}

struct Scene {
    let cues: [Cue]
    let icon: NSImage

    func draw(frame: CGImage?, at time: Double, end: Double, in size: CGSize) {
        paper.setFill()
        NSRect(origin: .zero, size: size).fill()
        if let frame {
            let still = cues.first { $0.still != nil && time >= $0.time && time < $0.time + $0.duration! }
            if let still, let image = NSImage(contentsOfFile: still.still!) {
                popover(image, in: size)
            } else {
                window(NSImage(cgImage: frame, size: .zero), in: size)
            }
        }
        keys(at: time, in: size)
        if time < 0 { card(alpha: min(1, -time / 0.4), url: nil, in: size) }
        if time > end { card(alpha: min(1, (time - end) / 0.4), url: "dayctl.github.io/web", in: size) }
    }

    private func window(_ image: NSImage, in size: CGSize) {
        let height = size.height - 220
        let width = height * 1.6
        let rect = NSRect(x: (size.width - width) / 2, y: 170, width: width, height: height)
        let outline = NSBezierPath(roundedRect: rect, xRadius: 24, yRadius: 24)
        shadow {
            NSColor.white.setFill()
            outline.fill()
        }
        NSGraphicsContext.saveGraphicsState()
        outline.addClip()
        image.draw(in: rect)
        NSGraphicsContext.restoreGraphicsState()
    }

    private func popover(_ image: NSImage, in size: CGSize) {
        let pixels = image.representations[0]
        let height = min(size.height - 260, CGFloat(pixels.pixelsHigh) * 1.4)
        let width = height * CGFloat(pixels.pixelsWide) / CGFloat(pixels.pixelsHigh)
        let rect = NSRect(x: (size.width - width) / 2, y: (size.height - height) / 2 + 60, width: width, height: height)
        shadow { image.draw(in: rect) }
    }

    private func shadow(_ drawing: () -> Void) {
        NSGraphicsContext.saveGraphicsState()
        let shadow = NSShadow()
        shadow.shadowColor = .black.withAlphaComponent(0.22)
        shadow.shadowBlurRadius = 60
        shadow.shadowOffset = CGSize(width: 0, height: -20)
        shadow.set()
        drawing()
        NSGraphicsContext.restoreGraphicsState()
    }

    private func keys(at time: Double, in size: CGSize) {
        let recent = cues.filter { $0.keys != nil && $0.time <= time && time - $0.time < 1.4 }.suffix(6)
        let labels = recent.map { text($0.keys!, 40, .semibold, .white) }
        let widths = labels.map { max(84, $0.size().width + 48) }
        var x = (size.width - widths.reduce(0, +) - CGFloat(max(0, widths.count - 1)) * 14) / 2
        for (label, width) in zip(labels, widths) {
            ink.setFill()
            NSBezierPath(roundedRect: NSRect(x: x, y: 44, width: width, height: 84), xRadius: 16, yRadius: 16).fill()
            centered(label, x: x + width / 2, y: 62)
            x += width + 14
        }
    }

    private func card(alpha: Double, url: String?, in size: CGSize) {
        NSGraphicsContext.current!.cgContext.setAlpha(alpha)
        ink.setFill()
        NSRect(origin: .zero, size: size).fill()
        let middle = size.width / 2
        icon.draw(in: NSRect(x: middle - 140, y: 800, width: 280, height: 280))
        centered(text("dayctl", 132, .semibold, .white), x: middle, y: 590)
        centered(text("run your own day.", 52, .regular, .white.withAlphaComponent(0.65)), x: middle, y: 490)
        if let url { centered(text(url, 44, .medium, NSColor(srgbRed: 0.99, green: 0.79, blue: 0.19, alpha: 1)), x: middle, y: 320) }
        NSGraphicsContext.current!.cgContext.setAlpha(1)
    }
}

import AVFoundation
import AppKit

func extractFrames(movie: URL, to folder: URL, times: [Double], width: CGFloat) async throws {
    let generator = AVAssetImageGenerator(asset: AVURLAsset(url: movie))
    generator.maximumSize = CGSize(width: width, height: width)
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = .zero
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    for (index, time) in times.enumerated() {
        let image = try await generator.image(at: CMTime(seconds: time, preferredTimescale: 600)).image
        let data = NSBitmapImageRep(cgImage: image).representation(using: .png, properties: [:])!
        try data.write(to: folder.appending(path: String(format: "%03d.png", index)))
    }
}

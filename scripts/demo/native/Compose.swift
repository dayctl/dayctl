import AVFoundation
import AppKit

private let size = CGSize(width: 2560, height: 1440)
private let rate = 30
private let intro = 2.5
private let outro = 3.5

func compose(work: URL, root: URL) async throws {
    let cues = try JSONDecoder().decode([Cue].self, from: Data(contentsOf: work.appending(path: "cues.json")))
    let footage = try await Footage(url: work.appending(path: "raw.mov"))
    let icon = NSImage(contentsOf: root.appending(path: "assets/branding/app-icon.png"))!
    let scene = Scene(cues: cues, icon: icon)
    let movie = work.appending(path: "dayctl-demo.mp4")
    try? FileManager.default.removeItem(at: movie)

    let writer = try AVAssetWriter(outputURL: movie, fileType: .mp4)
    let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
        AVVideoCodecKey: AVVideoCodecType.h264,
        AVVideoWidthKey: size.width,
        AVVideoHeightKey: size.height,
        AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: 6_000_000],
    ])
    let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferWidthKey as String: size.width,
        kCVPixelBufferHeightKey as String: size.height,
    ])
    writer.add(input)
    writer.startWriting()
    writer.startSession(atSourceTime: .zero)

    let total = intro + footage.duration + outro
    for index in 0..<Int(total * Double(rate)) {
        let time = Double(index) / Double(rate)
        while !input.isReadyForMoreMediaData { try await Task.sleep(for: .milliseconds(4)) }
        var buffer: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(nil, adaptor.pixelBufferPool!, &buffer)
        guard let buffer else { continue }
        CVPixelBufferLockBaseAddress(buffer, [])
        let context = CGContext(
            data: CVPixelBufferGetBaseAddress(buffer), width: Int(size.width), height: Int(size.height),
            bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
            space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue
        )!
        NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
        let local = time - intro
        scene.draw(frame: footage.frame(at: max(0, min(local, footage.duration))), at: local, end: footage.duration, in: size)
        CVPixelBufferUnlockBaseAddress(buffer, [])
        adaptor.append(buffer, withPresentationTime: CMTime(value: CMTimeValue(index), timescale: CMTimeScale(rate)))
    }
    input.markAsFinished()
    await writer.finishWriting()
    print("wrote", movie.path, String(format: "%.1fs", total))
}

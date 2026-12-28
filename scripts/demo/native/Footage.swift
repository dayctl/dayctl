import AVFoundation
import CoreImage

final class Footage {
    let duration: Double
    private let output: AVAssetReaderTrackOutput
    private let reader: AVAssetReader
    private let images = CIContext()
    private var current: CGImage?
    private var upcoming: (time: Double, buffer: CVPixelBuffer)?
    private var first: Double?

    init(url: URL) async throws {
        let asset = AVURLAsset(url: url)
        duration = try await asset.load(.duration).seconds
        let track = try await asset.loadTracks(withMediaType: .video)[0]
        reader = try AVAssetReader(asset: asset)
        output = AVAssetReaderTrackOutput(track: track, outputSettings: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        ])
        reader.add(output)
        reader.startReading()
        advance()
    }

    private func advance() {
        upcoming = nil
        guard let sample = output.copyNextSampleBuffer(), let buffer = CMSampleBufferGetImageBuffer(sample)
        else { return }
        let stamp = CMSampleBufferGetPresentationTimeStamp(sample).seconds
        first = first ?? stamp
        upcoming = (stamp - first!, buffer)
    }

    func frame(at time: Double) -> CGImage? {
        while let next = upcoming, next.time <= time || current == nil {
            let image = CIImage(cvPixelBuffer: next.buffer)
            current = images.createCGImage(image, from: image.extent)
            advance()
        }
        return current
    }
}

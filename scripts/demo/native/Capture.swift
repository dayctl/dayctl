import AVFoundation
import ScreenCaptureKit

final class Recorder: NSObject, SCStreamOutput, @unchecked Sendable {
    private var stream: SCStream?
    private var writer: AVAssetWriter?
    private var input: AVAssetWriterInput?
    private let queue = DispatchQueue(label: "dayctl.capture")
    private(set) var startedAt: Double = 0

    func start(window id: CGWindowID, to url: URL) async throws {
        let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
        guard let window = content.windows.first(where: { $0.windowID == id }) else {
            throw CocoaError(.fileNoSuchFile)
        }
        guard let display = content.displays.first(where: { $0.frame.intersects(window.frame) }),
              let app = window.owningApplication
        else { throw CocoaError(.fileNoSuchFile) }
        let others = content.applications.filter { $0.processID != app.processID }
        let filter = SCContentFilter(display: display, excludingApplications: others, exceptingWindows: [])
        let configuration = SCStreamConfiguration()
        configuration.sourceRect = window.frame.offsetBy(dx: -display.frame.minX, dy: -display.frame.minY)
        configuration.backgroundColor = .clear
        configuration.width = Int(window.frame.width) * 2
        configuration.height = Int(window.frame.height) * 2
        configuration.showsCursor = false
        configuration.minimumFrameInterval = CMTime(value: 1, timescale: 30)
        writer = try AVAssetWriter(outputURL: url, fileType: .mov)
        input = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: configuration.width,
            AVVideoHeightKey: configuration.height,
        ])
        input!.expectsMediaDataInRealTime = true
        writer!.add(input!)
        writer!.startWriting()
        configuration.pixelFormat = kCVPixelFormatType_32BGRA
        let stream = SCStream(filter: filter, configuration: configuration, delegate: nil)
        try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: queue)
        try await stream.startCapture()
        self.stream = stream
        while queue.sync(execute: { startedAt }) == 0 { try await Task.sleep(for: .milliseconds(20)) }
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
        guard CMSampleBufferGetImageBuffer(sample) != nil, let writer, let input else { return }
        if startedAt == 0 {
            startedAt = sample.presentationTimeStamp.seconds
            writer.startSession(atSourceTime: sample.presentationTimeStamp)
        }
        if input.isReadyForMoreMediaData { input.append(sample) }
    }

    func stop() async throws {
        try await stream?.stopCapture()
        let end = CMClockGetTime(CMClockGetHostTimeClock())
        queue.sync {
            input?.markAsFinished()
            writer?.endSession(atSourceTime: end)
        }
        await writer?.finishWriting()
    }
}

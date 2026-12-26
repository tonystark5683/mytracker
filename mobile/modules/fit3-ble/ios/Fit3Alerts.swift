import AVFoundation
import CallKit
import Foundation

/// Cycle 5 alerts on the native side: incoming-call detection (CallKit) and the optional
/// silent-audio keep-alive (D-064). Approach from GokulArumugam/Fit3Bridge (GPL-3.0) CallMonitor
/// and KeepAlive. iOS doesn't tell apps who is calling; the observer only fires while the app runs.
final class Fit3CallMonitor: NSObject, CXCallObserverDelegate {
  private let observer = CXCallObserver()
  private var ringing: UUID?
  private var answered: Set<UUID> = []
  private let emit: (String) -> Void
  /// Turning alerts on or off forgets any half-seen call, so a stale "ringing" can't block later calls.
  var enabled = false {
    didSet {
      ringing = nil
      answered = []
    }
  }

  init(emit: @escaping (String) -> Void) {
    self.emit = emit
    super.init()
    observer.setDelegate(self, queue: DispatchQueue.main)
  }

  /// Always tracks the call (BUG-007); only telling JavaScript depends on `enabled`.
  func callObserver(_ callObserver: CXCallObserver, callChanged call: CXCall) {
    if !call.isOutgoing && !call.hasConnected && !call.hasEnded {
      if ringing == nil {
        ringing = call.uuid
        if enabled { emit("ringing") }
      }
      return
    }
    guard call.uuid == ringing else { return }
    if call.hasConnected && !call.hasEnded {
      answered.insert(call.uuid)
      if enabled { emit("answered") }
    } else if call.hasEnded {
      let wasAnswered = answered.remove(call.uuid) != nil
      ringing = nil
      if enabled { emit(wasAnswered ? "ended" : "missed") }
    }
  }
}

/// Keeps the app running in the background by playing silence (audio background mode).
/// Costs some battery; off by default, switched in Settings. Not App Store material (fine sideloaded).
final class Fit3KeepAlive {
  private var player: AVAudioPlayer?
  private var observers: [NSObjectProtocol] = []

  var isOn: Bool { player != nil }

  func start() {
    guard player == nil else { return }
    do {
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
      try session.setActive(true)
      let p = try AVAudioPlayer(data: Fit3KeepAlive.silentWav())
      p.numberOfLoops = -1
      p.volume = 0
      p.play()
      player = p
      let center = NotificationCenter.default
      observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
        let type = (note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt).flatMap(AVAudioSession.InterruptionType.init)
        if type == .ended { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self?.player?.play() } }
      })
      observers.append(center.addObserver(forName: AVAudioSession.mediaServicesWereResetNotification, object: nil, queue: .main) { [weak self] _ in
        self?.stop()
        self?.start()
      })
    } catch {
      stop()
    }
  }

  func stop() {
    player?.stop()
    player = nil
    observers.forEach { NotificationCenter.default.removeObserver($0) }
    observers = []
    try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
  }

  /// One second of 8 kHz, 16-bit mono silence as a WAV file.
  static func silentWav() -> Data {
    let samples = 8000
    let dataBytes = samples * 2
    var d = Data()
    func u32(_ v: UInt32) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 4)) }
    func u16(_ v: UInt16) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 2)) }
    d.append("RIFF".data(using: .ascii)!); u32(UInt32(36 + dataBytes))
    d.append("WAVEfmt ".data(using: .ascii)!); u32(16); u16(1); u16(1); u32(8000); u32(16000); u16(2); u16(16)
    d.append("data".data(using: .ascii)!); u32(UInt32(dataBytes))
    d.append(Data(count: dataBytes))
    return d
  }
}

/// Shortcuts → app: the "Send to band" App Intent (in the app target, added by
/// plugins/with-send-to-band-intent.js) first saves the request under this UserDefaults key, then
/// posts this notification. Saving first means nothing is lost if the module or JavaScript isn't
/// running yet (BUG-007). Both sides touch the key only on the main thread.
let fit3SendToBandNotification = Notification.Name("MyTrackerSendToBand")
let fit3PendingShortcutsKey = "MyTrackerPendingShortcuts"

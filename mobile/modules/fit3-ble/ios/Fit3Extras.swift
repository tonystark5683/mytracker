import AudioToolbox
import AVFoundation
import Foundation

/// Cycle 8: Find my phone (the band asks the iPhone to ring, D-106) and the music experiment
/// (the band's music buttons control whatever plays on the iPhone, D-108).

/// Rings the iPhone loudly (media audio, so the silent switch doesn't mute it) and vibrates, until
/// stop() or 60 s. Shares the audio session with the silent keep-alive (Fit3KeepAlive).
final class Fit3PhoneRinger {
  private var player: AVAudioPlayer?
  private var vibrate: Timer?
  private var limit: Timer?
  /// Whether the keep-alive owns the audio session (then stopping must not deactivate it).
  var keepAliveOn: () -> Bool = { false }
  var onStopped: () -> Void = {}

  var isRinging: Bool { player != nil }

  func start() {
    guard player == nil else { return }
    do {
      let session = AVAudioSession.sharedInstance()
      try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
      try session.setActive(true)
      let p = try AVAudioPlayer(data: Fit3PhoneRinger.beepWav())
      p.numberOfLoops = -1
      p.volume = 1
      p.play()
      player = p
    } catch {
      NSLog("MyTracker ringer: \(error)")
    }
    AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
    vibrate = Timer.scheduledTimer(withTimeInterval: 1.5, repeats: true) { _ in
      AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)
    }
    limit = Timer.scheduledTimer(withTimeInterval: 60, repeats: false) { [weak self] _ in self?.stop() }
  }

  func stop() {
    let was = player != nil || vibrate != nil
    player?.stop()
    player = nil
    vibrate?.invalidate()
    vibrate = nil
    limit?.invalidate()
    limit = nil
    if !keepAliveOn() {
      try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
    }
    if was { onStopped() }
  }

  /// Two seconds: three short 1.4 kHz beeps, then quiet. 16 kHz, 16-bit mono WAV.
  static func beepWav() -> Data {
    let rate = 16_000
    let total = rate * 2
    var samples = [Int16](repeating: 0, count: total)
    for beep in 0..<3 {
      let start = beep * rate / 4
      for i in 0..<(rate / 6) {
        let fade = min(1.0, Double(min(i, rate / 6 - i)) / 160.0) // soft edges, no clicks
        samples[start + i] = Int16(sin(2 * Double.pi * 1400 * Double(i) / Double(rate)) * 30_000 * fade)
      }
    }
    var d = Data()
    func u32(_ v: UInt32) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 4)) }
    func u16(_ v: UInt16) { var x = v.littleEndian; d.append(Data(bytes: &x, count: 2)) }
    let bytes = total * 2
    d.append("RIFF".data(using: .ascii)!); u32(UInt32(36 + bytes))
    d.append("WAVEfmt ".data(using: .ascii)!); u32(16); u16(1); u16(1); u32(UInt32(rate)); u32(UInt32(rate * 2)); u16(2); u16(16)
    d.append("data".data(using: .ascii)!); u32(UInt32(bytes))
    samples.withUnsafeBufferPointer { d.append(Data(buffer: $0)) }
    return d
  }
}

/// The music experiment (D-108): Apple's private MediaRemote framework sends play/pause/next/previous
/// to whatever app is playing (works with a free Apple ID per IphoneRemoteControl's findings; reading
/// the song is blocked). Loaded at run time; if Apple removes it, `available` is false and nothing crashes.
enum Fit3MediaRemote {
  private typealias SendCommand = @convention(c) (UInt32, CFDictionary?) -> Bool

  private static let send: SendCommand? = {
    guard let handle = dlopen("/System/Library/PrivateFrameworks/MediaRemote.framework/MediaRemote", RTLD_NOW),
          let symbol = dlsym(handle, "MRMediaRemoteSendCommand") else { return nil }
    return unsafeBitCast(symbol, to: SendCommand.self)
  }()

  static var available: Bool { send != nil }

  /// MediaRemote command numbers: 0 play, 1 pause, 2 toggle play/pause, 4 next track, 5 previous track.
  /// `true` only means iOS accepted the command; check `otherAudioPlaying` afterwards.
  static func command(_ number: UInt32) -> Bool {
    guard let send else { return false }
    return send(number, nil)
  }

  /// Whether another app is playing audio (public API; the only "now playing" fact iOS gives us).
  static var otherAudioPlaying: Bool { AVAudioSession.sharedInstance().isOtherAudioPlaying }
}

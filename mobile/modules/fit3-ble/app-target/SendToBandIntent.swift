import AppIntents
import Foundation

// "Send to band" Shortcuts action (D-063). Lives in the APP target (Shortcuts only finds App Intents
// there), copied in by plugins/with-send-to-band-intent.js. It hands the request to the Fit3Ble
// module through NotificationCenter; JavaScript sends it to the band. Modelled on
// GokulArumugam/Fit3Bridge SendToBandIntent.swift (GPL-3.0).

enum BandAppKind: String, AppEnum {
  case messages, mail, phone, other

  static let typeDisplayRepresentation: TypeDisplayRepresentation = "App"
  static let caseDisplayRepresentations: [BandAppKind: DisplayRepresentation] = [
    .messages: "Messages", .mail: "Mail", .phone: "Phone", .other: "Other",
  ]
}

struct SendToBandIntent: AppIntent {
  static let title: LocalizedStringResource = "Send to band"
  static let description = IntentDescription("Shows a notification on your Galaxy Fit3 through MyTracker.")
  static let openAppWhenRun = false

  @Parameter(title: "Title")
  var title: String

  @Parameter(title: "Message", default: "")
  var message: String

  @Parameter(title: "App", default: .messages)
  var app: BandAppKind

  static var parameterSummary: some ParameterSummary {
    Summary("Send \(\.$title) and \(\.$message) to band as \(\.$app)")
  }

  @MainActor
  func perform() async throws -> some IntentResult {
    // Save first (the app's module or JavaScript may not be running yet), then announce it.
    let defaults = UserDefaults.standard
    var pending = defaults.array(forKey: "MyTrackerPendingShortcuts") as? [[String: String]] ?? []
    pending.append(["title": title, "message": message, "app": app.rawValue])
    defaults.set(Array(pending.suffix(20)), forKey: "MyTrackerPendingShortcuts")
    NotificationCenter.default.post(
      name: Notification.Name("MyTrackerSendToBand"),
      object: nil,
      userInfo: ["title": title, "message": message, "app": app.rawValue]
    )
    // Give the app a few seconds of background time to write to the band before iOS suspends it.
    try? await Task.sleep(nanoseconds: 4_000_000_000)
    return .result()
  }
}

struct MyTrackerShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: SendToBandIntent(),
      phrases: ["Send to band with \(.applicationName)"],
      shortTitle: "Send to band",
      systemImageName: "applewatch.radiowaves.left.and.right"
    )
  }
}

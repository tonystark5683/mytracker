import CoreBluetooth
import ExpoModulesCore

/// Bluetooth LE transport for the Galaxy Fit3. It only scans, connects and moves raw
/// bytes; all protocol logic is TypeScript (mobile/src/band/protocol, decision D-025).
/// Bytes cross the bridge as lowercase hex strings (frames are at most ~500 bytes).
public class Fit3BleModule: Module {
  private lazy var link = Fit3Link(module: self)
  private lazy var calls = Fit3CallMonitor { [weak self] event in self?.sendEvent("onCall", ["event": event]) }
  private let keepAlive = Fit3KeepAlive()
  private let ringer = Fit3PhoneRinger()
  private var shortcutObserver: NSObjectProtocol?

  public func definition() -> ModuleDefinition {
    Name("Fit3Ble")

    Events("onBluetooth", "onDevice", "onConnection", "onData", "onCall", "onShortcut", "onRinger")

    OnCreate {
      self.ringer.keepAliveOn = { [weak self] in self?.keepAlive.isOn ?? false }
      self.ringer.onStopped = { [weak self] in self?.sendEvent("onRinger", ["ringing": false]) }
      // Create the Bluetooth manager now (not on first use) so iOS can restore it when it relaunches
      // the app for the band (BUG-007).
      self.link.start()
      self.shortcutObserver = NotificationCenter.default.addObserver(forName: fit3SendToBandNotification, object: nil, queue: .main) { [weak self] _ in
        // The request itself is saved in UserDefaults; JavaScript takes it with takeShortcuts().
        self?.sendEvent("onShortcut", [:])
      }
    }

    /// Call alerts on/off (CallKit observer; only while the app runs).
    Function("setCallAlerts") { (on: Bool) in
      DispatchQueue.main.async { self.calls.enabled = on }
    }

    /// Silent-audio keep-alive on/off (D-064).
    Function("setKeepAlive") { (on: Bool) in
      DispatchQueue.main.async { on ? self.keepAlive.start() : self.keepAlive.stop() }
    }

    /// Find my phone (D-106): ring the iPhone loudly until stopped or 60 s.
    Function("ringPhone") { (on: Bool) in
      DispatchQueue.main.async { on ? self.ringer.start() : self.ringer.stop() }
    }

    /// Music experiment (D-108): 0 play, 1 pause, 2 toggle, 4 next, 5 previous. False if not available.
    Function("mediaCommand") { (number: Int) -> Bool in
      Fit3MediaRemote.command(UInt32(max(0, number)))
    }

    Function("mediaRemoteAvailable") { () -> Bool in
      Fit3MediaRemote.available
    }

    Function("otherAudioPlaying") { () -> Bool in
      Fit3MediaRemote.otherAudioPlaying
    }

    /// The band's sound slider (D-110): the iPhone's volume 0…1, and setting it via a hidden MPVolumeView.
    Function("volumeLevel") { () -> Double in
      Double(Fit3Volume.level)
    }

    AsyncFunction("setVolume") { (value: Double, promise: Promise) in
      Fit3Volume.set(Float(value)) { ok in promise.resolve(ok) }
    }.runOnQueue(.main)

    /// Shortcuts requests saved so far; clears them (JS sends each to the band once). Runs on the
    /// main thread, like the App Intent that saves them, so the two never race.
    AsyncFunction("takeShortcuts") { () -> [[String: String]] in
      let defaults = UserDefaults.standard
      let all = defaults.array(forKey: fit3PendingShortcutsKey) as? [[String: String]] ?? []
      defaults.removeObject(forKey: fit3PendingShortcutsKey)
      return all
    }.runOnQueue(.main)

    AsyncFunction("bluetoothState") { () -> String in
      self.link.bluetoothState()
    }

    AsyncFunction("startScan") {
      self.link.startScan()
    }

    AsyncFunction("stopScan") {
      self.link.stopScan()
    }

    AsyncFunction("connect") { (id: String) in
      try self.link.connect(id: id)
    }

    AsyncFunction("disconnect") {
      self.link.disconnect()
    }

    AsyncFunction("write") { (hex: String) in
      try self.link.write(hex: hex)
    }

    OnDestroy {
      self.link.disconnect()
      self.keepAlive.stop()
      self.ringer.stop()
      if let o = self.shortcutObserver { NotificationCenter.default.removeObserver(o) }
    }
  }

  fileprivate func emit(_ name: String, _ body: [String: Any]) {
    sendEvent(name, body)
  }
}

private let serviceUUID = CBUUID(string: "1A1A")
private let notifyUUID = CBUUID(string: "797AE4E9-2E58-4FE8-B48D-B5C79599FB9B")
private let writeUUID = CBUUID(string: "63E30BAD-4206-4596-839F-E47CBF7A4B5D")

internal struct Fit3BleError: Error, CustomStringConvertible {
  let description: String
}

/// All CoreBluetooth work runs on one serial queue.
private final class Fit3Link: NSObject, CBCentralManagerDelegate, CBPeripheralDelegate {
  private weak var module: Fit3BleModule?
  private let queue = DispatchQueue(label: "com.tonystark5683.mytracker.fit3ble")
  private var manager: CBCentralManager?
  private var wantScan = false
  private var seen: [UUID: CBPeripheral] = [:]
  private var peripheral: CBPeripheral?
  private var notifyChar: CBCharacteristic?
  private var writeChar: CBCharacteristic?
  private var outbox: [Data] = []
  /// Set while an old link is being dropped so we can connect again (BUG-011).
  private var reconnectAfterDrop: UUID?
  private var writing = false

  init(module: Fit3BleModule) {
    self.module = module
    super.init()
  }

  /// Create the manager early (module start), so state restoration can work.
  func start() {
    queue.async { _ = self.central() }
  }

  // The manager (and the iOS Bluetooth permission prompt) is created on first use or at start().
  private func central() -> CBCentralManager {
    if let m = manager { return m }
    // A restore identifier lets iOS relaunch the app for the band after it was closed in the background.
    let m = CBCentralManager(delegate: self, queue: queue, options: [CBCentralManagerOptionRestoreIdentifierKey: "MyTrackerFit3Central"])
    manager = m
    return m
  }

  // MARK: - Commands

  func bluetoothState() -> String {
    queue.sync { Fit3Link.name(of: central().state) }
  }

  func startScan() {
    queue.async {
      self.wantScan = true
      self.scanIfReady()
    }
  }

  func stopScan() {
    queue.async {
      self.wantScan = false
      self.manager?.stopScan()
    }
  }

  func connect(id: String) throws {
    guard let uuid = UUID(uuidString: id) else { throw Fit3BleError(description: "Bad device id") }
    queue.async {
      let m = self.central()
      guard let p = self.seen[uuid] ?? m.retrievePeripherals(withIdentifiers: [uuid]).first else {
        self.emit("onConnection", ["state": "failed", "message": "Band not found. Scan again."])
        return
      }
      self.wantScan = false
      m.stopScan()
      // Drop any earlier band first; its late callbacks are ignored by isCurrent().
      if let old = self.peripheral, old.identifier != p.identifier {
        m.cancelPeripheralConnection(old)
      }
      self.reset()
      self.peripheral = p
      p.delegate = self
      self.emit("onConnection", ["state": "connecting"])
      // A link left over from before (e.g. a JavaScript reload in the dev build) gets no new handshake
      // from the band: drop it first and connect again when iOS reports it gone (BUG-011).
      // A pending (.connecting) request is already a new link, so only a live one is dropped.
      if p.state == .connected {
        self.reconnectAfterDrop = p.identifier
        m.cancelPeripheralConnection(p)
      } else {
        self.reconnectAfterDrop = nil
        m.connect(p, options: nil)
      }
    }
  }

  func disconnect() {
    queue.async {
      self.reconnectAfterDrop = nil // the user wants it off: don't reconnect
      if let p = self.peripheral { self.manager?.cancelPeripheralConnection(p) }
    }
  }

  func write(hex: String) throws {
    guard let data = Fit3Link.data(fromHex: hex) else { throw Fit3BleError(description: "Bad hex") }
    queue.async {
      guard self.peripheral != nil, self.writeChar != nil else {
        self.emit("onConnection", ["state": "failed", "message": "Write while not connected"])
        return
      }
      self.outbox.append(data)
      self.pump()
    }
  }

  // MARK: - Scanning

  private func scanIfReady() {
    let m = central()
    guard wantScan, m.state == .poweredOn else { return }
    // Already-connected bands (for example, bonded and connected by iOS) don't advertise.
    for p in m.retrieveConnectedPeripherals(withServices: [serviceUUID]) {
      seen[p.identifier] = p
      emit("onDevice", ["id": p.identifier.uuidString, "name": p.name ?? "Galaxy Fit3", "rssi": 0, "connected": true])
    }
    m.scanForPeripherals(withServices: nil, options: [CBCentralManagerScanOptionAllowDuplicatesKey: false])
  }

  /// iOS relaunched the app for the band (state restoration). The band only sends its handshake on a
  /// new connection, so drop the restored link; the app's auto-reconnect (D-046) connects again.
  func centralManager(_ central: CBCentralManager, willRestoreState dict: [String: Any]) {
    guard let restored = dict[CBCentralManagerRestoredStatePeripheralsKey] as? [CBPeripheral] else { return }
    for p in restored {
      seen[p.identifier] = p
      if p.state == .connected || p.state == .connecting { central.cancelPeripheralConnection(p) }
    }
  }

  func centralManagerDidUpdateState(_ central: CBCentralManager) {
    emit("onBluetooth", ["state": Fit3Link.name(of: central.state)])
    if central.state == .poweredOn {
      scanIfReady()
    } else if peripheral != nil {
      // iOS drops every link here without calling didDisconnectPeripheral.
      reconnectAfterDrop = nil
      reset()
      peripheral = nil
      emit("onConnection", ["state": "disconnected", "message": "Bluetooth is \(Fit3Link.name(of: central.state))"])
    }
  }

  func centralManager(_ central: CBCentralManager, didDiscover peripheral: CBPeripheral,
                      advertisementData: [String: Any], rssi RSSI: NSNumber) {
    let name = (advertisementData[CBAdvertisementDataLocalNameKey] as? String) ?? peripheral.name ?? ""
    let uuids = (advertisementData[CBAdvertisementDataServiceUUIDsKey] as? [CBUUID]) ?? []
    guard name.lowercased().contains("fit3") || uuids.contains(serviceUUID) else { return }
    seen[peripheral.identifier] = peripheral
    emit("onDevice", ["id": peripheral.identifier.uuidString, "name": name.isEmpty ? "Galaxy Fit3" : name,
                      "rssi": RSSI.intValue, "connected": false])
  }

  // MARK: - Connection

  func centralManager(_ central: CBCentralManager, didConnect peripheral: CBPeripheral) {
    guard isCurrent(peripheral) else { return }
    emit("onConnection", ["state": "connected"])
    peripheral.discoverServices([serviceUUID])
  }

  func centralManager(_ central: CBCentralManager, didFailToConnect peripheral: CBPeripheral, error: Error?) {
    guard isCurrent(peripheral) else { return }
    reconnectAfterDrop = nil
    emit("onConnection", ["state": "failed", "message": error?.localizedDescription ?? "Could not connect"])
    reset()
  }

  func centralManager(_ central: CBCentralManager, didDisconnectPeripheral peripheral: CBPeripheral, error: Error?) {
    guard isCurrent(peripheral) else { return }
    if reconnectAfterDrop == peripheral.identifier {
      reconnectAfterDrop = nil
      reset()
      central.connect(peripheral, options: nil)
      return
    }
    var body: [String: Any] = ["state": "disconnected"]
    if let error = error { body["message"] = error.localizedDescription }
    emit("onConnection", body)
    reset()
  }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverServices error: Error?) {
    guard isCurrent(peripheral) else { return }
    guard error == nil, let service = peripheral.services?.first(where: { $0.uuid == serviceUUID }) else {
      fail(peripheral, error?.localizedDescription ?? "Band service 0x1A1A not found")
      return
    }
    peripheral.discoverCharacteristics([notifyUUID, writeUUID], for: service)
  }

  func peripheral(_ peripheral: CBPeripheral, didDiscoverCharacteristicsFor service: CBService, error: Error?) {
    guard isCurrent(peripheral) else { return }
    let chars = service.characteristics ?? []
    notifyChar = chars.first { $0.uuid == notifyUUID }
    writeChar = chars.first { $0.uuid == writeUUID }
    guard error == nil, let notify = notifyChar, writeChar != nil else {
      fail(peripheral, error?.localizedDescription ?? "Band characteristics not found")
      return
    }
    // The band needs bonding: iOS shows its pairing prompt here if not paired yet.
    peripheral.setNotifyValue(true, for: notify)
  }

  func peripheral(_ peripheral: CBPeripheral, didUpdateNotificationStateFor characteristic: CBCharacteristic, error: Error?) {
    guard isCurrent(peripheral), characteristic.uuid == notifyUUID else { return }
    if let error = error {
      fail(peripheral, "Notifications refused: \(error.localizedDescription). Accept the pairing request on the iPhone and the band.")
      return
    }
    emit("onConnection", [
      "state": "ready",
      "maxWriteWithResponse": peripheral.maximumWriteValueLength(for: .withResponse),
      "maxWriteWithoutResponse": peripheral.maximumWriteValueLength(for: .withoutResponse),
    ])
  }

  func peripheral(_ peripheral: CBPeripheral, didUpdateValueFor characteristic: CBCharacteristic, error: Error?) {
    guard isCurrent(peripheral), characteristic.uuid == notifyUUID, error == nil,
          let value = characteristic.value else { return }
    emit("onData", ["hex": Fit3Link.hex(value)])
  }

  // MARK: - Writing (in order, one at a time)

  private func pump() {
    guard !writing, let p = peripheral, let w = writeChar, !outbox.isEmpty else { return }
    let type: CBCharacteristicWriteType = w.properties.contains(.write) ? .withResponse : .withoutResponse
    let limit = p.maximumWriteValueLength(for: type)
    if let next = outbox.first, next.count > limit {
      emit("onConnection", ["state": "write-error", "message": "Frame of \(next.count) B is over the \(limit) B write limit"])
    }
    if w.properties.contains(.write) {
      writing = true
      p.writeValue(outbox.removeFirst(), for: w, type: .withResponse)
    } else if p.canSendWriteWithoutResponse {
      p.writeValue(outbox.removeFirst(), for: w, type: .withoutResponse)
      pump()
    }
  }

  func peripheral(_ peripheral: CBPeripheral, didWriteValueFor characteristic: CBCharacteristic, error: Error?) {
    guard isCurrent(peripheral) else { return }
    writing = false
    if let error = error {
      emit("onConnection", ["state": "write-error", "message": error.localizedDescription])
    }
    pump()
  }

  func peripheralIsReady(toSendWriteWithoutResponse peripheral: CBPeripheral) {
    guard isCurrent(peripheral) else { return }
    pump()
  }

  // MARK: - Helpers

  /// Callbacks for a band we've moved away from (or disconnected) are ignored.
  private func isCurrent(_ p: CBPeripheral) -> Bool {
    peripheral?.identifier == p.identifier
  }

  private func fail(_ p: CBPeripheral, _ message: String) {
    emit("onConnection", ["state": "failed", "message": message])
    manager?.cancelPeripheralConnection(p)
  }

  private func reset() {
    notifyChar = nil
    writeChar = nil
    outbox.removeAll()
    writing = false
  }

  private func emit(_ name: String, _ body: [String: Any]) {
    module?.emit(name, body)
  }

  private static func name(of state: CBManagerState) -> String {
    switch state {
    case .poweredOn: return "poweredOn"
    case .poweredOff: return "poweredOff"
    case .unauthorized: return "unauthorized"
    case .unsupported: return "unsupported"
    case .resetting: return "resetting"
    default: return "unknown"
    }
  }

  private static func hex(_ data: Data) -> String {
    data.map { String(format: "%02x", $0) }.joined()
  }

  private static func data(fromHex hex: String) -> Data? {
    let chars = Array(hex.utf8)
    guard chars.count % 2 == 0 else { return nil }
    var out = Data(capacity: chars.count / 2)
    var i = 0
    while i < chars.count {
      guard let hi = nibble(chars[i]), let lo = nibble(chars[i + 1]) else { return nil }
      out.append(hi << 4 | lo)
      i += 2
    }
    return out
  }

  private static func nibble(_ c: UInt8) -> UInt8? {
    switch c {
    case 48...57: return c - 48
    case 97...102: return c - 87
    case 65...70: return c - 55
    default: return nil
    }
  }
}

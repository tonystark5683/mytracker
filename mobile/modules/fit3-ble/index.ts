import { NativeModule, requireOptionalNativeModule } from 'expo';

/**
 * Bluetooth transport for the Galaxy Fit3 (Swift: ios/Fit3BleModule.swift).
 * Moves raw bytes only; protocol logic is in src/band/protocol (decision D-025).
 * Null in Expo Go and on web, where this native module doesn't exist.
 */

export type BluetoothState = 'poweredOn' | 'poweredOff' | 'unauthorized' | 'unsupported' | 'resetting' | 'unknown';

export type Fit3Device = { id: string; name: string; rssi: number; connected: boolean };

export type ConnectionEvent =
  | { state: 'connecting' | 'connected' }
  | { state: 'ready'; maxWriteWithResponse: number; maxWriteWithoutResponse: number }
  | { state: 'disconnected'; message?: string }
  | { state: 'failed' | 'write-error'; message: string };

export type Fit3BleEvents = {
  onBluetooth: (e: { state: BluetoothState }) => void;
  onDevice: (e: Fit3Device) => void;
  onConnection: (e: ConnectionEvent) => void;
  onData: (e: { hex: string }) => void;
  /** CallKit: a call is ringing / was answered / ended after answering / was missed. */
  onCall: (e: { event: 'ringing' | 'answered' | 'ended' | 'missed' }) => void;
  /** The "Send to band" Shortcuts action ran. */
  onShortcut: (e: ShortcutRequest) => void;
  /** Find my phone: the iPhone stopped ringing by itself (60 s limit). */
  onRinger: (e: { ringing: boolean }) => void;
};

export type ShortcutRequest = { title?: string; message?: string; app?: 'messages' | 'mail' | 'phone' | 'other' };

declare class Fit3BleModule extends NativeModule<Fit3BleEvents> {
  bluetoothState(): Promise<BluetoothState>;
  startScan(): Promise<void>;
  stopScan(): Promise<void>;
  connect(id: string): Promise<void>;
  disconnect(): Promise<void>;
  /** Queue one frame (lowercase hex). Frames are written in order. */
  write(hex: string): Promise<void>;
  setCallAlerts(on: boolean): void;
  setKeepAlive(on: boolean): void;
  takeShortcuts(): Promise<ShortcutRequest[]>;
  /** Cycle 8: Find my phone (D-106). */
  ringPhone(on: boolean): void;
  /** Cycle 8 music experiment (D-108): MediaRemote command; false if not available. */
  mediaCommand(command: number): boolean;
  mediaRemoteAvailable(): boolean;
  otherAudioPlaying(): boolean;
  /** The band's sound slider (D-110): iPhone volume 0..1; setVolume moves a hidden volume slider. */
  volumeLevel(): number;
  setVolume(value: number): Promise<boolean>;
}

export default requireOptionalNativeModule<Fit3BleModule>('Fit3Ble');

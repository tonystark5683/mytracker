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
};

declare class Fit3BleModule extends NativeModule<Fit3BleEvents> {
  bluetoothState(): Promise<BluetoothState>;
  startScan(): Promise<void>;
  stopScan(): Promise<void>;
  connect(id: string): Promise<void>;
  disconnect(): Promise<void>;
  /** Queue one frame (lowercase hex). Frames are written in order. */
  write(hex: string): Promise<void>;
}

export default requireOptionalNativeModule<Fit3BleModule>('Fit3Ble');

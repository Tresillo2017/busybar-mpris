/**
 * Stub for standalone development / type-checking.
 *
 * The actual implementation lives in the busybar-webos monorepo at
 * src/busybar/state-stream.ts.
 */

export interface ButtonEvent {
  button: string;
  action: 'PRESS' | 'RELEASE';
}

export interface EncoderEvent {
  delta: number;
}

export interface DeviceInputEvent {
  buttonEvent?: ButtonEvent;
  encoderEvent?: EncoderEvent;
}

/**
 * Stub for standalone development / type-checking.
 *
 * The actual implementation lives in the busybar-webos monorepo at
 * src/busybar/client.ts. This stub is used only when type-checking this
 * widget in isolation (outside of the monorepo).
 *
 * When installed inside busybar-webos/widgets/, TypeScript resolves the
 * real file automatically via the monorepo's tsconfig.
 */

export interface DisplayElement {
  id: string;
  type: 'text' | 'image' | 'rectangle';
  x: number;
  y: number;
  timeout: number;
  text?: string;
  font?: string;
  color?: string;
  align?: string;
  width?: number;
  scroll_rate?: number;
  scroll_start_delay?: number;
  scroll_repeat_delay?: number;
  path?: string;
  fill?: string;
  fill_colors?: string[];
  border_width?: number;
  height?: number;
}

export interface BusyBarClient {
  draw(opts: {
    application_name: string;
    priority?: number;
    led_notification_color?: string;
    elements: DisplayElement[];
  }): Promise<void>;
  clearDisplay(applicationName: string): Promise<void>;
  uploadAsset(applicationName: string, filename: string, data: Buffer): Promise<void>;
}

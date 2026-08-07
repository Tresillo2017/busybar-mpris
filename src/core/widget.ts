/**
 * Stub for standalone development / type-checking.
 *
 * The actual implementation lives in the busybar-webos monorepo at
 * src/core/widget.ts. This stub is used only when type-checking this widget
 * in isolation (outside of the monorepo).
 *
 * When installed inside busybar-webos/widgets/, TypeScript resolves the
 * real file automatically via the monorepo's tsconfig.
 */

import type { BusyBarClient, DisplayElement } from '../busybar/client';
import type { DeviceInputEvent } from '../busybar/state-stream';

export type ConfigFieldType =
  | 'string'
  | 'secret'
  | 'number'
  | 'boolean'
  | 'color'
  | 'location'
  | 'select';

export interface ConfigField {
  type: ConfigFieldType;
  label?: string;
  required?: boolean;
  default?: string | number | boolean;
  pattern?: string;
  min?: number;
  max?: number;
  options?: { value: string; label?: string }[];
}

export type ConfigSchema = Record<string, ConfigField>;

export interface WidgetLogger {
  info(msg: string): void;
  warn(msg: string): void;
  error(msg: string): void;
}

export interface WidgetContext {
  id: string;
  dir: string;
  bar: BusyBarClient;
  config: Record<string, unknown>;
  launch: Record<string, unknown>;
  log: WidgetLogger;
}

export abstract class Widget {
  static title: string;
  static description: string;
  static order: number;
  static tags: string[];
  static author: string;
  static configSchema: ConfigSchema;
  static launchSchema: ConfigSchema;
  static dynamicLaunchSchema?: () => ConfigSchema;
  static validateConfig?: (config: Record<string, unknown>) => void;
  static validateInstall?: (config: Record<string, unknown>) => Promise<void> | void;
  static browserSources: string[];

  readonly id: string;
  protected readonly dir: string;
  protected readonly bar: BusyBarClient;
  protected readonly config: Record<string, unknown>;
  protected readonly launch: Record<string, unknown>;
  protected readonly log: WidgetLogger;

  constructor(ctx: WidgetContext) {
    this.id = ctx.id;
    this.dir = ctx.dir;
    this.bar = ctx.bar;
    this.config = ctx.config;
    this.launch = ctx.launch;
    this.log = ctx.log;
  }

  abstract start(): Promise<void> | void;
  async stop(): Promise<void> {}
  onMessage?(payload: unknown): void;
  onDeviceEvent?(event: DeviceInputEvent): void;

  protected every(ms: number, fn: () => void | Promise<void>): void {
    void fn();
    setInterval(() => void fn(), ms);
  }

  protected async draw(
    elements: DisplayElement[],
    opts: { priority?: number; led?: string } = {}
  ): Promise<void> {
    await this.bar.draw({
      application_name: this.id,
      priority: opts.priority,
      led_notification_color: opts.led,
      elements,
    });
  }

  protected async clear(): Promise<void> {
    await this.bar.clearDisplay(this.id);
  }

  protected async uploadAsset(filename: string): Promise<void> {
    const { default: fs } = await import('node:fs/promises');
    const { default: path } = await import('node:path');
    const data = await fs.readFile(path.join(this.dir, 'assets', filename));
    await this.bar.uploadAsset(this.id, filename, data);
  }

  _dispose(): void {}
}

export type WidgetClass = (new (ctx: WidgetContext) => Widget) & typeof Widget;

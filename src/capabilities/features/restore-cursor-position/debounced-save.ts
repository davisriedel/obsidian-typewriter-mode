export interface SaveTimers {
  clearTimeout: (id: number) => void;
  setTimeout: (handler: () => void, timeout: number) => number;
}

/**
 * Debounces a save operation and allows pending saves to be written
 * immediately. Mobile apps can be suspended or killed at any time without a
 * "quit" event, so a pending save must be flushed when the app is backgrounded
 * or the feature is unloaded instead of being dropped.
 */
export class DebouncedSave {
  private readonly save: () => Promise<void>;
  private readonly delayMs: number;
  private readonly onError: (error: unknown) => void;
  private readonly timers: SaveTimers;
  private timer: number | null = null;

  constructor(options: {
    save: () => Promise<void>;
    delayMs: number;
    onError: (error: unknown) => void;
    timers: SaveTimers;
  }) {
    this.save = options.save;
    this.delayMs = options.delayMs;
    this.onError = options.onError;
    this.timers = options.timers;
  }

  get isPending(): boolean {
    return this.timer !== null;
  }

  schedule(): void {
    this.cancel();
    this.timer = this.timers.setTimeout(() => {
      this.timer = null;
      this.run();
    }, this.delayMs);
  }

  /** Runs a pending save immediately. Does nothing if no save is pending. */
  flush(): void {
    if (this.timer === null) {
      return;
    }
    this.cancel();
    this.run();
  }

  cancel(): void {
    if (this.timer === null) {
      return;
    }
    this.timers.clearTimeout(this.timer);
    this.timer = null;
  }

  private run(): void {
    this.save().catch(this.onError);
  }
}

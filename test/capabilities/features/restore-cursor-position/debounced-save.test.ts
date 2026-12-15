import { describe, expect, test } from "bun:test";
import {
  DebouncedSave,
  type SaveTimers,
} from "@/capabilities/features/restore-cursor-position/debounced-save";

class FakeTimers implements SaveTimers {
  private nextId = 1;
  readonly pending = new Map<number, () => void>();

  setTimeout(handler: () => void): number {
    const id = this.nextId;
    this.nextId += 1;
    this.pending.set(id, handler);
    return id;
  }

  clearTimeout(id: number): void {
    this.pending.delete(id);
  }

  runAll(): void {
    const handlers = [...this.pending.values()];
    this.pending.clear();
    for (const handler of handlers) {
      handler();
    }
  }
}

function setup() {
  const timers = new FakeTimers();
  let saves = 0;
  const errors: unknown[] = [];
  const debounced = new DebouncedSave({
    delayMs: 1000,
    onError: (error) => errors.push(error),
    save: () => {
      saves += 1;
      return Promise.resolve();
    },
    timers,
  });
  return { debounced, errors, getSaves: () => saves, timers };
}

describe("DebouncedSave", () => {
  test("collapses repeated schedules into one save", () => {
    const { debounced, getSaves, timers } = setup();
    debounced.schedule();
    debounced.schedule();
    debounced.schedule();
    expect(timers.pending.size).toBe(1);

    timers.runAll();
    expect(getSaves()).toBe(1);
    expect(debounced.isPending).toBe(false);
  });

  test("flush writes a pending save immediately and only once", () => {
    const { debounced, getSaves, timers } = setup();
    debounced.schedule();
    debounced.flush();
    expect(getSaves()).toBe(1);
    expect(timers.pending.size).toBe(0);

    timers.runAll();
    expect(getSaves()).toBe(1);
  });

  test("flush does nothing without a pending save", () => {
    const { debounced, getSaves } = setup();
    debounced.flush();
    expect(getSaves()).toBe(0);
  });

  test("cancel drops a pending save", () => {
    const { debounced, getSaves, timers } = setup();
    debounced.schedule();
    debounced.cancel();
    timers.runAll();
    expect(getSaves()).toBe(0);
  });

  test("reports save failures", async () => {
    const timers = new FakeTimers();
    const errors: unknown[] = [];
    const failure = new Error("disk full");
    const debounced = new DebouncedSave({
      delayMs: 1000,
      onError: (error) => errors.push(error),
      save: () => Promise.reject(failure),
      timers,
    });
    debounced.schedule();
    debounced.flush();
    await Promise.resolve();
    expect(errors).toEqual([failure]);
  });
});

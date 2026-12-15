import { describe, expect, test } from "bun:test";
import type { EventRef, Workspace } from "obsidian";
import { EveryWindowListener } from "@/capabilities/base/every-window-listener";

type WindowCallback = (workspaceWindow: unknown, win: Window) => unknown;

class FakeWorkspace {
  readonly handlers = new Map<string, WindowCallback>();
  leafWindows: Window[] = [];

  on(name: string, callback: WindowCallback): EventRef {
    this.handlers.set(name, callback);
    return { name } as unknown as EventRef;
  }

  offref(ref: EventRef): void {
    this.handlers.delete((ref as unknown as { name: string }).name);
  }

  iterateAllLeaves(callback: (leaf: unknown) => unknown): void {
    for (const win of this.leafWindows) {
      callback({ view: { containerEl: { win } } });
    }
  }

  emit(name: string, win: Window): void {
    this.handlers.get(name)?.(null, win);
  }
}

function fakeWindow(name: string): Window {
  return { name } as unknown as Window;
}

function setup() {
  const workspace = new FakeWorkspace();
  const mainWindow = fakeWindow("main");
  const attached = new Set<Window>();
  let attachCount = 0;
  const listener = new EveryWindowListener({
    attach: (win) => {
      attachCount += 1;
      attached.add(win);
      return () => attached.delete(win);
    },
    mainWindow,
    workspace: workspace as unknown as Workspace,
  });
  return {
    attachCount: () => attachCount,
    attached,
    listener,
    mainWindow,
    workspace,
  };
}

describe("EveryWindowListener", () => {
  test("attaches to the main window and already open pop-outs once", () => {
    const { listener, workspace, mainWindow, attached, attachCount } = setup();
    const popout = fakeWindow("popout");
    // Several leaves can live in the same window
    workspace.leafWindows = [mainWindow, popout, popout];

    listener.start();

    expect([...attached]).toEqual([mainWindow, popout]);
    expect(attachCount()).toBe(2);
  });

  test("attaches to pop-outs opened later and detaches closed ones", () => {
    const { listener, workspace, mainWindow, attached } = setup();
    const popout = fakeWindow("popout");
    listener.start();

    workspace.emit("window-open", popout);
    expect(attached.has(popout)).toBe(true);

    workspace.emit("window-close", popout);
    expect([...attached]).toEqual([mainWindow]);
  });

  test("stop detaches everything and ignores later windows", () => {
    const { listener, workspace, attached } = setup();
    workspace.leafWindows = [fakeWindow("popout")];
    listener.start();

    listener.stop();
    workspace.emit("window-open", fakeWindow("late"));

    expect(attached.size).toBe(0);
    expect(listener.isStarted).toBe(false);
  });

  test("start is idempotent and can restart after stop", () => {
    const { listener, mainWindow, attached, attachCount } = setup();
    listener.start();
    listener.start();
    expect(attachCount()).toBe(1);

    listener.stop();
    listener.start();
    expect([...attached]).toEqual([mainWindow]);
    expect(attachCount()).toBe(2);
  });
});

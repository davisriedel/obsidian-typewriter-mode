import type { EventRef, Workspace } from "obsidian";

/** Attaches something to a window and returns a function that detaches it again. */
export type WindowAttacher = (win: Window) => () => void;

type WindowWorkspace = Pick<Workspace, "iterateAllLeaves" | "offref"> & {
  on: (
    name: "window-open" | "window-close",
    callback: (workspaceWindow: unknown, win: Window) => unknown
  ) => EventRef;
};

/**
 * Keeps an attacher attached to the main window and every pop-out window,
 * including pop-outs that are opened after {@link start} was called.
 * Pop-out windows have their own `document`, so listeners registered only on
 * the main (or the currently active) document do not see their events (#113).
 */
export class EveryWindowListener {
  private readonly workspace: WindowWorkspace;
  private readonly mainWindow: Window;
  private readonly attach: WindowAttacher;
  private readonly detachers = new Map<Window, () => void>();
  private eventRefs: EventRef[] = [];

  constructor(options: {
    workspace: Workspace;
    mainWindow: Window;
    attach: WindowAttacher;
  }) {
    this.workspace = options.workspace as WindowWorkspace;
    this.mainWindow = options.mainWindow;
    this.attach = options.attach;
  }

  get isStarted(): boolean {
    return this.eventRefs.length > 0;
  }

  start(): void {
    if (this.isStarted) {
      return;
    }

    this.eventRefs = [
      this.workspace.on("window-open", (_workspaceWindow, win) =>
        this.attachTo(win)
      ),
      this.workspace.on("window-close", (_workspaceWindow, win) =>
        this.detachFrom(win)
      ),
    ];

    this.attachTo(this.mainWindow);
    this.workspace.iterateAllLeaves((leaf) => {
      this.attachTo(leaf.view.containerEl.win);
    });
  }

  stop(): void {
    for (const ref of this.eventRefs) {
      this.workspace.offref(ref);
    }
    this.eventRefs = [];

    for (const detach of this.detachers.values()) {
      detach();
    }
    this.detachers.clear();
  }

  private attachTo(win: Window): void {
    if (this.detachers.has(win)) {
      return;
    }
    this.detachers.set(win, this.attach(win));
  }

  private detachFrom(win: Window): void {
    this.detachers.get(win)?.();
    this.detachers.delete(win);
  }
}

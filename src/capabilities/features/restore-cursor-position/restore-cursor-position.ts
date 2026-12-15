// ADAPTED FROM https://github.com/dy-sh/obsidian-remember-cursor-position/blob/master/main.ts

import type { EditorView } from "@codemirror/view";
import {
  type EventRef,
  editorInfoField,
  MarkdownView,
  type TAbstractFile,
  type TFile,
} from "obsidian";
import { EveryWindowListener } from "@/capabilities/base/every-window-listener";
import { FeatureToggle } from "@/capabilities/base/feature-toggle";
import { DebouncedSave } from "./debounced-save";
import {
  getRestorableSelection,
  type SavedSelection,
  toSavedSelection,
} from "./saved-selection";

const CURSOR_SAVE_DEBOUNCE_MS = 1000;

/**
 * Returns the path of the file that is attached to the given editor view.
 * This must be used instead of the workspace's active file, because an editor
 * view is not necessarily the active one (other tabs, embeds, popovers).
 */
export function getFilePathOfView(view: EditorView): string | undefined {
  return view.state.field(editorInfoField, false)?.file?.path;
}

function getEditorViewOfLeafView(view: MarkdownView): EditorView | undefined {
  return (view.editor as unknown as { cm?: EditorView }).cm;
}

export default class RestoreCursorPosition extends FeatureToggle {
  private isEnabled = false;
  private deleteEvent: EventRef | null = null;
  private fileOpenEvent: EventRef | null = null;
  private quitEvent: EventRef | null = null;
  private renameEvent: EventRef | null = null;
  private readonly debouncedSave = new DebouncedSave({
    delayMs: CURSOR_SAVE_DEBOUNCE_MS,
    onError: (error) => {
      console.error("Failed to save cursor state:", error);
    },
    save: () => this.saveState(),
    timers: window,
  });
  // Every window (including pop-outs) can be hidden on its own
  private readonly visibilityListener = new EveryWindowListener({
    attach: (win) => {
      const onVisibilityChange = () => {
        if (win.document.visibilityState === "hidden") {
          this.debouncedSave.flush();
        }
      };
      win.document.addEventListener("visibilitychange", onVisibilityChange);
      return () =>
        win.document.removeEventListener(
          "visibilitychange",
          onVisibilityChange
        );
    },
    mainWindow: window,
    workspace: this.tm.plugin.app.workspace,
  });

  readonly settingKey =
    "restoreCursorPosition.isRestoreCursorPositionEnabled" as const;
  protected settingTitle = "Restore cursor position";
  protected settingDesc = "Restore the last cursor position when opening files";

  get state(): Record<string, SavedSelection> {
    return this.tm.settings.restoreCursorPosition.cursorPositions as Record<
      string,
      SavedSelection
    >;
  }

  set state(value: Record<string, SavedSelection>) {
    this.tm.settings.restoreCursorPosition.cursorPositions = value;
  }

  override enable(): void {
    if (this.isEnabled) {
      return;
    }

    super.enable();
    this.isEnabled = true;

    this.quitEvent = this.tm.plugin.app.workspace.on("quit", this.saveState);
    this.renameEvent = this.tm.plugin.app.vault.on("rename", this.onRenameFile);
    this.deleteEvent = this.tm.plugin.app.vault.on("delete", this.onDeleteFile);
    this.fileOpenEvent = this.tm.plugin.app.workspace.on(
      "file-open",
      this.onFileOpen
    );

    this.tm.plugin.registerEvent(this.quitEvent);
    this.tm.plugin.registerEvent(this.renameEvent);
    this.tm.plugin.registerEvent(this.deleteEvent);
    this.tm.plugin.registerEvent(this.fileOpenEvent);

    // Mobile apps are suspended or killed without a "quit" event, so write
    // pending cursor positions as soon as the app is backgrounded (#127).
    this.visibilityListener.start();
  }

  override disable(): void {
    if (!this.isEnabled) {
      return;
    }

    this.isEnabled = false;
    this.visibilityListener.stop();
    // Write pending positions instead of dropping them (e.g. on plugin unload)
    this.debouncedSave.flush();

    if (this.quitEvent) {
      this.tm.plugin.app.workspace.offref(this.quitEvent);
      this.quitEvent = null;
    }
    if (this.renameEvent) {
      this.tm.plugin.app.vault.offref(this.renameEvent);
      this.renameEvent = null;
    }
    if (this.deleteEvent) {
      this.tm.plugin.app.vault.offref(this.deleteEvent);
      this.deleteEvent = null;
    }
    if (this.fileOpenEvent) {
      this.tm.plugin.app.workspace.offref(this.fileOpenEvent);
      this.fileOpenEvent = null;
    }
    super.disable();
  }

  readonly saveState = async () => {
    if (!this.getSettingValue()) {
      return;
    }

    console.debug("Save cursor state");
    await this.tm.saveCursorPositions(this.state);
  };

  private readonly onRenameFile = (file: TAbstractFile, oldPath: string) => {
    const newName = file.path;
    const oldName = oldPath;
    this.state[newName] = this.state[oldName];
    delete this.state[oldName];
    this.scheduleSave();
  };

  private readonly onDeleteFile = (file: TAbstractFile) => {
    const fileName = file.path;
    delete this.state[fileName];
    this.scheduleSave();
  };

  setCursorState(view: EditorView) {
    const fileName = getFilePathOfView(view);
    if (!fileName) {
      return;
    }
    const st = toSavedSelection(view.state.selection.main);
    this.state[fileName] = st;
    this.scheduleSave();
    console.debug("setCursorState", fileName, st);
  }

  /**
   * Restores the saved selection of the file attached to the given editor view.
   * If `expectedFilePath` is given, nothing is restored unless the view still
   * shows that file (e.g. because the leaf switched files in the meantime).
   */
  restoreInto(view: EditorView, expectedFilePath?: string): void {
    const filePath = getFilePathOfView(view);
    if (!filePath) {
      return;
    }
    if (expectedFilePath !== undefined && filePath !== expectedFilePath) {
      return;
    }

    const selection = getRestorableSelection(
      this.state[filePath],
      view.state.doc.length
    );
    if (!selection) {
      return;
    }

    // Don't scroll when a link scrolls and highlights text
    // i.e. if file is open by links like [link](note.md#header) and wikilinks
    // See https://github.com/dy-sh/obsidian-remember-cursor-position issues #10, #32, #46, #51
    const containsFlashingSpan =
      this.tm.plugin.app.workspace.containerEl.querySelector(
        "span.is-flashing"
      );
    if (containsFlashingSpan) {
      return;
    }

    console.debug("Restore cursor position", filePath, selection);
    view.dispatch({ selection });
  }

  private scheduleSave(): void {
    if (!this.isEnabled) {
      return;
    }

    this.debouncedSave.schedule();
  }

  private readonly onFileOpen = (file: TFile | null): void => {
    if (!file) {
      return;
    }

    // Check if we have a saved cursor position for this file
    const savedPosition = this.state[file.path];
    if (!savedPosition) {
      return;
    }

    // Trigger restoration - use requestAnimationFrame to ensure DOM is ready
    window.requestAnimationFrame(() => {
      this.restoreSavedPosition(file.path);
    });
  };

  private restoreSavedPosition(filePath: string): void {
    for (const leaf of this.tm.plugin.app.workspace.getLeavesOfType(
      "markdown"
    )) {
      const { view } = leaf;
      // Only restore into views that show the file that was just opened
      if (!(view instanceof MarkdownView) || view.file?.path !== filePath) {
        continue;
      }

      const cm = getEditorViewOfLeafView(view);
      if (cm) {
        this.restoreInto(cm, filePath);
      }
    }
  }
}

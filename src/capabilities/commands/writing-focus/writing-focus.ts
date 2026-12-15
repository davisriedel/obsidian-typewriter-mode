// ADAPTED FROM https://github.com/ryanpcmcquen/obsidian-focus-mode

import { ItemView, Platform } from "obsidian";
import type TypewriterModeLib from "@/lib";

export class WritingFocus {
  private readonly tm: TypewriterModeLib;

  constructor(tm: TypewriterModeLib) {
    this.tm = tm;
  }

  /** The view writing focus was enabled in. Its window may be a pop-out (#113). */
  private focusedView: ItemView | null = null;

  private readonly maximizedClass = "ptm-maximized";
  private readonly focusModeClass = "ptm-focus-mode";

  private readonly vignetteElClass = "ptm-writing-focus-vignette-element";
  private readonly vignetteStyleAttr = "data-ptm-writing-focus-vignette-style";

  private leftSplitCollapsed = false;
  private rightSplitCollapsed = false;

  private prevWasFullscreen = false;

  private addVignette(view: ItemView) {
    const vignetteEl = this.tm.settings.writingFocus.doesWritingFocusShowHeader
      ? view.containerEl
      : view.contentEl;

    vignetteEl.classList.add(this.vignetteElClass);
    vignetteEl.setAttr(
      this.vignetteStyleAttr,
      this.tm.settings.writingFocus.writingFocusVignetteStyle
    );
  }

  private removeVignette(view: ItemView) {
    const vignetteEl = this.tm.settings.writingFocus.doesWritingFocusShowHeader
      ? view.containerEl
      : view.contentEl;

    vignetteEl.removeAttribute(this.vignetteStyleAttr);
    vignetteEl.classList.remove(this.vignetteElClass);
  }

  /** The native window of the view, which is not the main window for pop-outs. */
  private getNativeWindow(view: ItemView) {
    return view.containerEl.win.electron.remote.getCurrentWindow();
  }

  private startFullscreen(view: ItemView) {
    // Native electron fullscreen is not supported on mobile
    if (Platform.isMobile) {
      return;
    }

    const currentWindow = this.getNativeWindow(view);
    this.prevWasFullscreen = currentWindow.isFullScreen();
    currentWindow.setFullScreen(true);

    const onLeaveFullScreen = () => {
      this.onExitFullscreenWritingFocus(view);
      currentWindow.off("leave-full-screen", onLeaveFullScreen);
    };

    currentWindow.on("leave-full-screen", onLeaveFullScreen);
  }

  private exitFullscreen(view: ItemView) {
    // Native electron fullscreen is not supported on mobile
    if (Platform.isMobile) {
      return;
    }

    // Do not exit fullscreen if writing focus was started in fullscreen
    if (this.prevWasFullscreen) {
      return;
    }

    this.getNativeWindow(view).setFullScreen(false);
  }

  private onExitFullscreenWritingFocus(view: ItemView) {
    if (this.focusedView === view) {
      this.disableFocusModeForView(view);
    }
  }

  private storeSplitsValues() {
    this.leftSplitCollapsed = this.tm.plugin.app.workspace.leftSplit.collapsed;
    this.rightSplitCollapsed =
      this.tm.plugin.app.workspace.rightSplit.collapsed;
  }

  private collapseSplits() {
    this.tm.plugin.app.workspace.leftSplit.collapse();
    this.tm.plugin.app.workspace.rightSplit.collapse();
  }

  private restoreSplits() {
    if (!this.leftSplitCollapsed) {
      this.tm.plugin.app.workspace.leftSplit.expand();
    }
    if (!this.rightSplitCollapsed) {
      this.tm.plugin.app.workspace.rightSplit.expand();
    }
  }

  /**
   * The root split of the view's window (main window or pop-out), which the
   * `.workspace-split.ptm-maximized` styles hide the other panes inside of.
   * Null for views in the sidebars.
   */
  private getRootSplitEl(view: ItemView): HTMLElement | null {
    return view.containerEl.closest<HTMLElement>(".workspace-split.mod-root");
  }

  private removeExtraneousClasses(view: ItemView) {
    const { doc } = view.containerEl;
    this.getRootSplitEl(view)?.removeClass(this.maximizedClass);
    if (doc.body.classList.contains(this.focusModeClass)) {
      doc.body.classList.remove(this.focusModeClass);
    }
  }

  private enableFocusModeForView(view: ItemView) {
    this.focusedView = view;
    const { doc } = view.containerEl;

    if (!doc.body.classList.contains(this.focusModeClass)) {
      this.storeSplitsValues();
    }

    this.collapseSplits();

    this.getRootSplitEl(view)?.addClass(this.maximizedClass);
    doc.body.classList.add(this.focusModeClass);

    for (const node of Array.from(
      doc.querySelectorAll<HTMLElement>(
        `.${this.focusModeClass} .workspace-split`
      )
    )) {
      const hasActiveKids = node.querySelector(".mod-active");
      node.toggleClass("ptm-wf-split-hidden", !hasActiveKids);
    }

    if (this.tm.settings.writingFocus.doesWritingFocusShowVignette) {
      this.addVignette(view);
    }

    if (this.tm.settings.writingFocus.isWritingFocusFullscreen) {
      this.startFullscreen(view);
    }
  }

  private disableFocusModeForView(view: ItemView) {
    const { doc } = view.containerEl;
    this.removeExtraneousClasses(view);

    this.restoreSplits();

    Array.from(doc.querySelectorAll(".workspace-split")).forEach((node) => {
      (node as HTMLElement).removeClass("ptm-wf-split-hidden");
    });

    if (this.tm.settings.writingFocus.doesWritingFocusShowVignette) {
      this.removeVignette(view);
    }
    if (this.tm.settings.writingFocus.isWritingFocusFullscreen) {
      this.exitFullscreen(view);
    }

    this.focusedView = null;
  }

  enableFocusMode() {
    const view = this.tm.plugin.app.workspace.getActiveViewOfType(ItemView);
    if (!view || view?.getViewType() === "empty") {
      return;
    }
    this.enableFocusModeForView(view);
  }

  disableFocusMode() {
    // Disable it where it was enabled, even if another window is active now
    const view =
      this.focusedView ??
      this.tm.plugin.app.workspace.getActiveViewOfType(ItemView);
    if (!view || view?.getViewType() === "empty") {
      return;
    }
    this.disableFocusModeForView(view);
  }

  toggleFocusMode() {
    if (this.focusedView) {
      this.disableFocusMode();
    } else {
      this.enableFocusMode();
    }
  }
}

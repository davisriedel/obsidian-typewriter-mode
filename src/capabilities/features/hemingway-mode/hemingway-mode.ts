import { EveryWindowListener } from "@/capabilities/base/every-window-listener";
import { FeatureToggle } from "@/capabilities/base/feature-toggle";
import { t } from "@/i18n";

export default class HemingwayMode extends FeatureToggle {
  readonly settingKey = "hemingwayMode.isHemingwayModeEnabled" as const;
  protected override toggleClass = "ptm-hemingway-mode-enabled";
  protected settingTitle = "Hemingway mode";
  protected settingDesc =
    "Prevents editing previously written text. Blocks navigation keys (arrows, Home, End, Page Up/Down), Delete key, and undo operations to enforce forward-only writing.";

  private statusBarItem: HTMLElement | null = null;

  private readonly keyboardListener = new EveryWindowListener({
    attach: (win) => {
      const handler = (event: KeyboardEvent) =>
        this.onKeydown(event, win.document);
      win.document.addEventListener("keydown", handler, { capture: true });
      return () =>
        win.document.removeEventListener("keydown", handler, {
          capture: true,
        });
    },
    mainWindow: window,
    workspace: this.tm.plugin.app.workspace,
  });

  override load() {
    super.load();
    this.statusBarItem = this.tm.plugin.addStatusBarItem();
    this.statusBarItem.addClass("ptm-hemingway-mode-status");
    this.updateStatusBar();
    this.registerFocusModeObserver();
    // Writing focus is per window, so the status bar depends on the active one
    this.tm.plugin.registerEvent(
      this.tm.plugin.app.workspace.on("active-leaf-change", () =>
        this.updateStatusBar()
      )
    );
  }

  override enable() {
    super.enable();
    this.keyboardListener.start();
    this.updateStatusBar();
  }

  override disable() {
    super.disable();
    this.keyboardListener.stop();
    this.updateStatusBar();
  }

  private updateStatusBar() {
    if (!this.statusBarItem) {
      return;
    }

    const isEnabled = this.getSettingValue() as boolean;
    const showStatusBar =
      this.tm.settings.hemingwayMode.isShowHemingwayModeStatusBarEnabled;
    const configuredStatusBarText =
      this.tm.settings.hemingwayMode.hemingwayModeStatusBarText;
    const onlyInFocusMode =
      this.tm.settings.hemingwayMode
        .isHemingwayModeOnlyInWritingFocusModeEnabled;
    const focusModeActive = activeDocument.body.hasClass("ptm-focus-mode");

    if (isEnabled && showStatusBar && (!onlyInFocusMode || focusModeActive)) {
      this.statusBarItem.setText(
        configuredStatusBarText === null
          ? t("Hemingway")
          : configuredStatusBarText
      );
      this.statusBarItem.show();
    } else {
      this.statusBarItem.hide();
    }
  }

  private registerFocusModeObserver() {
    const focusModeObserver = new EveryWindowListener({
      attach: (win) => {
        const observer = new MutationObserver(() => {
          this.updateStatusBar();
        });
        observer.observe(win.document.body, {
          attributeFilter: ["class"],
          attributes: true,
        });
        return () => observer.disconnect();
      },
      mainWindow: window,
      workspace: this.tm.plugin.app.workspace,
    });
    focusModeObserver.start();
    this.tm.plugin.register(() => focusModeObserver.stop());
  }

  updateStatusBarText() {
    this.updateStatusBar();
  }

  private onKeydown(event: KeyboardEvent, doc: Document) {
    if (!this.getSettingValue()) {
      return;
    }

    const onlyInFocusMode =
      this.tm.settings.hemingwayMode
        .isHemingwayModeOnlyInWritingFocusModeEnabled;
    if (onlyInFocusMode && !doc.body.hasClass("ptm-focus-mode")) {
      return;
    }

    const forbiddenKeys = [
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "Home",
      "End",
      "PageUp",
      "PageDown",
      "Delete",
    ];

    const isUndo = event.key === "z" && (event.ctrlKey || event.metaKey);
    const isBackspace = event.key === "Backspace";
    const isAllowBackspace =
      this.tm.settings.hemingwayMode.isAllowBackspaceInHemingwayModeEnabled;

    if (forbiddenKeys.includes(event.key) || isUndo) {
      event.preventDefault();
      event.stopPropagation();
    }

    if (isBackspace && !isAllowBackspace) {
      event.preventDefault();
      event.stopPropagation();
    }
  }
}

import type { EditorView } from "@codemirror/view";

// All lookups are scoped to the given view. Querying the whole document
// (e.g. via `.workspace-leaf.mod-active`) would target whichever pane is
// active, so in split layouts one editor's plugin instance would read and
// write another editor's DOM (see #150).

export function getEditorDom(view: EditorView): HTMLElement {
  return view.dom;
}

export function getScrollDom(view: EditorView): HTMLElement {
  return view.scrollDOM;
}

export function getSizerDom(view: EditorView): HTMLElement | null {
  return view.scrollDOM.querySelector<HTMLElement>(".cm-sizer");
}

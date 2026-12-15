import { describe, expect, test } from "bun:test";
import { EditorSelection, EditorState } from "@codemirror/state";
import {
  getRestorableSelection,
  toSavedSelection,
} from "@/capabilities/features/restore-cursor-position/saved-selection";

describe("getRestorableSelection", () => {
  test("returns a selection that fits inside the document", () => {
    expect(getRestorableSelection({ anchor: 2, head: 5 }, 10)).toEqual({
      anchor: 2,
      head: 5,
    });
  });

  test("accepts offsets at the end of the document", () => {
    expect(getRestorableSelection({ anchor: 10, head: 10 }, 10)).toEqual({
      anchor: 10,
      head: 10,
    });
  });

  test("accepts an empty document with a cursor at 0", () => {
    expect(getRestorableSelection({ anchor: 0, head: 0 }, 0)).toEqual({
      anchor: 0,
      head: 0,
    });
  });

  test("rejects a selection saved for a longer document (#152)", () => {
    expect(getRestorableSelection({ anchor: 5000, head: 5000 }, 42)).toBeNull();
    expect(getRestorableSelection({ anchor: 3, head: 43 }, 42)).toBeNull();
    expect(getRestorableSelection({ anchor: 43, head: 3 }, 42)).toBeNull();
  });

  test("rejects malformed saved data", () => {
    expect(getRestorableSelection(undefined, 10)).toBeNull();
    expect(getRestorableSelection(null, 10)).toBeNull();
    expect(getRestorableSelection("3", 10)).toBeNull();
    expect(getRestorableSelection({ anchor: 3 }, 10)).toBeNull();
    expect(getRestorableSelection({ anchor: "3", head: 3 }, 10)).toBeNull();
    expect(getRestorableSelection({ anchor: -1, head: 3 }, 10)).toBeNull();
    expect(getRestorableSelection({ anchor: 1.5, head: 3 }, 10)).toBeNull();
    expect(
      getRestorableSelection({ anchor: Number.NaN, head: 3 }, 10)
    ).toBeNull();
  });

  test("restores a persisted CodeMirror selection round-trip", () => {
    const range = EditorSelection.range(4, 1);
    const persisted: unknown = JSON.parse(JSON.stringify(range));
    const doc = "hello world";

    const selection = getRestorableSelection(persisted, doc.length);
    expect(selection).toEqual({ anchor: 4, head: 1 });

    const state = EditorState.create({ doc });
    const tr = state.update({ selection: selection ?? undefined });
    expect(tr.state.selection.main.anchor).toBe(4);
    expect(tr.state.selection.main.head).toBe(1);
  });

  test("a rejected selection would have thrown in CodeMirror", () => {
    const state = EditorState.create({ doc: "short" });
    expect(() => state.update({ selection: { anchor: 100 } })).toThrow(
      RangeError
    );
    expect(getRestorableSelection({ anchor: 100, head: 100 }, 5)).toBeNull();
  });
});

describe("toSavedSelection", () => {
  test("keeps only anchor and head", () => {
    expect(toSavedSelection(EditorSelection.range(3, 7))).toEqual({
      anchor: 3,
      head: 7,
    });
  });
});

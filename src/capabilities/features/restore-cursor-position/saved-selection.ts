export interface SavedSelection {
  anchor: number;
  head: number;
}

function isValidOffset(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/**
 * Converts a selection into the plain shape that is persisted in data.json.
 */
export function toSavedSelection(selection: SavedSelection): SavedSelection {
  return { anchor: selection.anchor, head: selection.head };
}

/**
 * Returns the saved selection if it can be applied to a document of the given
 * length. Saved data may be stale (the file changed outside Obsidian), may
 * have been written for another file by older plugin versions, or may be
 * malformed, so it is validated before it is dispatched to CodeMirror.
 */
export function getRestorableSelection(
  saved: unknown,
  docLength: number
): SavedSelection | null {
  if (typeof saved !== "object" || saved === null) {
    return null;
  }

  const { anchor, head } = saved as Partial<Record<"anchor" | "head", unknown>>;
  if (!(isValidOffset(anchor) && isValidOffset(head))) {
    return null;
  }

  if (anchor > docLength || head > docLength) {
    return null;
  }

  return { anchor, head };
}
